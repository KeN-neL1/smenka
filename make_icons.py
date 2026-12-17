"""Рисует иконку приложения Сменка (icons/icon-180/192/512/1024.png).

Сдержанный знак: тёмный графитовый фон и четыре скруглённых квадрата
в сетке 2×2 — два рабочих дня (белые) и два выходных (приглушённые),
то есть график «2/2». Рисуется в 4× и уменьшается для гладких краёв.
"""
import os
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "icons")
os.makedirs(OUT, exist_ok=True)

S = 4096
# мягкий вертикальный градиент графита с лёгким индиго
top, bottom = (40, 40, 52), (16, 16, 20)
strip = Image.new("RGB", (1, 256))
for y in range(256):
    t = y / 255
    strip.putpixel((0, y), tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3)))
img = strip.resize((S, S), Image.BILINEAR)

d = ImageDraw.Draw(img, "RGBA")
cell, gap = 1080, 230
x0 = (S - (2 * cell + gap)) // 2
y0 = (S - (2 * cell + gap)) // 2
r = 300
cells = [
    (0, 0, (255, 255, 255, 255)),
    (1, 0, (255, 255, 255, 255)),
    (0, 1, (255, 255, 255, 46)),
    (1, 1, (255, 255, 255, 46)),
]
for cx, cy, col in cells:
    X, Y = x0 + cx * (cell + gap), y0 + cy * (cell + gap)
    d.rounded_rectangle([X, Y, X + cell, Y + cell], radius=r, fill=col)

# акцентная точка «сегодня» на первом рабочем дне
X, Y = x0, y0
dot = 230
d.ellipse([X + cell // 2 - dot // 2, Y + cell // 2 - dot // 2, X + cell // 2 + dot // 2, Y + cell // 2 + dot // 2], fill=(79, 70, 229, 255))

for size in (180, 192, 512, 1024):
    img.resize((size, size), Image.LANCZOS).save(os.path.join(OUT, f"icon-{size}.png"), optimize=True)
print("ok")
