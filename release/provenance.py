"""逐檔比對：本專案相對上游新增／修改的程式 vs 參考專案，找出相同的程式碼行與連續片段。

用法: python release/provenance.py <本專案資料夾> <放參考專案 clone 的資料夾>
  參考資料夾內要有 quota-widget、quota-deck 兩個 clone（沒有的就略過）。
  本專案需有 `upstream` 遠端（ZepiGit/Usage-Limit-Viewer-Mobile）並已 fetch。
"""
import os
import re
import subprocess
import sys

if len(sys.argv) < 3:
    sys.exit(__doc__)
REPO = os.path.abspath(sys.argv[1])
REF_ROOT = os.path.abspath(sys.argv[2])
REFS = {k: os.path.join(REF_ROOT, k) for k in ["quota-widget", "quota-deck"] if os.path.isdir(os.path.join(REF_ROOT, k))}
EXT = {".kt", ".java", ".js", ".mjs", ".ts", ".tsx", ".html", ".css", ".py", ".sh", ".xml", ".swift", ".kts", ".json"}
SKIP_DIRS = {"node_modules", ".git", "build", "dist", ".gradle"}
sys.stdout.reconfigure(encoding="utf-8")


def norm(line):
    return re.sub(r"\s+", " ", line.strip())


def useful(s):
    """太短、註解、import 這類通用內容不算。"""
    return len(s) >= 28 and not s.startswith(("//", "/*", "*", "#", "import ", "package ", "<!--", "@", "from "))


def files_of(root):
    for d, ds, fs in os.walk(root):
        ds[:] = [x for x in ds if x not in SKIP_DIRS]
        for f in fs:
            if os.path.splitext(f)[1].lower() in EXT:
                yield os.path.join(d, f)


def read(path):
    try:
        return open(path, encoding="utf-8", errors="ignore").read().splitlines()
    except OSError:
        return []


def index(root):
    lines, blocks = {}, set()
    for p in files_of(root):
        useful_lines = [s for s in (norm(x) for x in read(p)) if useful(s)]
        for s in useful_lines:
            lines.setdefault(s, os.path.relpath(p, root))
        blocks.update(tuple(useful_lines[i:i + 4]) for i in range(len(useful_lines) - 3))
    return lines, blocks


def git(*args):
    return subprocess.check_output(["git", "-C", REPO, *args], text=True, errors="ignore")


base = git("merge-base", "HEAD", "upstream/main").strip()
changed = git("diff", "--name-only", "--diff-filter=AM", base, "HEAD").splitlines()
added = set(git("diff", "--name-only", "--diff-filter=A", base, "HEAD").splitlines())
index_of = {name: index(path) for name, path in REFS.items()}
totals = {name: [0, 0] for name in REFS}
files = lines_total = 0
for rel in changed:
    if os.path.splitext(rel)[1].lower() not in EXT or rel.endswith("package-lock.json"):
        continue
    if rel in added:
        mine = [norm(x) for x in read(os.path.join(REPO, rel))]
    else:  # 既有檔案只看我們新增的行
        mine = [norm(x[1:]) for x in git("diff", "-U0", base, "HEAD", "--", rel).splitlines() if x.startswith("+") and not x.startswith("+++")]
    mine = [s for s in mine if useful(s)]
    if not mine:
        continue
    files += 1
    lines_total += len(mine)
    blocks = {tuple(mine[i:i + 4]) for i in range(len(mine) - 3)}
    for name, (lines, ref_blocks) in index_of.items():
        same = sum(1 for s in mine if s in lines)
        shared = len(blocks & ref_blocks)
        totals[name][0] += same
        totals[name][1] += shared
        if shared:
            print(f"連續片段相同：{rel} ↔ {name}（{shared} 個 4 行區塊）")
print(f"比對檔案 {files} 個，有效行數 {lines_total}")
for name, (same, shared) in totals.items():
    print(f"{name}: 相同單行 {same}，連續 4 行相同的區塊 {shared}")
