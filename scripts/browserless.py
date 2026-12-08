"""Browserless managed-browser helpers for the Playwright scripts.

Docs: https://docs.browserless.io/baas/quick-start

When BROWSERLESS_TOKEN is set the scripts connect to a Browserless managed
browser over CDP; otherwise they launch a local Chromium as before.
"""

import os
from urllib.parse import quote

DEFAULT_ENDPOINT = "wss://production-sfo.browserless.io"


class BrowserlessConfigError(RuntimeError):
    pass


def is_configured():
    """True when a Browserless token is available in the environment."""
    return bool(os.environ.get("BROWSERLESS_TOKEN", "").strip())


def endpoint():
    """Browserless CDP websocket URL, including the token from the env."""
    token = os.environ.get("BROWSERLESS_TOKEN", "").strip()
    if not token:
        raise BrowserlessConfigError(
            "BROWSERLESS_TOKEN is not set. Copy .env.example to .env, add the "
            "token from https://browserless.io/account/ and export it, or run "
            "`BROWSERLESS_TOKEN=... python3 scripts/verify_e2e.py`."
        )
    host = os.environ.get("BROWSERLESS_ENDPOINT", "").strip() or DEFAULT_ENDPOINT
    separator = "&" if "?" in host else "?"
    return f"{host}{separator}token={quote(token)}"


def redact(text):
    """Strip the token from a message so it never reaches logs."""
    token = os.environ.get("BROWSERLESS_TOKEN", "").strip()
    message = str(text)
    for secret in filter(None, (token, quote(token))):
        message = message.replace(secret, "***")
    return message


def open_page(playwright, viewport=None, user_agent=None):
    """Return (browser, page) on Browserless when configured, else locally."""
    if not is_configured():
        browser = playwright.chromium.launch(headless=True)
        context = browser.new_context(viewport=viewport, user_agent=user_agent)
        return browser, context.new_page()

    try:
        browser = playwright.chromium.connect_over_cdp(endpoint())
    except Exception as exc:  # noqa: BLE001 - re-raised with the token redacted
        raise RuntimeError(f"Could not connect to Browserless: {redact(exc)}") from None

    # Browserless recommends reusing the default context; viewport emulation is
    # applied per page instead of at context creation.
    if browser.contexts:
        context = browser.contexts[0]
    else:
        context = browser.new_context(user_agent=user_agent)
    page = context.new_page()
    if viewport:
        page.set_viewport_size(viewport)
    return browser, page
