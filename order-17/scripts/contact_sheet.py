"""Draw public/dishes/*.webp into one labelled contact sheet PNG: python3 scripts/contact_sheet.py out.png"""
import json, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
TILE, LABEL, COLS = 320, 64, 6

menu = json.loads((ROOT / "seed" / "menu.json").read_text())["items"]
rows = -(-len(menu) // COLS)
sheet = Image.new("RGB", (COLS * TILE, rows * (TILE + LABEL)), "white")
draw = ImageDraw.Draw(sheet)
zh, en = ImageFont.truetype(FONT, 24), ImageFont.truetype(FONT, 17)
for n, it in enumerate(menu):
    x, y = (n % COLS) * TILE, (n // COLS) * (TILE + LABEL)
    sheet.paste(Image.open(ROOT / "public" / "dishes" / f"{it['id']}.webp").resize((TILE - 8, TILE - 8)), (x + 4, y + 4))
    draw.text((x + 8, y + TILE), it["name"]["zh"], font=zh, fill="#222")
    draw.text((x + 8, y + TILE + 32), it["name"]["en"][:34], font=en, fill="#777")
sheet.save(sys.argv[1])
