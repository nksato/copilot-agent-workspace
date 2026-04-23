"""Workspace-local Python startup customization.

Purpose:
- Help Python find MSYS2 Cairo runtime DLLs on Windows so that packages such as
  cairosvg / cairocffi / reportlab can work without manual shell setup.

This module is imported automatically by Python's site initialization when the
workspace root is on sys.path (for example when running `python -c ...` or
`python script.py` from this repository root).
"""

from __future__ import annotations

import os
from pathlib import Path


if os.name == "nt" and hasattr(os, "add_dll_directory"):
    candidates = [
        Path(r"C:\msys64\ucrt64\bin"),
        Path(r"C:\msys64\mingw64\bin"),
    ]

    for candidate in candidates:
        if candidate.exists():
            try:
                os.add_dll_directory(str(candidate))
            except OSError:
                pass
