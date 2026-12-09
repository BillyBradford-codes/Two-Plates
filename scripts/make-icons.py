"""Draws the Two Plates launcher icon: two overlapping plates (one per person) on enamel white."""
import os
from PIL import Image, ImageDraw, ImageChops

RES = os.path.join(os.path.dirname(__file__), '..', 'app', 'src', 'main', 'res')
BG = (0xF2, 0xF4, 0xF1, 255)
P1 = (0x4A, 0x5F, 0xC1)
P2 = (0xE0, 0xA1, 0x24)

def plates(size, scale_dp):
    """Returns an RGBA image `size` px square; geometry in dp units of a 108dp canvas (adaptive) or 48dp (legacy)."""
    s = size / scale_dp
    S = 4  # supersample
    W = size * S
    def ring(color, cx):
        im = Image.new('RGB', (W, W), (255, 255, 255))
        d = ImageDraw.Draw(im)
        r = 19.5 * s * S
        cy = W / 2
        stroke = 7.5 * s * S
        d.ellipse([cx * S - r, cy - r, cx * S + r, cy + r], fill=color)
        d.ellipse([cx * S - r + stroke, cy - r + stroke, cx * S + r - stroke, cy + r - stroke], fill=(255, 255, 255))
        return im
    c = size / 2
    a = ring(P1, c - 9 * s)
    b = ring(P2, c + 9 * s)
    mixed = ImageChops.multiply(a, b)  # where plates overlap the colours multiply, like the loading screen
    mask = ImageChops.invert(mixed.convert('L')).point(lambda v: 255 if v > 8 else int(v * 30))
    out = Image.new('RGBA', (W, W), (0, 0, 0, 0))
    out.paste(mixed, (0, 0), mask)
    return out.resize((size, size), Image.LANCZOS)

DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}
for name, k in DENS.items():
    d = os.path.join(RES, f'mipmap-{name}')
    os.makedirs(d, exist_ok=True)
    fg = plates(int(108 * k), 108)
    fg.save(os.path.join(d, 'ic_launcher_foreground.png'))
    # legacy square icon (only used by very old launchers)
    n = int(48 * k)
    base = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    m = Image.new('L', (n * 4, n * 4), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, n * 4 - 1, n * 4 - 1], radius=n * 4 * 0.22, fill=255)
    m = m.resize((n, n), Image.LANCZOS)
    base.paste(Image.new('RGBA', (n, n), BG), (0, 0), m)
    base.alpha_composite(plates(n, 30))
    base.save(os.path.join(d, 'ic_launcher.png'))
# store listing-size preview
prev = Image.new('RGBA', (512, 512), BG)
prev.alpha_composite(plates(512, 108))
prev.save(os.path.join(os.path.dirname(__file__), '..', 'docs', 'icon.png'))
print('icons written')
