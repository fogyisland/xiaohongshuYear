"""输出 zip 的条目清单（JSON），供 validate.mjs 校验实际产物。

用法: python zipinfo.py <zip>
"""

import json
import os
import sys
import zipfile


def describe(path: str) -> dict:
    with zipfile.ZipFile(path) as zf:
        infos = zf.infolist()
        entries = [
            {
                "name": info.filename,
                "size": info.file_size,
                "compressed": info.compress_size,
                "isDir": info.is_dir(),
            }
            for info in infos
        ]
    return {
        "zipSize": os.path.getsize(path),
        "count": len(entries),
        "entries": entries,
    }


def main() -> None:
    if len(sys.argv) != 2:
        print("usage: python zipinfo.py <zip>", file=sys.stderr)
        raise SystemExit(2)
    path = sys.argv[1]
    if not os.path.isfile(path):
        print(f"zip not found: {path}", file=sys.stderr)
        raise SystemExit(2)
    try:
        print(json.dumps(describe(path), ensure_ascii=False))
    except zipfile.BadZipFile as error:
        print(f"bad zip: {error}", file=sys.stderr)
        raise SystemExit(2) from error


if __name__ == "__main__":
    main()
