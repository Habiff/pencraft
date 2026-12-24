#!/usr/bin/env python3
"""Builds every Pencraft logo file from one mark.

The mark is the leaf pen drawn as a line on a flat lime tile, the same one the
desktop app sidebar uses. Run from the repository root:

    pip install cairosvg pillow fonttools playwright && python -m playwright install chromium
    python docs/brand/build.py

Outputs: docs/brand/*.svg|png, the brand card (docs/brand/brand-card.png), the
desktop app and tray icons, the extension icons, the site favicon, touch icon
and Open Graph image, and the GitHub social preview (docs/assets/social-preview.png).
"""

import io
import os
import sys
from pathlib import Path

import cairosvg
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
BRAND = ROOT / 'docs' / 'brand'
FONTS = ROOT / 'scripts' / 'videos' / 'fonts'

LIME = '#c8f169'
INK = '#111413'
PAPER = '#f7f8f5'
PEN_PATHS = [
    'M5.2 18.8c.9-4.6 3.8-8.3 8.9-10.5l5-2.6-2.4 4.5c-2.1 5.1-5.7 8-10.6 9.1z',
    'M5.6 18.4 11.8 12',
]


def pen_group(x: float, y: float, size: float, stroke: float = 2.3, color: str = INK) -> str:
    scale = size / 24
    paths = ''.join(f'<path d="{d}"/>' for d in PEN_PATHS)
    return (
        f'<g transform="translate({x:.2f} {y:.2f}) scale({scale:.5f})" fill="none" stroke="{color}" '
        f'stroke-width="{stroke}" stroke-linecap="round" stroke-linejoin="round">{paths}</g>'
    )


def tile(x: float, y: float, size: float, stroke: float = 2.3, edge: bool = True) -> str:
    """Lime tile with the pen. Proportions match the sidebar mark: 32 px tile, 10 px radius, 18 px pen."""
    r = size * 10 / 32
    pen = size * 18 / 32
    off = (size - pen) / 2
    edge_svg = (
        f'<rect x="{x + size * 0.008:.2f}" y="{y + size * 0.008:.2f}" width="{size * 0.984:.2f}" height="{size * 0.984:.2f}" '
        f'rx="{r * 0.98:.2f}" fill="none" stroke="{INK}" stroke-opacity="0.10" stroke-width="{size * 0.016:.2f}"/>'
        if edge
        else ''
    )
    return f'<rect x="{x}" y="{y}" width="{size}" height="{size}" rx="{r:.2f}" fill="{LIME}"/>{edge_svg}' + pen_group(x + off, y + off, pen, stroke)


def svg(width: float, height: float, body: str) -> str:
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}">{body}</svg>\n'


def wordmark_path(text: str, font_size: float, x: float, baseline: float, tracking: float = -0.02) -> tuple[str, float]:
    """Manrope ExtraBold glyph outlines, so the wordmark SVG needs no font."""
    font = TTFont(FONTS / 'Manrope.ttf')
    font = instantiateVariableFont(font, {'wght': 800})
    glyphs = font.getGlyphSet()
    cmap = font.getBestCmap()
    upm = font['head'].unitsPerEm
    scale = font_size / upm
    pen = SVGPathPen(glyphs)
    cursor = 0.0
    for ch in text:
        name = cmap[ord(ch)]
        tpen = TransformPen(pen, (scale, 0, 0, -scale, x + cursor, baseline))
        glyphs[name].draw(tpen)
        cursor += glyphs[name].width * scale + tracking * font_size
    return pen.getCommands(), cursor - tracking * font_size


def png(svg_text: str, size: int, out: Path | None = None) -> Image.Image:
    data = cairosvg.svg2png(bytestring=svg_text.encode(), output_width=size, output_height=size)
    image = Image.open(io.BytesIO(data)).convert('RGBA')
    if out:
        out.parent.mkdir(parents=True, exist_ok=True)
        image.save(out)
    return image


