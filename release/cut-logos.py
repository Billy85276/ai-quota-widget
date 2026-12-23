# 三家圖示去背：從 aiq_ic_*.png（裁自使用者提供的原圖）去掉白底，產生系統匣圖示背景用的 desktop/logos.js。
# 用法：python release/cut-logos.py
import base64, zlib
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
N = 64  # 系統匣圖示每格取 4×4 個樣本，16×16 剛好用 64×64
lines = []
for name in ("claude", "codex", "antigravity"):
    im = Image.open(ROOT / f"app/src/main/res/drawable-nodpi/aiq_ic_{name}.png").convert("RGBA")
    if name != "claude":  # Claude 本身就是橘色方塊，沒有白底
        a = np.asarray(im).astype(float)
        rgb = a[..., :3]
        alpha = np.clip((rgb.max(-1) - rgb.min(-1) - 6) / 60, 0, 1)
        flood = Image.new("L", (im.width + 2, im.height + 2), 0)
        flood.paste(Image.fromarray(((alpha > .35) * 255).astype(np.uint8)), (1, 1))
        ImageDraw.floodfill(flood, (0, 0), 128)
        hole = np.asarray(flood)[1:-1, 1:-1] == 0  # 圖形裡面的白字保留
        body = Image.fromarray(((hole | (alpha > .35)) * 255).astype(np.uint8))
        core = np.asarray(body.filter(ImageFilter.MaxFilter(9)).filter(ImageFilter.MinFilter(15))) > 0
        alpha = np.where(hole | core, 1, alpha)[..., None]
        color = np.where(alpha > .02, (rgb - 255 * (1 - alpha)) / np.maximum(alpha, .02), 0)
        im = Image.fromarray(np.dstack([np.clip(color, 0, 255), alpha[..., 0] * a[..., 3]]).astype(np.uint8), "RGBA")
        im = im.crop(im.getchannel("A").point(lambda v: 255 if v > 20 else 0).getbbox())
    k = N / max(im.size)
    im = im.resize((round(im.width * k), round(im.height * k)), Image.LANCZOS)
    tile = Image.new("RGBA", (N, N))
    tile.alpha_composite(im, ((N - im.width) // 2, (N - im.height) // 2))
    lines.append(f'  {name}: "{base64.b64encode(zlib.compress(tile.tobytes(), 9)).decode()}",')
(ROOT / "desktop/logos.js").write_text(
    '// 由 release/cut-logos.py 產生，不要手改。三家去背 logo：64×64 RGBA，壓縮後轉成文字。\n"use strict";\nconst zlib = require("zlib");\nconst DATA = {\n'
    + "\n".join(lines)
    + '\n};\nconst SIZE = 64;\nconst LOGOS = Object.fromEntries(Object.entries(DATA).map(([name, text]) => [name, zlib.inflateSync(Buffer.from(text, "base64"))]));\nmodule.exports = { LOGOS, SIZE };\n',
    encoding="utf-8", newline="\n")
print("desktop/logos.js")
