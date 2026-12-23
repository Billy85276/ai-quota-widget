"""安裝檔專用圖示：程式圖示右下角加一個「下載箭頭」徽章，和程式本身一眼分得出來。
用法：python -I release/make-installer-icon.py（輸出 desktop/assets/installer.ico）"""
from pathlib import Path
from PIL import Image, ImageDraw

root = Path(__file__).resolve().parent.parent / "desktop" / "assets"
S = 1024
base = Image.open(root / "icon.png").convert("RGBA").resize((S, S), Image.LANCZOS)
draw = ImageDraw.Draw(base)
cx, cy, r = 742, 742, 268
draw.ellipse([cx - r - 34, cy - r - 34, cx + r + 34, cy + r + 34], fill="white")
draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill="#2563eb")
draw.rectangle([cx - 40, cy - 165, cx + 40, cy + 20], fill="white")
draw.polygon([(cx - 125, cy - 5), (cx + 125, cy - 5), (cx, cy + 115)], fill="white")
draw.rounded_rectangle([cx - 135, cy + 130, cx + 135, cy + 180], 24, fill="white")
base.save(root / "installer.ico", sizes=[(n, n) for n in (16, 24, 32, 48, 64, 128, 256)])
