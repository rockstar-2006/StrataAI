import difflib

import sqlglot
from sqlglot import exp

FORBIDDEN_FUNCTIONS = {
    "read_csv",
    "read_csv_auto",
    "read_parquet",
    "read_json",
    "read_json_auto",
    "read_text",
    "read_blob",
    "glob",
    "duckdb_secrets",
    "getenv",
    "current_setting",
}

FORBIDDEN_STATEMENTS = (
    exp.Drop,
    exp.Delete,
    exp.Insert,
    exp.Update,
    exp.Alter,
    exp.Create,
    exp.Copy,
    exp.Command,
    exp.Pragma,
    exp.Attach,
    exp.Detach,
)


class SQLSecurityError(ValueError):
    """Raised when generated SQL violates read-only AST security rules."""


def validate_and_sanitize_sql(sql: str, allowed_tables: set[str], max_rows: int = 500) -> str:
    """Parse SQL with sqlglot, enforce read-only SELECT/WITH, block file-snooping, and enforce LIMIT."""
    if not sql or not sql.strip():
        raise SQLSecurityError("SQL query cannot be empty.")

    try:
        statements = sqlglot.parse(sql, read="duckdb")
    except sqlglot.errors.ParseError as exc:
        raise SQLSecurityError(f"SQL syntax parse error: {exc}") from exc

    if len(statements) != 1:
        raise SQLSecurityError("Only a single SQL statement is permitted per execution.")

    tree = statements[0]
    if tree is None:
        raise SQLSecurityError("Invalid SQL statement.")

    if isinstance(tree, FORBIDDEN_STATEMENTS) or not isinstance(tree, (exp.Select, exp.Union, exp.Subquery)):
        raise SQLSecurityError("Only read-only SELECT or WITH ... SELECT queries are allowed.")

    # Block any nested forbidden nodes or file-reading functions
    for node in tree.walk():
        if isinstance(node, FORBIDDEN_STATEMENTS):
            raise SQLSecurityError(f"Forbidden SQL operation detected: {type(node).__name__}")
        if isinstance(node, exp.Anonymous) and node.name.lower() in FORBIDDEN_FUNCTIONS:
            raise SQLSecurityError(f"Forbidden function '{node.name}' is not allowed.")
        if isinstance(node, exp.Func) and node.sql_name().lower() in FORBIDDEN_FUNCTIONS:
            raise SQLSecurityError(f"Forbidden function '{node.sql_name()}' is not allowed.")

    # Collect CTE names so they are not flagged as unknown tables
    cte_names = {
        cte.alias_or_name.lower()
        for cte in tree.find_all(exp.CTE)
        if cte.alias_or_name
    }
    allowed_lower = {t.lower() for t in allowed_tables}

    for table in tree.find_all(exp.Table):
        t_name = table.name.lower()
        if t_name and t_name not in allowed_lower and t_name not in cte_names:
            close = difflib.get_close_matches(t_name, list(allowed_tables), n=2, cutoff=0.5)
            hint = f" Did you mean: {close}?" if close else ""
            raise SQLSecurityError(
                f"Table '{table.name}' is not in the current session.{hint} Available tables: {sorted(allowed_tables)}"
            )

    # Enforce and clamp outer LIMIT
    if isinstance(tree, exp.Select):
        existing_limit = tree.args.get("limit")
        if existing_limit is None:
            tree = tree.limit(max_rows)
        elif isinstance(existing_limit.expression, exp.Literal) and existing_limit.expression.is_int:
            try:
                if int(existing_limit.expression.this) > max_rows:
                    tree = tree.limit(max_rows)
            except ValueError:
                tree = tree.limit(max_rows)

    return tree.sql(dialect="duckdb", pretty=True)
