import os
import shutil
import subprocess
from typing import Optional, Tuple, List


def _normalize(s: str) -> str:
    return (s or "").strip().lower()


def _iter_files(root: str):
    for dirpath, _, filenames in os.walk(root):
        for fn in filenames:
            yield os.path.join(dirpath, fn)


def find_file_by_name(filename: str, roots: Optional[List[str]] = None, extensions: Optional[List[str]] = None) -> Optional[str]:
    """Find file by exact filename match (case-insensitive) across roots."""
    if not filename:
        return None

    target_l = _normalize(filename)

    if roots is None:
        roots = [os.getcwd()]
        # common user dirs (Windows) - keep conservative: only if exist
        for p in ["Documents", "Desktop", "Downloads"]:
            candidate = os.path.join(os.path.dirname(os.getcwd()), p)
            # If user runs from repo dir, dirname(os.getcwd()) often points to OneDrive/Documents/shivshankar parent
            # We'll just add cwd parent as well in default.

    # Ensure cwd parent is included
    cwd = os.getcwd()
    roots = list(dict.fromkeys((roots or []) + [cwd, os.path.dirname(cwd)]))

    if extensions is not None:
        extensions = [e.lower() for e in extensions]

    for root in roots:
        if not root or not os.path.exists(root):
            continue
        for full in _iter_files(root):
            if os.path.basename(full).lower() == target_l:
                if extensions is None or os.path.splitext(full)[1].lower() in extensions:
                    return full

    # Fallback: match by startswith/contains if exact not found
    for root in roots:
        if not root or not os.path.exists(root):
            continue
        for full in _iter_files(root):
            name_l = os.path.basename(full).lower()
            if target_l in name_l:
                if extensions is None or os.path.splitext(full)[1].lower() in extensions:
                    return full

    return None


def open_file(path: str) -> str:
    if not path or not os.path.exists(path):
        return "File not found."
    try:
        os.startfile(path)
        return f"Opened {os.path.basename(path)} ✅"
    except Exception as e:
        return f"Couldn't open file: {e}"


def delete_path(path: str) -> str:
    if not path or not os.path.exists(path):
        return "File/directory not found."
    try:
        if os.path.isdir(path):
            shutil.rmtree(path)
        else:
            os.remove(path)
        return f"Deleted: {os.path.basename(path)} ✅"
    except Exception as e:
        return f"Delete failed: {e}"


def move_path(src: str, dst: str) -> str:
    if not src or not os.path.exists(src):
        return "Source not found."
    try:
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.move(src, dst)
        return f"Moved ✅ {os.path.basename(src)} -> {os.path.basename(dst)}"
    except Exception as e:
        return f"Move failed: {e}"


def rename_path(src: str, new_name: str) -> str:
    if not src or not os.path.exists(src):
        return "Source not found."
    if not new_name:
        return "New name missing."
    dst = os.path.join(os.path.dirname(src), new_name)
    if os.path.exists(dst):
        return "Target already exists."
    try:
        os.rename(src, dst)
        return f"Renamed ✅ {os.path.basename(src)} -> {new_name}"
    except Exception as e:
        return f"Rename failed: {e}"


def append_text_to_file(path: str, text: str, encoding: str = "utf-8") -> str:
    if not path or not os.path.exists(path):
        return "File not found."
    try:
        with open(path, "a", encoding=encoding) as f:
            f.write(text)
        return f"Appended text to {os.path.basename(path)} ✅"
    except Exception as e:
        return f"Append failed: {e}"


def read_text_file(path: str, encoding: str = "utf-8") -> str:
    if not path or not os.path.exists(path):
        return "File not found."
    try:
        with open(path, "r", encoding=encoding, errors="ignore") as f:
            return f.read()
    except Exception as e:
        return f"Read failed: {e}"

