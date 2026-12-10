# Logo set

An otter holding a lightbulb (an otter keeps its favourite stone; this one keeps an idea), on the app's teal.
All lettering is outlined, so the SVGs need no fonts. **Built by `scripts/build_logos.py`; don't edit the files by hand.**

| File | Ratio | Use it for |
|---|---|---|
| `icon.svg`, `icon-512.png`, `icon-192.png` | 1:1, rounded | App icon, avatars, the web app manifest |
| `icon-square.svg`, `apple-touch-icon.png` (180) | 1:1, square | Places that round corners themselves: iOS home screen, app stores |
| `favicon.svg`, `favicon-32.png` | 1:1 | Browser tab (head only, so it reads at 16 px) |
| `logo-horizontal.svg` / `.png` | 4:1 | Headers, email, the sign-in page (Cognito allows up to 4:1), light backgrounds |
| `logo-horizontal-on-dark.svg` / `.png` | 4:1 | The same on dark backgrounds (the app's top bar) |
| `logo-stacked.svg` / `.png` | 4:5 | Square-ish spaces, print, profile headers |
| `social-card.svg` / `.png` (1200 × 630) | 1.91:1 | Link previews (Open Graph, X, LinkedIn, Slack) |
| `cover-16x9.svg` / `.png` (1920 × 1080) | 16:9 | Slides, videos, store listings |

**Colors:** teal `#0F6B5C` (tile), dark teal `#0A4A40` (dots), ink `#1D2420` (name), amber `#F2B84B` (tagline on teal); otter fur `#8B5E3C`, muzzle `#F4E6D2`, bulb `#FFD76A`.
**Type:** DM Sans Bold for the name, Caveat Bold for the tagline "Built by dreamers, for dreamers."
**Clear space:** keep at least a quarter of the icon's width free around the logo; don't stretch, recolor or put the horizontal logo on busy photos.

To rebuild (for example after renaming the product, `--name`):

```bash
uv run --no-project --with fonttools --with brotli python scripts/build_logos.py [--name "New name"]
CHROMIUM_PATH=/usr/bin/chromium node scripts/render_logo_pngs.mjs
```
