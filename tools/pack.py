"""把目录内容打成小红书小工具 zip。

要点（来自上传校验器的实际报错）：
  * zip entry 必须用 POSIX 风格的 "/" 分隔符，Windows 的 Compress-Archive 会写 "\\" 被拒；
  * 压缩的是「与 index.html 同级的那批文件」本身，不能多套一层目录；
  * 只允许官方《能力清单》列出的文件类型。

用法: python pack.py <src_dir> <out_zip>
"""

import argparse
import os
import sys
import zipfile

ALLOWED_EXT = {
    ".html", ".css", ".js",
    ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg",
    ".woff", ".woff2", ".json",
    ".mp3", ".m4a", ".aac", ".wav", ".mp4",
}
SKIP_NAMES = {".DS_Store", "Thumbs.db"}
SKIP_DIRS = {"node_modules", ".git"}


def collect_entries(src: str) -> list[tuple[str, str]]:
    entries: list[tuple[str, str]] = []
    for root, dirs, files in os.walk(src):
        dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
        for name in sorted(files):
            if name in SKIP_NAMES or name.endswith(".map"):
                continue
            ext = os.path.splitext(name)[1].lower()
            if ext not in ALLOWED_EXT:
                raise SystemExit(f"[pack] 不支持的文件类型：{name}")
            full = os.path.join(root, name)
            arcname = os.path.relpath(full, src).replace(os.sep, "/")
            if "\\" in arcname or arcname.startswith("/") or ".." in arcname.split("/"):
                raise SystemExit(f"[pack] 非法路径：{arcname}")
            entries.append((full, arcname))
    return entries


def pack(src: str, out: str) -> None:
    src = os.path.abspath(src)
    out = os.path.abspath(out)
    if not os.path.isdir(src):
        raise SystemExit(f"[pack] 源目录不存在：{src}")

    entries = collect_entries(src)
    names = [arcname for _, arcname in entries]
    if "index.html" not in names:
        raise SystemExit("[pack] 缺少根目录 index.html")
    if len([n for n in names if n.endswith(".html")]) != 1:
        raise SystemExit("[pack] 包内只能有一个 .html 入口文件")

    if os.path.exists(out):
        os.remove(out)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for full, arcname in entries:
            zf.write(full, arcname)

    size = os.path.getsize(out)
    print(f"[pack] {len(entries)} 个文件 → {out}（{size / 1024:.1f} KB）")
    for arcname in names:
        print(f"        {arcname}")


def main() -> None:
    parser = argparse.ArgumentParser(description="把目录内容打成符合小红书规范的小工具 zip")
    parser.add_argument("src", help="源目录（与 index.html 同级）")
    parser.add_argument("out", help="输出 zip 路径")
    args = parser.parse_args()
    try:
        pack(args.src, args.out)
    except SystemExit:
        raise
    except Exception as error:  # noqa: BLE001 - 打包失败必须显式报错
        print(f"[pack] 失败：{error}", file=sys.stderr)
        raise SystemExit(1) from error


if __name__ == "__main__":
    main()
