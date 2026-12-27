#!/usr/bin/env python3
import os
from PIL import Image
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'publish', 'common', 'art')
os.makedirs(OUT, exist_ok=True)
key = Image.open(os.path.join(ROOT, 'public/art/key-art.png')).convert('RGB')
key.resize((900, 1600), Image.LANCZOS).save(os.path.join(OUT, 'key-art.webp'), 'WEBP', quality=80, method=6)
icon = Image.open(os.path.join(ROOT, 'public/art/app-icon.png')).convert('RGB')
icon.resize((256, 256), Image.LANCZOS).save(os.path.join(OUT, 'app-icon.webp'), 'WEBP', quality=84, method=6)
for f in os.listdir(OUT):
    print(f, os.path.getsize(os.path.join(OUT, f)))
