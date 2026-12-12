import ast

ALLOWED_MODULES = {"pandas", "numpy", "scipy", "sklearn", "math", "statistics", "datetime"}
FORBIDDEN_CALLS = {"eval", "exec", "compile", "__import__", "open", "input", "breakpoint", "getattr", "setattr", "delattr"}
FORBIDDEN_ATTRS = {"__subclasses__", "__globals__", "__builtins__", "__code__", "__class__", "__bases__", "__mro__", "system", "popen", "spawn"}


class PythonSecurityError(ValueError):
    """Raised when generated Python code violates AST sandbox rules."""


def validate_python_code(code: str) -> None:
    """Validate LLM-generated Pandas code via Python AST before subprocess execution."""
    if not code or not code.strip():
        raise PythonSecurityError("Python code cannot be empty.")

    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        raise PythonSecurityError(f"Python syntax error: {exc}") from exc

    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                root = alias.name.split(".")[0]
                if root not in ALLOWED_MODULES:
                    raise PythonSecurityError(f"Import of '{alias.name}' is not permitted.")
        elif isinstance(node, ast.ImportFrom):
            root = (node.module or "").split(".")[0]
            if root not in ALLOWED_MODULES:
                raise PythonSecurityError(f"Import from '{node.module}' is not permitted.")
        elif isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            if node.func.id in FORBIDDEN_CALLS:
                raise PythonSecurityError(f"Call to '{node.func.id}()' is forbidden.")
        elif isinstance(node, ast.Attribute):
            if node.attr in FORBIDDEN_ATTRS:
                raise PythonSecurityError(f"Access to attribute '{node.attr}' is forbidden.")
