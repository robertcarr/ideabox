import pytest

from ideaboard_core.auth import NotAuthenticated, principal_from_event


def event_with(claims):
    return {"requestContext": {"authorizer": {"jwt": {"claims": claims}}}}


def test_reads_verified_claims():
    p = principal_from_event(event_with({"sub": "u1", "email": "a@b.c", "given_name": "Ann"}))
    assert (p.user_id, p.email, p.name, p.is_platform_admin) == ("u1", "a@b.c", "Ann", False)


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("[platform-admins beta]", {"platform-admins", "beta"}),
        ("[a,b]", {"a", "b"}),
        (["x", "y"], {"x", "y"}),
        (None, set()),
        ("[]", set()),
    ],
)
def test_parses_group_claims_in_every_shape_api_gateway_sends(raw, expected):
    p = principal_from_event(event_with({"sub": "u1", "cognito:groups": raw}))
    assert p.groups == expected


@pytest.mark.parametrize("event", [{}, {"requestContext": {}}, event_with({}), event_with({"email": "no-sub@x.y"})])
def test_refuses_requests_without_a_verified_subject(event):
    with pytest.raises(NotAuthenticated):
        principal_from_event(event)
