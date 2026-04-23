#!/usr/bin/env python3
"""
Azure アイコン（SVG）を PNG に一括変換するスクリプト。

目的:
- 公式 SVG マスターを保持したまま、PowerPoint 埋め込み向けの PNG を別管理する
- Windows 環境でも比較的安定するよう、複数バックエンドを試す

既定ディレクトリ構成:
- assets/icons/azure/svg  : SVG マスター
- assets/icons/azure/png  : 生成済み PNG

使い方:
    python src/convert_azure_icons_to_png.py
    python src/convert_azure_icons_to_png.py --size 128 --overwrite
    python src/convert_azure_icons_to_png.py --source-root assets/icons/azure/svg --output-root assets/icons/azure/png
"""

from __future__ import annotations

import argparse
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Iterable


REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_AZURE_ROOT = REPO_ROOT / "assets" / "icons" / "azure"
DEFAULT_SOURCE_ROOT = DEFAULT_AZURE_ROOT / "svg"
DEFAULT_OUTPUT_ROOT = DEFAULT_AZURE_ROOT / "png"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Convert Azure SVG icon masters to PNG files")
    parser.add_argument(
        "--source-root",
        default=str(DEFAULT_SOURCE_ROOT if DEFAULT_SOURCE_ROOT.exists() else DEFAULT_AZURE_ROOT),
        help="Root folder containing SVG masters",
    )
    parser.add_argument(
        "--output-root",
        default=str(DEFAULT_OUTPUT_ROOT),
        help="Root folder for generated PNG files",
    )
    parser.add_argument(
        "--size",
        type=int,
        default=128,
        help="Output PNG width/height in pixels (default: 128)",
    )
    parser.add_argument(
        "--overwrite",
        action="store_true",
        help="Overwrite existing PNG files",
    )
    parser.add_argument(
        "--limit",
        type=int,
        default=0,
        help="Convert only the first N SVG files (0 = all)",
    )
    return parser.parse_args()


def detect_browser() -> str | None:
    candidates = [
        shutil.which("msedge"),
        shutil.which("msedge.exe"),
        shutil.which("chrome"),
        shutil.which("chrome.exe"),
        shutil.which("chromium"),
        shutil.which("chromium.exe"),
        os.path.expandvars(r"%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"),
        os.path.expandvars(r"%ProgramFiles%\Google\Chrome\Application\chrome.exe"),
        os.path.expandvars(r"%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"),
    ]
    for candidate in candidates:
        if candidate and Path(candidate).exists():
            return str(Path(candidate))
    return None


def iter_svg_files(source_root: Path) -> Iterable[Path]:
    for svg_path in source_root.rglob("*.svg"):
        parts_lower = {part.lower() for part in svg_path.parts}
        if "png" in parts_lower:
            continue
        yield svg_path


def convert_with_cairosvg(svg_path: Path, png_path: Path, size: int) -> None:
    import cairosvg  # type: ignore

    cairosvg.svg2png(
        url=str(svg_path.resolve()),
        write_to=str(png_path),
        output_width=size,
        output_height=size,
    )


