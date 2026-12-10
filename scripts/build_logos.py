#!/usr/bin/env python3
"""Builds the logo set (SVG) in frontend/public/brand/: an otter holding a lightbulb, plus the wordmark.

Lettering is converted to outlines from the app's own fonts (DM Sans for the name, Caveat for the
tagline), so the files look the same everywhere, with no fonts installed. Run from the repo root:

    uv run --no-project --with fonttools --with brotli python scripts/build_logos.py
    CHROMIUM_PATH=/usr/bin/chromium node scripts/render_logo_pngs.mjs     # PNG sizes for icons and cards

The product name is a setting (docs/DEPLOY.md); pass --name to build the set for another name.
"""

import argparse
from pathlib import Path

from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
FONTS = ROOT / "frontend" / "node_modules" / "@fontsource"
OUT = ROOT / "frontend" / "public" / "brand"

# Brand colors (frontend/src/theme/tokens.ts) and the otter's own.
TEAL, TEAL_DARK, TEAL_TINT = "#0F6B5C", "#0A4A40", "#CFE6DF"
INK, DESK, DESK_DOT, WHITE, AMBER = "#1D2420", "#E7ECE8", "#C3CDC6", "#FFFFFF", "#F2B84B"
FUR, FUR_DARK, MUZZLE, NOSE, BLUSH = "#8B5E3C", "#6B4329", "#F4E6D2", "#2A1A12", "#F2A0A0"
BULB, BULB_GLOW, BULB_BASE = "#FFD76A", "#FFF1C2", "#7E8A84"

TAGLINE = "Built by dreamers, for dreamers."


# ---- The otter, drawn in a 200 × 200 box ------------------------------------------------------


def otter(full: bool = True) -> str:
    """The otter: a wide, flat head with small low ears, a pale muzzle with whiskers, and (when `full`)
    its body holding a glowing lightbulb, the way an otter holds its favourite stone."""
    parts: list[str] = []
    if full:
        parts += [
            # Body, its pale throat and chest, and the bulb's glow.
            f'<ellipse cx="100" cy="194" rx="58" ry="60" fill="{FUR}"/>',
            f'<ellipse cx="100" cy="168" rx="34" ry="30" fill="{MUZZLE}"/>',
            f'<circle cx="100" cy="152" r="31" fill="{BULB_GLOW}" opacity="0.55"/>',
        ]
    parts += [
        # Small ears, low on the sides, then the wide head.
        f'<circle cx="47" cy="80" r="10" fill="{FUR}"/><circle cx="47" cy="80" r="5" fill="{FUR_DARK}"/>',
        f'<circle cx="153" cy="80" r="10" fill="{FUR}"/><circle cx="153" cy="80" r="5" fill="{FUR_DARK}"/>',
        f'<ellipse cx="100" cy="94" rx="60" ry="46" fill="{FUR}"/>',
        # The pale lower face, and the two round whisker pads.
        f'<ellipse cx="100" cy="114" rx="44" ry="25" fill="{MUZZLE}"/>',
        f'<ellipse cx="87" cy="110" rx="17" ry="12" fill="#FBF4EA"/>',
        f'<ellipse cx="113" cy="110" rx="17" ry="12" fill="#FBF4EA"/>',
        # Whiskers.
        f'<path d="M74 106 L44 100 M73 111 L42 111 M74 116 L45 122 M126 106 L156 100 M127 111 L158 111 M126 116 L155 122" '
        f'fill="none" stroke="{FUR_DARK}" stroke-width="1.7" stroke-linecap="round" opacity="0.75"/>',
        *[f'<circle cx="{x}" cy="{y}" r="1.5" fill="{FUR_DARK}"/>' for x, y in ((82, 110), (87, 115), (118, 110), (113, 115))],
        # Eyes with highlights, rosy cheeks.
        f'<circle cx="76" cy="84" r="7" fill="{NOSE}"/><circle cx="78.5" cy="81.5" r="2.3" fill="{WHITE}"/>',
        f'<circle cx="124" cy="84" r="7" fill="{NOSE}"/><circle cx="126.5" cy="81.5" r="2.3" fill="{WHITE}"/>',
        f'<ellipse cx="64" cy="99" rx="6.5" ry="4" fill="{BLUSH}" opacity="0.75"/>',
        f'<ellipse cx="136" cy="99" rx="6.5" ry="4" fill="{BLUSH}" opacity="0.75"/>',
        # A broad otter nose and a small smile.
        f'<path d="M88 98 Q100 92 112 98 Q109 106 100 106.5 Q91 106 88 98 Z" fill="{NOSE}"/>',
        f'<ellipse cx="96" cy="97.6" rx="3" ry="1.5" fill="{WHITE}" opacity="0.6"/>',
        f'<path d="M100 106.5 V110 M100 110 Q95 115.5 90 111.5 M100 110 Q105 115.5 110 111.5" '
        f'fill="none" stroke="{NOSE}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>',
    ]
    if full:
        parts += [
            # The lightbulb: glass, shine, screw base; paws holding it from both sides.
            f'<circle cx="100" cy="152" r="19" fill="{BULB}"/>',
            f'<path d="M91 146 Q93 139 100 138" fill="none" stroke="{WHITE}" stroke-width="3" stroke-linecap="round" opacity="0.8"/>',
            f'<rect x="92" y="168" width="16" height="11" rx="2.5" fill="{BULB_BASE}"/>',
            f'<path d="M92 172.5 H108 M92 176 H108" stroke="#5E6964" stroke-width="1.4"/>',
            f'<ellipse cx="80" cy="162" rx="11" ry="8.5" fill="{FUR_DARK}"/>',
            f'<ellipse cx="120" cy="162" rx="11" ry="8.5" fill="{FUR_DARK}"/>',
            f'<path d="M75 159 Q80 156 85 159 M115 159 Q120 156 125 159" fill="none" stroke="{FUR}" stroke-width="1.6" stroke-linecap="round"/>',
        ]
    return "".join(parts)


