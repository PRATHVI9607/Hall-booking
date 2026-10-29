"""Rebuilds the brand images in ../images from logo-source.png.

Run: python3 -I build-brand-assets.py   (needs Pillow and numpy)
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

here = Path(__file__).parent
out = here.parent / 'images'
src = Image.open(here / 'logo-source.png').convert('RGB')
CARD = np.array([254, 253, 251], float)  # sampled card colour, mapped to pure white


def matte(img):
    """White card -> transparent: alpha from the darkest channel, colour un-blended from white."""
    a = np.clip(np.asarray(img, float) * 255 / CARD, 0, 255)
    alpha = (255 - a.min(axis=2)) / 255
    alpha = np.clip((alpha - 0.03) / 0.97, 0, 1)  # drop faint card noise
    safe = np.maximum(alpha, 1e-3)[..., None]
    rgb = np.clip((a - 255 * (1 - safe)) / safe, 0, 255)
    return Image.fromarray(np.dstack([rgb, alpha * 255]).astype('uint8'), 'RGBA')


def trim(im):
    return im.crop(im.getchannel('A').point(lambda v: 255 if v > 8 else 0).getbbox())


def sharpen(im):
    return im.filter(ImageFilter.UnsharpMask(radius=1.0, percent=40, threshold=2))


def fit(im, box):
    im = im.copy()
    im.thumbnail(box, Image.LANCZOS)
    return sharpen(im)


def canvas(size, mark, bg=(0, 0, 0, 0)):
    c = Image.new('RGBA', (size, size), bg)
    c.alpha_composite(mark, ((size - mark.width) // 2, (size - mark.height) // 2))
    return c


mark = trim(matte(src.crop((330, 160, 940, 773))))  # C + hall + pin, no wordmark
full = trim(matte(src.crop((140, 160, 1110, 1060))))


def safe_mark(size, radius_frac):
    """Largest scale where every opaque pixel lies inside a circle of radius_frac * size."""
    ys, xs = np.nonzero(np.asarray(mark.getchannel('A')) > 8)
    r = np.hypot(xs - mark.width / 2, ys - mark.height / 2).max()
    k = radius_frac * size / r
    return sharpen(mark.resize((round(mark.width * k), round(mark.height * k)), Image.LANCZOS))


# Home-screen icon: mark ~70% on white.
canvas(1024, fit(mark, (717, 717)), (255, 255, 255, 255)).convert('RGB').save(
    out / 'icon.png', optimize=True
)

# Adaptive icon: mark inside the 66% safe circle; white background colour is set in app.config.ts.
fg = canvas(1024, safe_mark(1024, 0.33))
fg.save(out / 'android-icon-foreground.png', optimize=True)

# Themed (monochrome) icon: alpha silhouette of the same layout.
Image.merge('RGBA', (*[Image.new('L', fg.size, 255)] * 3, fg.getchannel('A'))).save(
    out / 'android-icon-monochrome.png', optimize=True
)

# Splash: light = transparent mark; dark = mark on a white rounded square (navy roof needs light ground).
def small_png(im, path):
    # 256-colour palette keeps splash files tiny; shown at 120dp so 360px is 3x.
    im.quantize(256, Image.FASTOCTREE, dither=Image.NONE).save(path, optimize=True)


small_png(canvas(360, fit(mark, (285, 285))), out / 'splash-icon.png')
tile = canvas(360, fit(mark, (240, 240)), (255, 255, 255, 255))
mask = Image.new('L', (360, 360), 0)
ImageDraw.Draw(mask).rounded_rectangle((0, 0, 359, 359), 80, fill=255)
tile.putalpha(mask)
small_png(tile, out / 'splash-icon-dark.png')

# In-app logos, transparent; the Logo component puts them on a white card in dark mode.
fit(full, (560, 560)).save(out / 'logo-full.webp', quality=75, method=6)
fit(mark, (192, 192)).save(out / 'logo-mark.webp', quality=82, method=6)
