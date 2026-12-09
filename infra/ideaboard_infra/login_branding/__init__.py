"""The look of the sign-in pages (Cognito managed login), in the app's own design.

Cognito ignores settings keys it does not know, without an error, so the style starts
from Cognito's own full default (`cognito_default_settings.json`, read back with
DescribeManagedLoginBrandingByClient) and overrides only values in it.
Colours follow frontend/src/theme/tokens.ts; the product name comes from the stack's settings.
"""

import base64
import json
from html import escape
from pathlib import Path
from typing import Any

from ..settings import REPO_ROOT

HERE = Path(__file__).parent
FAVICON = REPO_ROOT / "frontend" / "public" / "favicon.svg"

# frontend/src/theme/tokens.ts (keep in step)
INK = "1D2420"
INK_MUTED = "4E5B54"
SURFACE = "FFFFFF"
DESK = "E7ECE8"
DESK_DOT = "C3CDC6"
LINE = "C3CDC6"
FIELD_LINE = "5C6A63"  # 5.9:1 on white, for input borders
ACCENT = "0F6B5C"
ACCENT_DARK = "0A4A40"
ACCENT_TINT = "CFE6DF"
SUGGESTION_TINT = "F4FAF8"
ERROR = "B3261E"
STICKIES = {"yellow": "FFE48A", "pink": "FFC9D6", "blue": "BFE0FF", "green": "C8EDC0"}

LIGHTBULB = (
    "M9 21c0 .55.45 1 1 1h4c.55 0 1-.45 1-1v-1H9zm3-19C8.14 2 5 5.14 5 9c0 2.38 1.19 4.47 "
    "3 5.74V17c0 .55.45 1 1 1h6c.55 0 1-.45 1-1v-2.26c1.81-1.27 3-3.36 3-5.74 0-3.86-3.14-7-7-7"
)


def _c(hex6: str) -> str:
    """Cognito's colour format: RRGGBBAA, no #."""
    return f"{hex6.lower()}ff"


def _merge(base: dict[str, Any], over: dict[str, Any], path: str = "") -> dict[str, Any]:
    """`base` with `over` applied; refuses keys `base` lacks, since Cognito would silently ignore them."""
    out = dict(base)
    for key, value in over.items():
        if key not in base:
            raise KeyError(f"Unknown managed login setting: {path}{key}")
        out[key] = _merge(base[key], value, f"{path}{key}.") if isinstance(value, dict) and base[key] else value
    return out


def _states(default: dict[str, str], hover: dict[str, str], active: dict[str, str]) -> dict[str, Any]:
    return {"defaults": default, "hover": hover, "active": active}


def settings() -> dict[str, Any]:
    default = json.loads((HERE / "cognito_default_settings.json").read_text())
    primary = {
        "defaults": {"backgroundColor": _c(ACCENT), "textColor": _c(SURFACE)},
        "hover": {"backgroundColor": _c(ACCENT_DARK), "textColor": _c(SURFACE)},
        "active": {"backgroundColor": _c(ACCENT_DARK), "textColor": _c(SURFACE)},
    }
    secondary = _states(
        {"backgroundColor": _c(SURFACE), "borderColor": _c(ACCENT), "textColor": _c(ACCENT)},
        {"backgroundColor": _c(SUGGESTION_TINT), "borderColor": _c(ACCENT_DARK), "textColor": _c(ACCENT_DARK)},
        {"backgroundColor": _c(ACCENT_TINT), "borderColor": _c(ACCENT_DARK), "textColor": _c(ACCENT_DARK)},
    )
    idp = _states(
        {"backgroundColor": _c(SURFACE), "borderColor": _c(FIELD_LINE), "textColor": _c(INK)},
        {"backgroundColor": _c(SUGGESTION_TINT), "borderColor": _c(ACCENT), "textColor": _c(ACCENT_DARK)},
        {"backgroundColor": _c(ACCENT_TINT), "borderColor": _c(ACCENT_DARK), "textColor": _c(ACCENT_DARK)},
    )
    error = {"backgroundColor": "fdf3f2ff", "borderColor": _c(ERROR)}
    overrides: dict[str, Any] = {
        "components": {
            "pageBackground": {"image": {"enabled": True}, "lightMode": {"color": _c(DESK)}},
            "form": {
                "borderRadius": 16.0,
                "lightMode": {"backgroundColor": _c(SURFACE), "borderColor": _c(LINE)},
                "logo": {"enabled": True, "location": "CENTER", "position": "TOP", "formInclusion": "IN"},
            },
            "primaryButton": {"lightMode": primary},
            "secondaryButton": {"lightMode": secondary},
            "idpButton": {"standard": {"lightMode": idp}},
            "pageText": {
                "lightMode": {"headingColor": _c(INK), "bodyColor": _c(INK_MUTED), "descriptionColor": _c(INK_MUTED)}
            },
            "alert": {"borderRadius": 10.0, "lightMode": {"error": error}},
            "favicon": {"enabledTypes": ["SVG"]},
        },
        "componentClasses": {
            "buttons": {"borderRadius": 10.0},
            "input": {
                "borderRadius": 10.0,
                "lightMode": {
                    "defaults": {"backgroundColor": _c(SURFACE), "borderColor": _c(FIELD_LINE)},
                    "placeholderColor": _c(INK_MUTED),
                },
            },
            "inputLabel": {"lightMode": {"textColor": _c(INK)}},
            "inputDescription": {"lightMode": {"textColor": _c(INK_MUTED)}},
            "focusState": {"lightMode": {"borderColor": _c(ACCENT)}},
            "link": {"lightMode": {"defaults": {"textColor": _c(ACCENT)}, "hover": {"textColor": _c(ACCENT_DARK)}}},
            "optionControls": {
                "lightMode": {
                    "defaults": {"backgroundColor": _c(SURFACE), "borderColor": _c(FIELD_LINE)},
                    "selected": {"backgroundColor": _c(ACCENT), "foregroundColor": _c(SURFACE)},
                }
            },
            "dropDown": {
                "borderRadius": 10.0,
                "lightMode": {
                    "hover": {"itemBackgroundColor": _c(SUGGESTION_TINT), "itemBorderColor": _c(ACCENT)},
                    "match": {"itemTextColor": _c(ACCENT)},
                },
            },
            "divider": {"lightMode": {"borderColor": _c(LINE)}},
            "statusIndicator": {"lightMode": {"error": {**error, "indicatorColor": _c(ERROR)}}},
        },
        "categories": {
            "global": {"colorSchemeMode": "LIGHT", "spacingDensity": "REGULAR"},
            "form": {"location": {"horizontal": "CENTER", "vertical": "CENTER"}},
        },
    }
    return _merge(default, overrides)


