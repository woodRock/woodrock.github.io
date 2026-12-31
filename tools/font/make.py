"""Draw Wood Pixel, the heading typeface: Mona Sans ExtraBold set on a 16-unit grid.

    python3 tools/font/make.py          # needs Pillow and fontTools

Only rerun this to add characters. The result is committed in src/public/fonts/.
"""
from collections import defaultdict
from pathlib import Path

from fontTools.fontBuilder import FontBuilder
from fontTools.pens.ttGlyphPen import TTGlyphPen
from PIL import Image, ImageDraw, ImageFont

FONTS = Path(__file__).resolve().parents[2] / "src/public/fonts"
EM, UNIT, PAD, BASE = 16, 64, 6, 20  # pixels per em, font units per pixel, margins
CHARS = [chr(c) for c in range(32, 127)] + list("·–—‘’“”…×→©éèêëöüñç")
EXTENDED = list("ĀāĒēĪīŌōŪū")


def load(name):
    font = ImageFont.truetype(str(FONTS / name), EM)
    font.set_variation_by_axes([112, 800])
    return font


def bitmap(font, char):
    image = Image.new("1", (EM * 3, BASE + EM), 0)
    draw = ImageDraw.Draw(image)
    draw.fontmode = "1"
    draw.text((PAD, BASE), char, font=font, fill=1, anchor="ls")
    return {(x - PAD, BASE - 1 - y) for y in range(image.height) for x in range(image.width) if image.getpixel((x, y))}


def outline(cells):
    """Trace the outer and inner edges of a set of pixels."""
    starts = defaultdict(list)
    for x, y in cells:
        for (dx, dy), a, b in [((0, 1), (x, y + 1), (x + 1, y + 1)), ((1, 0), (x + 1, y + 1), (x + 1, y)),
                               ((0, -1), (x + 1, y), (x, y)), ((-1, 0), (x, y), (x, y + 1))]:
            if (x + dx, y + dy) not in cells:
                starts[a].append(b)
    pen = TTGlyphPen(None)
    while starts:
        first = next(iter(starts))
        loop, here, last = [first], first, None
        while True:
            options = starts[here]
            # At a corner shared by two pixels, turn right so each keeps its own outline.
            options.sort(key=lambda p: last is not None and (p[0] - here[0], p[1] - here[1]) != (last[1], -last[0]))
            there = options.pop(0)
            if not options:
                del starts[here]
            last, here = (there[0] - here[0], there[1] - here[1]), there
            if here == first:
                break
            loop.append(here)
        corners = [p for i, p in enumerate(loop)
                   if (p[0] - loop[i - 1][0], p[1] - loop[i - 1][1]) != (loop[(i + 1) % len(loop)][0] - p[0], loop[(i + 1) % len(loop)][1] - p[1])]
        pen.moveTo(tuple(v * UNIT for v in corners[0]))
        for p in corners[1:]:
            pen.lineTo(tuple(v * UNIT for v in p))
        pen.closePath()
    return pen.glyph()


glyphs, widths, cmap = {".notdef": TTGlyphPen(None).glyph()}, {".notdef": (8 * UNIT, 0)}, {}
for font, chars in [(load("mona-sans-latin-wdth-normal.woff2"), CHARS), (load("mona-sans-latin-ext-wdth-normal.woff2"), EXTENDED)]:
    for char in chars:
        name = f"u{ord(char):04X}"
        cells = bitmap(font, char)
        glyphs[name] = outline(cells)
        width = round(font.getlength(char))
        if cells:  # always leave one clear pixel before the next letter
            width = max(width, max(x for x, _ in cells) + 2)
        widths[name] = (width * UNIT, min((x for x, _ in cells), default=0) * UNIT)
        cmap[ord(char)] = name

builder = FontBuilder(EM * UNIT, isTTF=True)
builder.setupGlyphOrder(list(glyphs))
builder.setupCharacterMap(cmap)
builder.setupGlyf(glyphs)
builder.setupHorizontalMetrics(widths)
builder.setupHorizontalHeader(ascent=15 * UNIT, descent=-4 * UNIT)
builder.setupNameTable({"familyName": "Wood Pixel", "styleName": "Regular",
                        "licenseDescription": "SIL Open Font License 1.1. Drawn from a typeface by the authors named in OFL.txt."})
builder.setupOS2(sTypoAscender=15 * UNIT, sTypoDescender=-4 * UNIT, usWinAscent=17 * UNIT, usWinDescent=5 * UNIT)
builder.setupPost()
builder.font.flavor = "woff"
builder.save(FONTS / "wood-pixel.woff")
print(f"{len(cmap)} characters, {(FONTS / 'wood-pixel.woff').stat().st_size / 1024:.0f} KB")
