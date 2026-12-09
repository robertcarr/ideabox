"""Which AWS account each stage may use. Anything not listed here is refused."""

STAGE_ACCOUNTS: dict[str, str] = {
    "dev": "476474658599",
    # "prod": not assigned yet (ARCHITECTURE.md)
}


class WrongAccountError(Exception):
    pass


def assert_account(stage: str, account_id: str) -> None:
    expected = STAGE_ACCOUNTS.get(stage)
    if expected is None:
        raise WrongAccountError(f"No AWS account is assigned to stage '{stage}'. Add it to STAGE_ACCOUNTS first.")
    if account_id != expected:
        raise WrongAccountError(
            f"Stage '{stage}' must deploy to account {expected}, but these credentials are for {account_id}. Refusing."
        )