def convert_with_browser(svg_path: Path, png_path: Path, size: int, browser_path: str) -> None:
    svg_markup = svg_path.read_text(encoding="utf-8", errors="ignore").strip()
    svg_markup = re.sub(r"^<\?xml[^>]*>\s*", "", svg_markup)

    if "<svg" not in svg_markup:
        raise RuntimeError("Invalid SVG content")

    # ルート SVG をインライン展開し、ブラウザに正しくスケーリングさせる
    svg_markup = re.sub(
        r"<svg\b",
        f'<svg preserveAspectRatio="xMidYMid meet" style="width:{size - 8}px;height:{size - 8}px;display:block;overflow:visible;"',
        svg_markup,
        count=1,
    )

    html_body = f"""
<!doctype html>
<html>
<head>
  <meta charset=\"utf-8\" />
  <style>
    html, body {{
      margin: 0;
      padding: 0;
      width: {size}px;
      height: {size}px;
      overflow: hidden;
      background: transparent;
    }}
    body {{
      display: flex;
      align-items: center;
      justify-content: center;
    }}
    .frame {{
      width: {size}px;
      height: {size}px;
      display: flex;
      align-items: center;
      justify-content: center;
      overflow: visible;
      background: transparent;
    }}
  </style>
</head>
<body>
  <div class=\"frame\">{svg_markup}</div>
</body>
</html>
""".strip()

    with tempfile.NamedTemporaryFile("w", suffix=".html", delete=False, encoding="utf-8") as tmp:
        tmp.write(html_body)
        temp_html = Path(tmp.name)

    try:
        command = [
            browser_path,
            "--headless",
            "--disable-gpu",
            "--hide-scrollbars",
            "--allow-file-access-from-files",
            "--run-all-compositor-stages-before-draw",
            "--force-device-scale-factor=1",
            "--default-background-color=00000000",
            "--virtual-time-budget=1000",
            f"--window-size={size},{size}",
            f"--screenshot={png_path}",
            temp_html.resolve().as_uri(),
        ]
        result = subprocess.run(command, capture_output=True, text=True, check=False)
        if result.returncode != 0:
            raise RuntimeError((result.stderr or result.stdout or "browser screenshot failed").strip())
        if not png_path.exists() or png_path.stat().st_size == 0:
            raise RuntimeError("PNG file was not created")
    finally:
        try:
            temp_html.unlink(missing_ok=True)
        except Exception:
            pass


def convert_one(svg_path: Path, png_path: Path, size: int, browser_path: str | None) -> tuple[bool, str]:
    png_path.parent.mkdir(parents=True, exist_ok=True)

    # 1) CairoSVG を優先
    try:
        convert_with_cairosvg(svg_path, png_path, size)
        return True, "cairosvg"
    except Exception as exc:
        cairo_error = str(exc)

    # 2) Edge / Chrome の headless screenshot をフォールバック
    if browser_path:
        try:
            convert_with_browser(svg_path, png_path, size, browser_path)
            return True, f"browser:{Path(browser_path).name}"
        except Exception as exc:
            return False, f"cairosvg={cairo_error} / browser={exc}"

    return False, f"cairosvg={cairo_error} / browser=not found"


def main() -> int:
    args = parse_args()
    source_root = Path(args.source_root).resolve()
    output_root = Path(args.output_root).resolve()

    if not source_root.exists():
        print(f"❌ source root not found: {source_root}", file=sys.stderr)
        return 1

    browser_path = detect_browser()
    if browser_path:
        print(f"🌐 browser backend: {browser_path}")
    else:
        print("⚠ browser backend not found; only cairosvg will be attempted")

    svg_files = list(iter_svg_files(source_root))
    if args.limit and args.limit > 0:
        svg_files = svg_files[:args.limit]

    if not svg_files:
        print(f"⚠ no SVG files found under: {source_root}")
        return 0

    converted = 0
    skipped = 0
    failed = 0

    for svg_path in svg_files:
        rel = svg_path.relative_to(source_root)
        png_path = output_root / rel.with_suffix(".png")

        if png_path.exists() and not args.overwrite:
            print(f"⏭ skip: {rel}")
            skipped += 1
            continue

        ok, backend = convert_one(svg_path, png_path, args.size, browser_path)
        if ok:
            print(f"✅ {rel} -> {png_path.relative_to(output_root)} [{backend}]")
            converted += 1
        else:
            print(f"❌ {rel} [{backend}]", file=sys.stderr)
            failed += 1

    print("\n--- Summary ---")
    print(f"source : {source_root}")
    print(f"output : {output_root}")
    print(f"size   : {args.size}px")
    print(f"ok     : {converted}")
    print(f"skip   : {skipped}")
    print(f"failed : {failed}")

    return 0 if failed == 0 else 2


if __name__ == "__main__":
    raise SystemExit(main())
