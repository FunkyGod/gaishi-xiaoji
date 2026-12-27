#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""生成《盖世小鸡 · 珍植保卫战》各平台发布素材到 publish/materials/（不修改 dist/ 与 release/）。"""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
KEY = os.path.join(ROOT, 'public', 'art', 'key-art.png')
ICON = os.path.join(ROOT, 'public', 'art', 'app-icon.png')
OUT = os.path.join(ROOT, 'publish', 'materials')
SHOTS = os.path.join(OUT, 'shots')
PROMO = os.path.join(OUT, 'promo-base')
os.makedirs(SHOTS, exist_ok=True)
FONT_BOLD = 'C:/Windows/Fonts/msyhbd.ttc'
FONT_ART = 'C:/Windows/Fonts/STHUPO.TTF'

def font(path, size):
    return ImageFont.truetype(path, size)

def save(im, name, **kw):
    p = os.path.join(OUT, name)
    im.save(p, **kw)
    print(name, im.size, os.path.getsize(p))

def add_title(im, main='盖世小鸡', sub='珍植保卫战', main_size=150, sub_size=72, top=26, color=(255, 249, 233), stroke=(16, 62, 54)):
    im = im.convert('RGBA')
    layer = Image.new('RGBA', im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    # 主标题
    f = font(FONT_ART, main_size)
    st = max(6, main_size // 14)
    bbox = d.textbbox((0, 0), main, font=f, stroke_width=st)
    tw = bbox[2] - bbox[0]
    x = (im.width - tw) // 2 - bbox[0]
    y = top
    sh = Image.new('RGBA', im.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(sh)
    sd.text((x + main_size // 22, y + main_size // 18), main, font=f, fill=(8, 30, 26, 170), stroke_width=st, stroke_fill=(8, 30, 26, 170))
    sh = sh.filter(ImageFilter.GaussianBlur(max(2, main_size // 28)))
    im = Image.alpha_composite(im, sh)
    d = ImageDraw.Draw(layer)
    for dy in range(st + 4, 0, -2):
        d.text((x, y + dy), main, font=f, fill=stroke + (255,), stroke_width=st, stroke_fill=stroke + (255,))
    d.text((x, y), main, font=f, fill=color + (255,), stroke_width=st, stroke_fill=stroke + (255,))
    d.text((x, y), main, font=f, fill=color + (255,), stroke_width=2, stroke_fill=(255, 255, 255, 235))
    # 副标题
    fs = font(FONT_BOLD, sub_size)
    ss = max(4, sub_size // 10)
    bb = d.textbbox((0, 0), sub, font=fs, stroke_width=ss)
    sw = bb[2] - bb[0]
    sx = (im.width - sw) // 2 - bb[0]
    sy = y + (bbox[3] - bbox[1]) + main_size // 4
    d.rounded_rectangle([(im.width - sw) // 2 - sub_size, sy - sub_size // 5, (im.width + sw) // 2 + sub_size, sy + (bb[3] - bb[1]) + sub_size // 2], radius=sub_size, fill=(196, 62, 44, 235), outline=(255, 222, 150, 255), width=max(3, sub_size // 14))
    d.text((sx, sy), sub, font=fs, fill=(255, 250, 236, 255), stroke_width=ss, stroke_fill=(112, 30, 24, 255))
    return Image.alpha_composite(im, layer).convert('RGB')

key = Image.open(KEY).convert('RGB')

# 1) 图标 512x512（原图直接使用）
Image.open(ICON).convert('RGB').resize((512, 512), Image.LANCZOS).save(os.path.join(OUT, 'icon-512.png'), optimize=True)
print('icon-512.png', os.path.getsize(os.path.join(OUT, 'icon-512.png')))

# 2) TapTap Play 封面 600x800（3:4，无文字）
c34 = key.crop((0, 380, 1080, 1820)).resize((600, 800), Image.LANCZOS)
save(c34, 'cover-600x800.webp', format='WEBP', quality=88, method=6)
save(c34, 'cover-600x800.jpg', format='JPEG', quality=90, optimize=True)

# 3) 小红书封面 600x800（含标题）
xhs = add_title(c34.copy(), main_size=84, sub_size=40, top=14)
save(xhs, 'cover-600x800-xhs.jpg', format='JPEG', quality=92, optimize=True)

# 4) 抖音封面 900x1200（含标题）
dy = add_title(key.crop((0, 380, 1080, 1820)).resize((900, 1200), Image.LANCZOS), main_size=126, sub_size=58, top=24)
save(dy, 'cover-900x1200.jpg', format='JPEG', quality=92, optimize=True)

# 5) 横版宣传图 1920x1080：主视觉 16:9 构图 + 标题（仅标题）
wide = key.crop((0, 780, 1080, 1388)).resize((1920, 1080), Image.LANCZOS)
wide = add_title(wide, main_size=170, sub_size=74, top=34)
save(wide, 'banner-1920x1080.png', format='PNG', optimize=True)
save(wide, 'banner-1920x1080.jpg', format='JPEG', quality=92, optimize=True)

# 6) 方图宣传图 1440x1440：主视觉方形构图 + 标题
sq = key.crop((0, 430, 1080, 1510)).resize((1440, 1440), Image.LANCZOS)
sq = add_title(sq, main_size=168, sub_size=74, top=28)
save(sq, 'square-1440x1440.png', format='PNG', optimize=True)
save(sq, 'square-1440x1440.jpg', format='JPEG', quality=92, optimize=True)

print('materials done ->', OUT)
