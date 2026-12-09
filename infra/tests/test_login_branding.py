"""The sign-in pages' style: only settings Cognito knows, in the app's colours and name."""

import base64

import pytest

from ideaboard_infra import login_branding as b


def test_overrides_only_known_settings():
    with pytest.raises(KeyError, match="components.pageBackground.colour"):
        b._merge(
            {"components": {"pageBackground": {"color": "x"}}}, {"components": {"pageBackground": {"colour": "y"}}}
        )


def test_style_uses_the_app_colours():
    s = b.settings()
    assert s["components"]["primaryButton"]["lightMode"]["defaults"]["backgroundColor"] == "0f6b5cff"
    assert s["components"]["form"]["logo"]["enabled"] is True
    assert s["categories"]["global"]["colorSchemeMode"] == "LIGHT"
    # Everything else is Cognito's default, untouched.
    assert s["categories"]["auth"]["federation"]["interfaceStyle"] == "BUTTON_LIST"


def test_logo_shows_the_product_name_escaped():
    logo = base64.b64decode(next(a["bytes"] for a in b.assets("Spark & Pad") if a["category"] == "FORM_LOGO")).decode()
    assert "Spark &amp; Pad" in logo


def test_assets_fit_one_request():
    total = sum(len(a["bytes"]) for a in b.assets("Ideaboard"))
    assert total < 1_500_000  # Cognito's limit is 2 MB per request, settings included


@pytest.mark.parametrize("name", ["Ideaboard", "A", "A much longer product name"])
def test_logo_ratio_is_one_cognito_accepts(name):
    import re

    svg = b.form_logo_svg(name)
    w, h = (float(v) for v in re.search(r'width="([\d.]+)" height="([\d.]+)"', svg).groups())
    assert 1 <= w / h <= 4