def form_logo_svg(app_name: str) -> str:
    """The mark and the product name, as on the homepage."""
    name = escape(app_name)
    width = 72 + round(len(app_name) * 17.5) + 6
    # Cognito refuses logos wider than 4:1; long names get transparent space above and below.
    height = max(56, -(-width // 3.8))
    top = (height - 56) / 2
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height:.0f}" '
        f'viewBox="0 {-top} {width} {height:.0f}">'
        f'<rect x="4" y="4" width="48" height="48" rx="11" fill="#{ACCENT}"/>'
        f'<path transform="translate(13.6 13.6) scale(1.2)" fill="#{SURFACE}" d="{LIGHTBULB}"/>'
        f'<text x="66" y="38" font-family="DM Sans, system-ui, -apple-system, Segoe UI, Roboto, sans-serif" '
        f'font-size="29" font-weight="700" fill="#{INK}">{name}</text></svg>'
    )


def _sticky(x: float, y: float, size: float, color: str, angle: float, lines: int) -> str:
    """A sticky note with a soft shadow and a few hand-drawn lines of 'writing'."""
    ink = "".join(
        f'<path d="M{size * 0.14:.0f} {size * (0.3 + i * 0.17):.0f} q{size * 0.18:.0f} -6 {size * 0.36:.0f} 0 '
        f't{size * (0.36 - i * 0.08):.0f} 0" fill="none" stroke="#{INK}" stroke-opacity="0.45" stroke-width="3" '
        'stroke-linecap="round"/>'
        for i in range(lines)
    )
    return (
        f'<g transform="translate({x} {y}) rotate({angle} {size / 2} {size / 2})">'
        f'<rect x="3" y="7" width="{size}" height="{size}" rx="3" fill="#{INK}" opacity="0.12" filter="url(#soft)"/>'
        f'<rect width="{size}" height="{size}" rx="3" fill="#{color}"/>{ink}</g>'
    )


def _card(x: float, y: float, w: float, h: float, angle: float) -> str:
    rows = "".join(
        f'<rect x="20" y="{44 + i * 22}" width="{w - 40 - (i % 2) * 50}" height="8" rx="4" fill="#{LINE}"/>'
        for i in range(int((h - 60) / 22))
    )
    return (
        f'<g transform="translate({x} {y}) rotate({angle} {w / 2} {h / 2})">'
        f'<rect x="2" y="6" width="{w}" height="{h}" rx="10" fill="#{INK}" opacity="0.10" filter="url(#soft)"/>'
        f'<rect width="{w}" height="{h}" rx="10" fill="#{SURFACE}" stroke="#{LINE}"/>'
        f'<rect x="20" y="18" width="{w * 0.45:.0f}" height="12" rx="6" fill="#{ACCENT}" opacity="0.85"/>{rows}</g>'
    )


def page_background_svg() -> str:
    """The desk: a dotted surface with notes around the edges, leaving the middle clear for the form."""
    s = STICKIES
    items = [
        _sticky(110, 120, 170, s["yellow"], -6, 3),
        _card(70, 420, 300, 200, 3),
        _sticky(190, 720, 150, s["green"], 4, 2),
        _sticky(1600, 110, 160, s["pink"], 5, 3),
        _card(1500, 380, 320, 230, -3),
        _sticky(1560, 720, 170, s["blue"], -4, 3),
        _sticky(420, 860, 120, s["pink"], 8, 2),
        _sticky(1380, 860, 110, s["yellow"], -7, 2),
    ]
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080" '
        'preserveAspectRatio="xMidYMid slice">'
        '<defs><pattern id="dots" width="24" height="24" patternUnits="userSpaceOnUse">'
        f'<circle cx="2" cy="2" r="1.6" fill="#{DESK_DOT}"/></pattern>'
        '<filter id="soft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter>'
        "</defs>"
        f'<rect width="1920" height="1080" fill="#{DESK}"/><rect width="1920" height="1080" fill="url(#dots)"/>'
        + "".join(items)
        + "</svg>"
    )


def _b64(svg: str) -> str:
    return base64.b64encode(svg.encode()).decode()


def assets(app_name: str) -> list[dict[str, str]]:
    return [
        {"category": "FORM_LOGO", "color_mode": "LIGHT", "extension": "SVG", "bytes": _b64(form_logo_svg(app_name))},
        {
            "category": "PAGE_BACKGROUND",
            "color_mode": "LIGHT",
            "extension": "SVG",
            "bytes": _b64(page_background_svg()),
        },
        {"category": "FAVICON_SVG", "color_mode": "LIGHT", "extension": "SVG", "bytes": _b64(FAVICON.read_text())},
    ]
