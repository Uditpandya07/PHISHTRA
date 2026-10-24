# scripts/generator/common.py
import os

WORKSPACE_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))

def get_workspace_path(rel_path):
    return os.path.join(WORKSPACE_ROOT, rel_path.replace("/", os.sep).replace("\\", os.sep))

def read_file(rel_path):
    path = get_workspace_path(rel_path)
    if not os.path.exists(path):
        raise FileNotFoundError(f"Required source file not found: {path}")
    with open(path, "r", encoding="utf-8", errors="ignore") as f:
        return f.read()

def code_block(rel_path, lang=""):
    content = read_file(rel_path)
    # Ensure no backtick collision
    fence = "```"
    if "```" in content:
        fence = "````"
    return f"{fence}{lang}\n// SOURCE FILE INJECTION: {rel_path}\n{content}\n{fence}\n"

