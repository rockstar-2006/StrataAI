import json
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

from app.core.config.settings import get_settings
from app.services.security.python_guard import validate_python_code

RUNNER_HARNESS = '''
import json
import math
import sys
import pandas as pd
import numpy as np

with open(sys.argv[1], "r", encoding="utf-8") as f:
    table_paths = json.load(f)

dfs = {name: pd.read_parquet(path) for name, path in table_paths.items()}
df = next(iter(dfs.values())) if len(dfs) == 1 else None

user_code = """
{USER_CODE}
"""

local_env = {"pd": pd, "np": np, "dfs": dfs, "df": df, "result": None}
exec(user_code, {"__builtins__": __builtins__}, local_env)

res = local_env.get("result")
if isinstance(res, pd.DataFrame):
    records = res.head(200).replace({np.nan: None, np.inf: None, -np.inf: None}).to_dict(orient="records")
    output = {"type": "dataframe", "columns": list(res.columns), "rows": records}
elif isinstance(res, pd.Series):
    df_s = res.reset_index()
    records = df_s.head(200).replace({np.nan: None, np.inf: None, -np.inf: None}).to_dict(orient="records")
    output = {"type": "dataframe", "columns": [str(c) for c in df_s.columns], "rows": records}
elif isinstance(res, dict):
    output = {"type": "dict", "data": res}
else:
    output = {"type": "scalar", "data": str(res)}

print(json.dumps(output, default=str))
'''


def run_python_sandbox(code: str, table_paths: dict[str, str]) -> dict[str, Any]:
    """Validate Python code via AST and run it in an isolated subprocess with timeout."""
    validate_python_code(code)
    settings = get_settings()

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        tables_file = tmp / "tables.json"
        tables_file.write_text(json.dumps(table_paths), encoding="utf-8")

        script_file = tmp / "run_analysis.py"
        indented_code = code.replace('"""', '\\"\\"\\"')
        script_file.write_text(RUNNER_HARNESS.replace("{USER_CODE}", indented_code), encoding="utf-8")

        proc = subprocess.run(
            [sys.executable, str(script_file), str(tables_file)],
            capture_output=True,
            text=True,
            timeout=settings.QUERY_TIMEOUT_SECONDS,
            cwd=tmpdir,
        )
        if proc.returncode != 0:
            raise RuntimeError(proc.stderr.strip() or "Python sandbox execution failed.")

        stdout = proc.stdout.strip()
        if not stdout:
            return {"type": "scalar", "data": "Executed successfully with no output."}
        return json.loads(stdout.splitlines()[-1])