def mark(
    size: float,
    *,
    x: float = 0,
    y: float = 0,
    radius_ratio: float = 0.22,
    dots: bool = True,
    full: bool = True,
    background: str = TEAL,
) -> str:
    """The app icon: the otter on a rounded teal square, `size` wide, with its top-left corner at (x, y)."""
    r = size * radius_ratio
    clip = f"clip{int(size)}_{int(x)}_{int(y)}"
    pattern = f"dots{int(size)}_{int(x)}_{int(y)}"
    dot_fill = ""
    if dots:
        step = size / 9
        dot_fill = (
            f'<defs><pattern id="{pattern}" width="{step:.2f}" height="{step:.2f}" patternUnits="userSpaceOnUse" '
            f'x="{x}" y="{y}"><circle cx="{step / 2:.2f}" cy="{step / 2:.2f}" r="{size / 260:.2f}" fill="{TEAL_DARK}"/></pattern></defs>'
            f'<rect x="{x}" y="{y}" width="{size}" height="{size}" rx="{r:.2f}" fill="url(#{pattern})"/>'
        )
    # The otter fills the square, cut off at the bottom by its rounded edge.
    scale = size / 200 * (0.98 if full else 1.0)
    shift_y = y + (size * 0.06 if full else size * 0.08)
    shift_x = x + (size - 200 * scale) / 2
    return (
        f'<defs><clipPath id="{clip}"><rect x="{x}" y="{y}" width="{size}" height="{size}" rx="{r:.2f}"/></clipPath></defs>'
        f'<rect x="{x}" y="{y}" width="{size}" height="{size}" rx="{r:.2f}" fill="{background}"/>{dot_fill}'
        f'<g clip-path="url(#{clip})"><g transform="translate({shift_x:.2f} {shift_y:.2f}) scale({scale:.4f})">{otter(full)}</g></g>'
    )


# ---- Lettering as outlines -------------------------------------------------------------------


class Lettering:
    def __init__(self, font_file: Path):
        self.font = TTFont(font_file)
        self.glyphs = self.font.getGlyphSet()
        self.cmap = self.font.getBestCmap()
        self.upm = self.font["head"].unitsPerEm
        self.ascent = self.font["hhea"].ascent

    def width(self, text: str, size: float, tracking: float = 0) -> float:
        units = sum(self.glyphs[self.cmap[ord(c)]].width for c in text)
        return units * size / self.upm + tracking * size * (len(text) - 1)

    def path(self, text: str, size: float, x: float, baseline: float, tracking: float = 0) -> str:
        """One SVG path for `text`, `size` px tall (em), starting at x on the given baseline."""
        scale = size / self.upm
        pen = SVGPathPen(self.glyphs)
        cursor = 0.0
        for c in text:
            name = self.cmap[ord(c)]
            self.glyphs[name].draw(TransformPen(pen, (scale, 0, 0, -scale, x + cursor, baseline)))
            cursor += self.glyphs[name].width * scale + tracking * size
        return pen.getCommands()


def svg(width: float, height: float, body: str, title: str) -> str:
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width:g} {height:g}" width="{width:g}" height="{height:g}" '
        f'role="img" aria-label="{title}"><title>{title}</title>{body}</svg>\n'
    )


