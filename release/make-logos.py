"""由三家圖示（裁自使用者的圖）產生系統匣用的小圖：Codex、Antigravity 去掉白色底，Claude 維持原樣。
用法：python -I make_logos.py <res資料夾> <輸出 logos.js> <預覽資料夾>"""
import base64, sys, pathlib
import numpy as np
from PIL import Image
from collections import deque

res, out_js, preview = map(pathlib.Path, sys.argv[1:4])
preview.mkdir(parents=True, exist_ok=True)
SIZE = 32


def remove_white(im):
    a = np.asarray(im.convert("RGBA")).astype(np.float32)
    rgb, alpha = a[..., :3], a[..., 3]
    whiteness = rgb.min(axis=2)
    near_white = (whiteness >= 195) & ((rgb.max(axis=2) - whiteness) <= 28) & (alpha > 128)
    # 只有「和圖外連通」的白色才算底；圖案裡面的白（例如 >_）保留
    empty = near_white | (alpha <= 128)
    outside = np.zeros(empty.shape, bool)
    queue = deque()
    h, w = empty.shape
    for x in range(w):
        for y in (0, h - 1):
            if empty[y, x] and not outside[y, x]:
                outside[y, x] = True; queue.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if empty[y, x] and not outside[y, x]:
                outside[y, x] = True; queue.append((y, x))
    while queue:
        y, x = queue.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and empty[ny, nx] and not outside[ny, nx]:
                outside[ny, nx] = True; queue.append((ny, nx))
    # 圖示外框留下的淡灰邊線：貼著底、顏色不鮮豔的像素也一起削掉（鮮豔的圖案不受影響）
    grayish = ((rgb.max(axis=2) - whiteness) <= 38) & (whiteness >= 90)
    for _ in range(6):
        near = outside.copy()
        near[1:] |= outside[:-1]; near[:-1] |= outside[1:]; near[:, 1:] |= outside[:, :-1]; near[:, :-1] |= outside[:, 1:]
        outside = outside | (near & grayish)
    result = a.copy()
    result[outside, 3] = 0
    # 邊緣：貼著底的像素用「離白色多遠」決定透明度，做出柔邊
    grown = outside.copy()
    for _ in range(3):
        step = grown.copy()
        step[1:] |= grown[:-1]; step[:-1] |= grown[1:]; step[:, 1:] |= grown[:, :-1]; step[:, :-1] |= grown[:, 1:]
        grown = step
    band = grown & ~outside
    soft = np.clip((255 - whiteness) / (255 - 190), 0, 1)
    result[band, 3] = np.minimum(result[band, 3], soft[band] * 255)
    return Image.fromarray(result.clip(0, 255).astype(np.uint8), "RGBA")


def to_small(im):
    return im.resize((SIZE, SIZE), Image.LANCZOS)


logos = {}
for name in ["claude", "codex", "antigravity"]:
    im = Image.open(res / f"aiq_ic_{name}.png").convert("RGBA")
    if name != "claude":
        im = remove_white(im)
    # 先放大輸出給人看，再縮成小圖
    bg = Image.new("RGBA", im.size, (32, 36, 44, 255))
    bg.alpha_composite(im)
    bg.convert("RGB").save(preview / f"logo-{name}-on-dark.png")
    small = to_small(im)
    # 縮小時避免透明邊緣帶白邊：以預乘 alpha 縮
    arr = np.asarray(im).astype(np.float32)
    prem = arr.copy()
    prem[..., :3] *= prem[..., 3:4] / 255
    ps = Image.fromarray(prem.clip(0, 255).astype(np.uint8), "RGBA").resize((SIZE, SIZE), Image.LANCZOS)
    pa = np.asarray(ps).astype(np.float32)
    al = pa[..., 3:4]
    rgb = np.where(al > 0, pa[..., :3] * 255 / np.maximum(al, 1), 0)
    final = np.concatenate([rgb, al], axis=2).clip(0, 255).astype(np.uint8)
    small = Image.fromarray(final, "RGBA")
    small.save(preview / f"logo-{name}-{SIZE}.png")
    logos[name] = base64.b64encode(final.tobytes()).decode()

lines = ["// 系統匣圖示用的三家小圖（32×32 RGBA）。Codex、Antigravity 已去背；由 make_logos.py 產生，請勿手改。",
         '"use strict";',
         f"const SIZE = {SIZE};",
         "const decode = (text) => Buffer.from(text, \"base64\");",
         "module.exports = {", "  SIZE,"]
for name, data in logos.items():
    lines.append(f'  {name}: decode("{data}"),')
lines.append("};")
out_js.write_text("\n".join(lines) + "\n", encoding="utf-8")
print("ok", out_js, out_js.stat().st_size)
