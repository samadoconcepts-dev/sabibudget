import json
from jose import JWTError, jwt

from app.core.config import settings


class PrivyConfigurationError(RuntimeError):
    """Raised when Privy authentication is not configured on this API."""


class PrivyTokenError(ValueError):
    """Raised when a Privy token is invalid or its identity claims do not match."""


def verify_privy_token(token: str) -> dict:
    """Verify a Privy ES256 token using this app's public verification key.

    The key is copied from Privy Dashboard > App settings. It is public
    verification material; never use the App Secret or a private signing key.
    """
    app_id = settings.privy_app_id
    verification_key = settings.privy_verification_key
    if not app_id or not verification_key:
        raise PrivyConfigurationError("Privy authentication is not configured.")

    public_key = verification_key.replace("\\n", "\n").strip()
    try:
        header = jwt.get_unverified_header(token)
        if header.get("alg") != "ES256":
            raise PrivyTokenError("Unsupported Privy token algorithm.")
        claims = jwt.decode(
            token,
            public_key,
            algorithms=["ES256"],
            audience=app_id,
            issuer="privy.io",
            options={"require_exp": True, "require_iat": True, "require_sub": True},
        )
    except PrivyTokenError:
        raise
    except JWTError as exc:
        raise PrivyTokenError("The Privy token is invalid or expired.") from exc

    if not isinstance(claims.get("sub"), str) or not claims["sub"].startswith("did:privy:"):
        raise PrivyTokenError("The Privy token does not contain a valid user identity.")
    return claims


def google_profile_from_identity_claims(claims: dict) -> tuple[str, str]:
    """Read email/name only from the signature-verified Privy identity token."""
    linked_accounts = claims.get("linked_accounts")
    if isinstance(linked_accounts, str):
        try:
            linked_accounts = json.loads(linked_accounts)
        except (TypeError, json.JSONDecodeError) as exc:
            raise PrivyTokenError("The Privy identity token has invalid linked accounts.") from exc
    if not isinstance(linked_accounts, list):
        raise PrivyTokenError("The Privy identity token does not include linked accounts.")

    google = next(
        (
            account for account in linked_accounts
            if isinstance(account, dict) and account.get("type") == "google_oauth"
        ),
        None,
    )
    if not google:
        raise PrivyTokenError("Sign in with Google to continue.")
    email = google.get("email")
    if not isinstance(email, str) or "@" not in email:
        raise PrivyTokenError("Your Google account did not provide a usable email address.")
    name = google.get("name")
    return email.strip().lower(), name.strip() if isinstance(name, str) and name.strip() else email.split("@", 1)[0]
