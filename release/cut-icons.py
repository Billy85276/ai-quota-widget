# 從使用者提供的圖直接裁出三家圖示：轉正 → 裁切 → 去掉玻璃背景 → 圓角磁磚 PNG
import sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC = sys.argv[1]
OUT = sys.argv[2]
N = 256  # 輸出尺寸
im = Image.open(SRC).convert("RGB")


def rounded_mask(size, radius, scale=4):
    big = Image.new("L", (size * scale, size * scale), 0)
    ImageDraw.Draw(big).rounded_rectangle((0, 0, size * scale - 1, size * scale - 1), radius * scale, fill=255)
    return big.resize((size, size), Image.LANCZOS)


def hsv_arrays(img):
    a = np.asarray(img.convert("HSV")).astype(np.float32)
    return a[..., 1], a[..., 2]


def component(mask, bridge=5):
    """只留下最靠近中央的那一塊（先稍微膨脹，讓雲朵裡被白字切開的部分連在一起）。"""
    grown = np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(bridge))) > 0
    h, w = mask.shape
    ys, xs = np.nonzero(grown)
    i = np.argmin((xs - w / 2) ** 2 + (ys - h / 2) ** 2)
    img = Image.fromarray(grown.astype(np.uint8) * 255).copy()
    ImageDraw.floodfill(img, (int(xs[i]), int(ys[i])), 128)
    return (np.asarray(img) == 128) & mask


def bbox(mask):
    ys, xs = np.nonzero(mask)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


# Claude：本身就是橘色圓角方塊
def orange_box(angle):
    c = im.crop((170, 90, 400, 320)).rotate(angle, Image.BICUBIC, expand=False, fillcolor=(255, 255, 255))
    hsv = np.asarray(c.convert("HSV")).astype(int)
    orange = (hsv[..., 1] > 95) & (hsv[..., 0] < 28) & (hsv[..., 2] > 150)
    b = bbox(component(orange))
    return (b[2] - b[0]) * (b[3] - b[1]), c, b


# 找出讓橘色方塊最「正」的角度（外框面積最小）
best = min((orange_box(a / 2) + (a / 2,) for a in range(-40, 11)), key=lambda t: t[0])
_, c, (x0, y0, x1, y1), angle = best
print("claude angle", angle)
hsv = np.asarray(c.convert("HSV")).astype(int)
orange = component((hsv[..., 1] > 95) & (hsv[..., 0] < 28) & (hsv[..., 2] > 150))
filled = Image.fromarray(orange.astype(np.uint8) * 255).copy()
ImageDraw.floodfill(filled, (0, 0), 128)
face = (np.asarray(filled) != 128)  # 橘色方塊＋裡面的白色光芒
rays = face & ~orange
ys, xs = np.nonzero(rays)
cx, cy = xs.mean(), ys.mean()  # 以光芒中心為中心，與原圖構圖一致
side = max(x1 - x0, y1 - y0) * 0.94
box = (cx - side / 2, cy - side / 2, cx + side / 2, cy + side / 2)
# 方塊外露出的少許角落：用原圖橘色的漸層（以橘色像素擬合的平面）補上
rgb = np.asarray(c).astype(np.float32)
oy, ox = np.nonzero(orange)
A = np.c_[ox, oy, np.ones_like(ox)]
coef = np.linalg.lstsq(A, rgb[oy, ox], rcond=None)[0]
gy, gx = np.mgrid[0:c.height, 0:c.width]
plane = np.clip(np.stack([gx, gy, np.ones_like(gx)], -1) @ coef, 0, 255)
soft = np.asarray(Image.fromarray(face.astype(np.uint8) * 255).filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(1))).astype(np.float32)[..., None] / 255
merged = Image.fromarray((rgb * soft + plane * (1 - soft)).astype(np.uint8))
tile = merged.resize((c.width * 4, c.height * 4), Image.LANCZOS).crop(tuple(int(v * 4) for v in box)).resize((N, N), Image.LANCZOS)
out = Image.new("RGBA", (N, N))
out.paste(tile, (0, 0), rounded_mask(N, int(N * 0.22)))
out.save(f"{OUT}/claude.png")


def on_white(crop_box, angle, name, fill_ratio):
    """把有顏色的圖形（雲、拱門）連同內部白字原樣取出，放在乾淨白色圓角磁磚上。"""
    g = im.crop(crop_box).rotate(angle, Image.BICUBIC, expand=False, fillcolor=(255, 255, 255))
    g = g.resize((g.width * 4, g.height * 4), Image.LANCZOS)
    s, v = hsv_arrays(g)
    shape = component(s > 70, 9)
    hull = np.asarray(Image.fromarray(shape.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(5))) > 0
    # 補洞：圖形內部的白字（>_）、混色偏灰的地方都屬於圖形本身
    filled = Image.fromarray(hull.astype(np.uint8) * 255).copy()
    ImageDraw.floodfill(filled, (0, 0), 128)
    inside_img = Image.fromarray((np.asarray(filled) != 128).astype(np.uint8) * 255)
    x0, y0, x1, y1 = bbox(np.asarray(inside_img) > 0)
    pad = 8
    box = (x0 - pad, y0 - pad, x1 + pad, y1 + pad)
    g, s = g.crop(box), s[box[1]:box[3], box[0]:box[2]]
    inside_img = inside_img.crop(box)
    inside = np.asarray(inside_img) > 0
    core = np.asarray(inside_img.filter(ImageFilter.MinFilter(9))) > 0
    # 內部一律保留原像素；只有邊緣用飽和度柔和過渡到白底
    alpha = np.where(core, 1.0, np.where(inside, np.clip((s - 30) / 60, 0, 1), 0.0)).astype(np.float32)
    rgb = np.asarray(g).astype(np.float32)
    white = np.full_like(rgb, 255)
    mixed = rgb * alpha[..., None] + white * (1 - alpha[..., None])
    graphic = Image.fromarray(mixed.astype(np.uint8))
    gw, gh = graphic.size
    scale = N * fill_ratio / max(gw, gh)
    graphic = graphic.resize((max(1, round(gw * scale)), max(1, round(gh * scale))), Image.LANCZOS)
    face = Image.new("RGB", (N, N), (255, 255, 255))
    face.paste(graphic, ((N - graphic.width) // 2, (N - graphic.height) // 2))
    out = Image.new("RGBA", (N, N))
    out.paste(face, (0, 0), rounded_mask(N, int(N * 0.22)))
    out.save(f"{OUT}/{name}.png")


on_white((480, 40, 720, 290), 0, "codex", 0.70)
on_white((800, 80, 1050, 330), 9, "antigravity", 0.70)
print("ok")