def main() -> None:
    BRAND.mkdir(parents=True, exist_ok=True)

    mark = svg(512, 512, tile(0, 0, 512))
    (BRAND / 'pencraft-mark.svg').write_text(mark)
    (BRAND / 'pencraft-pen.svg').write_text(svg(24, 24, pen_group(0, 0, 24)))
    (BRAND / 'pencraft-pen-white.svg').write_text(svg(24, 24, pen_group(0, 0, 24, color='#ffffff')))

    # Wordmark: tile + "Pencraft".
    path, width = wordmark_path('Pencraft', 112, 168, 106)
    total = 168 + width + 8
    wordmark = svg(round(total), 140, tile(0, 4, 132) + f'<path d="{path}" fill="{INK}"/>')
    (BRAND / 'pencraft-wordmark.svg').write_text(wordmark)
    path_w, _ = wordmark_path('Pencraft', 112, 168, 106)
    (BRAND / 'pencraft-wordmark-on-dark.svg').write_text(svg(round(total), 140, tile(0, 4, 132) + f'<path d="{path_w}" fill="#ffffff"/>'))

    for size in (16, 32, 64, 128, 256, 512, 1024):
        png(mark, size, BRAND / 'png' / f'pencraft-mark-{size}.png')
    cairosvg.svg2png(bytestring=wordmark.encode(), write_to=str(BRAND / 'png' / 'pencraft-wordmark.png'), output_width=round(total) * 2)

    # Small sizes get a slightly heavier pen so the line survives at 16 px.
    small = svg(512, 512, tile(0, 0, 512, stroke=2.7, edge=False))

    # Desktop app icon (Windows .ico, macOS png) and tray.
    png(mark, 1024, ROOT / 'desktop' / 'build' / 'icon.png')
    sizes = [16, 24, 32, 48, 64, 128, 256]
    frames = [png(small if s <= 32 else mark, s) for s in sizes]
    for target in (ROOT / 'desktop' / 'build' / 'icon.ico', ROOT / 'desktop' / 'resources' / 'icon.ico'):
        frames[-1].save(target, format='ICO', sizes=[(s, s) for s in sizes], append_images=frames[:-1])
    png(small, 32, ROOT / 'desktop' / 'resources' / 'tray.png')
    png(small, 16, ROOT / 'desktop' / 'resources' / 'tray@16.png')

    # Browser extension.
    for s in (16, 48, 128):
        png(small if s <= 16 else mark, s, ROOT / 'extension' / 'icons' / f'icon{s}.png')

    # Site.
    (ROOT / 'public' / 'favicon.svg').write_text(mark)
    touch = svg(180, 180, f'<rect width="180" height="180" fill="{LIME}"/>' + pen_group(39, 39, 102))
    png(touch, 180).convert('RGB').save(ROOT / 'public' / 'apple-touch-icon.png')

    # Brand card, social preview and OG image are HTML pages rendered by Chromium.
    from playwright.sync_api import sync_playwright

    with sync_playwright() as p:
        browser = p.chromium.launch()
        for html, out, w, h, scale in [
            (BRAND / 'brand-card.html', BRAND / 'brand-card.png', 1600, 1200, 2),
            (BRAND / 'social-preview.html', ROOT / 'docs' / 'assets' / 'social-preview.png', 1280, 640, 1),
            (BRAND / 'og-image.html', ROOT / 'public' / 'og-image.png', 1200, 630, 1),
        ]:
            page = browser.new_page(viewport={'width': w, 'height': h}, device_scale_factor=scale)
            page.goto(html.as_uri())
            page.wait_for_timeout(400)
            page.screenshot(path=str(out), full_page=out.name == 'brand-card.png')
            page.close()
        browser.close()
    for out in (ROOT / 'docs' / 'assets' / 'social-preview.png', ROOT / 'public' / 'og-image.png'):
        Image.open(out).convert('RGB').save(out, optimize=True)
    print('Brand files written.')


if __name__ == '__main__':
    sys.exit(main())
