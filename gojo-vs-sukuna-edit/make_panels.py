from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import math, random

OUT = Path(__file__).parent / "assets" / "panels"
OUT.mkdir(parents=True, exist_ok=True)
W, H = 2000, 1160

f_big = ImageFont.truetype("/System/Library/Fonts/Supplemental/Impact.ttf", 210)
f_med = ImageFont.truetype("/System/Library/Fonts/Supplemental/Impact.ttf", 130)
f_sub = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 48)
f_tag = ImageFont.truetype("/System/Library/Fonts/Supplemental/Arial Bold.ttf", 34)

def speed_lines(d, cx, cy, color, n=90, r0=260, w=3, seed=1):
    rng = random.Random(seed)
    for i in range(n):
        a = (2 * math.pi * i / n) + rng.uniform(-0.02, 0.02)
        ri = r0 + rng.randint(-40, 80)
        d.line([(cx + ri*math.cos(a), cy + ri*math.sin(a)),
                (cx + 1500*math.cos(a), cy + 1500*math.sin(a))],
               fill=color, width=rng.randint(2, w+2))

def centered(d, y, text, font, fill=(255,255,255), stroke=(0,0,0), sw=8):
    bbox = d.textbbox((0,0), text, font=font, stroke_width=sw)
    tw = bbox[2] - bbox[0]
    x = (W - tw) // 2
    d.text((x, y), text, font=font, fill=fill, stroke_width=sw, stroke_fill=stroke)

def manga_frame(d, accent):
    # Outer comic border + corner brackets
    d.rectangle([60, 110, W-60, H-110], outline=(255,255,255), width=5)
    d.rectangle([74, 124, W-74, H-124], outline=accent, width=3)

# 1. Title
im = Image.new("RGB", (W, H), (8, 8, 12))
d = ImageDraw.Draw(im)
speed_lines(d, W//2, H//2, (70, 70, 90), n=110, r0=320, w=3, seed=10)
d.polygon([(0,0),(W//2+80,0),(W//2-80,H),(0,H)], fill=(12, 22, 55))
d.polygon([(W//2+80,0),(W,0),(W,H),(W//2-80,H)], fill=(55, 10, 14))
speed_lines(d, W//2, H//2, (220, 220, 240), n=70, r0=380, w=2, seed=11)
d.line([(W//2+80,0),(W//2-80,H)], fill=(255,255,255), width=14)
manga_frame(d, (200,200,220))
centered(d, 250, "JJK // SHINJUKU SHOWDOWN", f_tag, fill=(255,210,80), sw=4)
centered(d, 380, "GOJO  VS  SUKUNA", f_big)
centered(d, 670, "THE HONORED ONE  //  KING OF CURSES", f_sub, fill=(225,225,235))
im.save(OUT / "p1.png")

# 2. Gojo
im = Image.new("RGB", (W, H), (6, 16, 46))
d = ImageDraw.Draw(im)
speed_lines(d, W//2, H//2, (70, 160, 255), n=120, r0=220, w=4, seed=22)
for r, col, w in [(420,(40,120,255),6),(320,(110,190,255),10),(220,(200,240,255),14),(120,(255,255,255),6)]:
    d.ellipse([W//2-r, H//2-r, W//2+r, H//2+r], outline=col, width=w)
manga_frame(d, (90, 180, 255))
centered(d, 230, "SATORU GOJO — SIX EYES", f_tag, fill=(130,210,255), sw=4)
centered(d, 370, "LIMITLESS", f_big, fill=(235,248,255))
centered(d, 660, "CURSED TECHNIQUE LAPSE: BLUE  //  HOLLOW PURPLE", f_sub, fill=(170,220,255))
im.save(OUT / "p2.png")

# 3. Sukuna
im = Image.new("RGB", (W, H), (44, 6, 10))
d = ImageDraw.Draw(im)
speed_lines(d, W//2, H//2, (220, 40, 50), n=120, r0=240, w=4, seed=33)
# Cleave / Dismantle cross-slashes
slashes = [((180,980),(1820,180),18),((260,1060),(1900,260),10),((100,880),(1740,80),10),
           ((220,180),(1780,980),14),((340,140),(1880,920),8)]
for p1, p2, w in slashes:
    d.line([p1, p2], fill=(255, 60, 60), width=w+6)
    d.line([p1, p2], fill=(255, 230, 230), width=max(2, w//2))
manga_frame(d, (255, 70, 70))
centered(d, 230, "RYOMEN SUKUNA — DISMANTLE & CLEAVE", f_tag, fill=(255,150,150), sw=4)
centered(d, 370, "KING OF CURSES", f_big, fill=(255,235,235))
centered(d, 660, "DOMAIN EXPANSION: MALEVOLENT SHRINE", f_sub, fill=(255,180,180))
im.save(OUT / "p3.png")

# 4. Domain clash
im = Image.new("RGB", (W, H), (10, 10, 16))
d = ImageDraw.Draw(im)
d.polygon([(0,0),(W//2+120,0),(W//2-120,H),(0,H)], fill=(10, 28, 78))
d.polygon([(W//2+120,0),(W,0),(W,H),(W//2-120,H)], fill=(78, 12, 18))
speed_lines(d, W//4, H//2, (90,180,255), n=70, r0=160, w=3, seed=44)
speed_lines(d, 3*W//4, H//2, (255,80,80), n=70, r0=160, w=3, seed=45)
d.line([(W//2+120,0),(W//2-120,H)], fill=(255,255,255), width=22)
manga_frame(d, (255,255,255))
centered(d, 230, "BARRIERLESS  VS  SURE-HIT VOID", f_tag, fill=(255,220,110), sw=4)
centered(d, 370, "DOMAIN CLASH", f_big)
centered(d, 660, "UNLIMITED VOID  ×  MALEVOLENT SHRINE", f_sub)
im.save(OUT / "p4.png")

# 5. Infinity vs Cleave (Hollow Purple clash)
im = Image.new("RGB", (W, H), (28, 8, 52))
d = ImageDraw.Draw(im)
speed_lines(d, W//2, H//2, (190, 90, 255), n=140, r0=180, w=5, seed=55)
for r in (460, 360, 260, 160):
    d.ellipse([W//2-r, H//2-r, W//2+r, H//2+r], outline=(220,140,255), width=8)
d.line([(160,1000),(1840,160)], fill=(255,255,255), width=16)
d.line([(160,160),(1840,1000)], fill=(255,90,120), width=12)
manga_frame(d, (210, 120, 255))
centered(d, 230, "200% HOLLOW PURPLE  //  WORLD-BISECTING SLASH", f_tag, fill=(230,170,255), sw=4)
centered(d, 385, "INFINITY VS CLEAVE", f_med)
centered(d, 640, "THE STRONGEST IN HISTORY  VS  THE STRONGEST TODAY", f_sub)
im.save(OUT / "p5.png")

# 6. Finale CTA
im = Image.new("RGB", (W, H), (6, 6, 8))
d = ImageDraw.Draw(im)
speed_lines(d, W//2, H//2, (120, 120, 140), n=90, r0=300, w=3, seed=66)
manga_frame(d, (255, 210, 80))
centered(d, 240, "STAND PROUD — YOU ARE STRONG", f_tag, fill=(255,210,80), sw=4)
centered(d, 370, "WHO WINS?", f_big)
centered(d, 660, "DROP YOUR WINNER IN THE COMMENTS  •  SUBSCRIBE", f_sub, fill=(230,230,230))
im.save(OUT / "p6.png")
print("Rendered p1..p6")