def desk_background(width: float, height: float, fill: str, dot: str, step: float = 24) -> str:
    return (
        f'<defs><pattern id="desk" width="{step}" height="{step}" patternUnits="userSpaceOnUse">'
        f'<circle cx="{step / 2}" cy="{step / 2}" r="1.4" fill="{dot}"/></pattern></defs>'
        f'<rect width="{width}" height="{height}" fill="{fill}"/><rect width="{width}" height="{height}" fill="url(#desk)"/>'
    )


# ---- The set ---------------------------------------------------------------------------------


def build(name: str) -> dict[str, str]:
    sans = Lettering(FONTS / "dm-sans" / "files" / "dm-sans-latin-700-normal.woff2")
    hand = Lettering(FONTS / "caveat" / "files" / "caveat-latin-700-normal.woff2")
    files: dict[str, str] = {}
    tracking = -0.02

    # 1:1 app icon (also for avatars and app stores) and the favicon (head only, reads at 16 px).
    files["icon.svg"] = svg(512, 512, mark(512), f"{name} logo")
    files["favicon.svg"] = svg(64, 64, mark(64, radius_ratio=0.25, dots=False, full=False), name)
    # Full-bleed square, for platforms that round the corners themselves (iOS home screen, app stores).
    files["icon-square.svg"] = svg(512, 512, mark(512, radius_ratio=0), f"{name} logo")

    # 4:1 horizontal: icon + name, for headers and the sign-in page (Cognito allows up to 4:1).
    for variant, text_color in (("", INK), ("-on-dark", WHITE)):
        h = 160
        icon = 128
        size = 96
        word = sans.width(name, size, tracking)
        content = icon + 32 + word
        w = max(h * 4, content + 32)
        x0 = (w - content) / 2
        baseline = h / 2 + size * 0.36
        body = mark(icon, x=x0, y=(h - icon) / 2) + (
            f'<path d="{sans.path(name, size, x0 + icon + 32, baseline, tracking)}" fill="{text_color}"/>'
        )
        files[f"logo-horizontal{variant}.svg"] = svg(w, h, body, f"{name} logo")

    # 4:5 stacked: icon above the name, for square-ish spaces and print.
    w, h = 640, 800
    icon = 400
    size = 104
    word = sans.width(name, size, tracking)
    body = mark(icon, x=(w - icon) / 2, y=110) + (
        f'<path d="{sans.path(name, size, (w - word) / 2, 110 + icon + 150, tracking)}" fill="{INK}"/>'
    )
    files["logo-stacked.svg"] = svg(w, h, body, f"{name} logo")

    # 1.91:1 social card (Open Graph and link previews: 1200 × 630).
    w, h = 1200, 630
    icon = 320
    size, tag_size = 112, 60
    x_text = 80 + icon + 60
    body = desk_background(w, h, TEAL, TEAL_DARK, 30)
    # A light tile, so the icon stands out on the teal card.
    body += mark(icon, x=80, y=(h - icon) / 2, dots=False, background=TEAL_TINT)
    body += f'<path d="{sans.path(name, size, x_text, 312, tracking)}" fill="{WHITE}"/>'
    body += f'<path d="{hand.path(TAGLINE, tag_size, x_text + 4, 392)}" fill="{AMBER}"/>'
    if sans.width(name, size, tracking) > w - x_text - 48 or hand.width(TAGLINE, tag_size) > w - x_text - 48:
        raise SystemExit("The name or tagline is too long for the social card; shorten it or lower the sizes.")
    files["social-card.svg"] = svg(w, h, body, f"{name}: {TAGLINE}")

    # 16:9 cover (slides, video, store listings: 1920 × 1080).
    w, h = 1920, 1080
    icon = 440
    size, tag_size = 150, 96
    word, tag = sans.width(name, size, tracking), hand.width(TAGLINE, tag_size)
    body = desk_background(w, h, DESK, DESK_DOT, 32)
    body += mark(icon, x=(w - icon) / 2, y=150)
    body += f'<path d="{sans.path(name, size, (w - word) / 2, 150 + icon + 170, tracking)}" fill="{INK}"/>'
    body += f'<path d="{hand.path(TAGLINE, tag_size, (w - tag) / 2, 150 + icon + 290)}" fill="{TEAL}"/>'
    files["cover-16x9.svg"] = svg(w, h, body, f"{name}: {TAGLINE}")
    return files


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--name", default="Ideaboard", help="the product name (default: Ideaboard)")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    for file, content in build(args.name).items():
        (OUT / file).write_text(content, encoding="utf-8")
        print(f"wrote {(OUT / file).relative_to(ROOT)}")


if __name__ == "__main__":
    main()
