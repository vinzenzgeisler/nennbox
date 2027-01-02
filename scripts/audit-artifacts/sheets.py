"""Contact sheets: 6 pieces per sheet, JPEG <=1400px wide. Usage: python3 sheets.py <dir>"""
import sys, glob, os
from PIL import Image, ImageDraw
d = sys.argv[1]
CW, CH, PAD = 440, 900, 10  # 3 cols x 2 rows = 1340 px

def sheet(items, name):
    for i in range(0, len(items), 6):
        img = Image.new('RGB', (3 * CW + 4 * PAD, 2 * (CH + 24) + 3 * PAD), '#888')
        dr = ImageDraw.Draw(img)
        for j, (label, path) in enumerate(items[i:i + 6]):
            im = Image.open(path).convert('RGB')
            im = im.resize((CW, int(im.height * CW / im.width)))
            x = PAD + (j % 3) * (CW + PAD)
            y = PAD + (j // 3) * (CH + 24 + PAD)
            dr.text((x, y + 4), label, fill='white')
            img.paste(im.crop((0, 0, CW, CH)), (x, y + 24))
        img.save(f"{d}/sheet-{name}-{i // 6 + 1:02d}.jpg", quality=80)

for scheme in ('light', 'dark'):
    fs = sorted(glob.glob(f"{d}/mails/*.{scheme}.png"))
    sheet([(os.path.basename(f)[:-4], f) for f in fs], f"mails-{scheme}")
fs = sorted(glob.glob(f"{d}/pdfs/*.png"))
sheet([(os.path.basename(f)[:-4], f) for f in fs], "pdfs")
