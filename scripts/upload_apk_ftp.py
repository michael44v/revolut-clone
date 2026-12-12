#!/usr/bin/env python3
"""Upload the APK to public_html/re/ on the host (volut.online/re/).

Why not the FTP-Deploy action? The FTP account home is the backend
folder (.../public_html/revolut_api/backend/). The public /re/
folder is two levels up from there: ../../re/. That action strips
"../" from server-dir, so its uploads landed inside the backend
tree (backend/re/, backend/public_html/re/). ftplib sends real
CWD commands, but some FTP servers still normalise "../" away, so
this script tries several path forms, prints the real server path
(PWD) for each, and uploads to the first one that lands outside
the backend tree.

Env (from GitHub secrets): FTP_SERVER, FTP_USERNAME, FTP_PASSWORD.
Usage: python3 scripts/upload_apk_ftp.py [path-to-apk]
"""

import ftplib
import os
import sys

# Path forms to try, in order. "/" alone reveals the account home.
CANDIDATES = [
    "../../re/",
    "../../../../re/",
    "../..//re/",
    "..%2f..%2fre/",
    "/public_html/re/",
]


def try_cwd(ftp, home, path):
    """CWD to path, print where we really are, return to home."""
    try:
        ftp.cwd(path)
        pwd = ftp.pwd()
    except Exception as exc:  # noqa: BLE001 - probe step
        print("CWD", repr(path), "FAILED:", exc, flush=True)
        try:
            ftp.cwd(home)
        except Exception:  # noqa: BLE001
            pass
        return None
    print("CWD", repr(path), "-> PWD", pwd, flush=True)
    try:
        ftp.cwd(home)
    except Exception:  # noqa: BLE001
        pass
    return pwd


def main() -> int:
    path = sys.argv[1] if len(sys.argv) > 1 else "apk-out/revolut-clone.apk"
    server = os.environ["FTP_SERVER"]
    user = os.environ["FTP_USERNAME"]
    password = os.environ["FTP_PASSWORD"]

    ftp = ftplib.FTP(server, timeout=120)
    ftp.login(user, password)
    home = ftp.pwd()
    print("FTP home (PWD after login):", home, flush=True)

    # One level up, for the record.
    parent = try_cwd(ftp, home, "../")
    if parent:
        print("One level up is:", parent, flush=True)

    chosen = None
    for cand in CANDIDATES:
        pwd = try_cwd(ftp, home, cand)
        if pwd is None:
            continue
        outside = "backend" not in pwd and "revolut_api" not in pwd
        ends_re = pwd.rstrip("/").endswith("/re")
        if outside and ends_re:
            chosen = (cand, pwd)
            break
        print("  -> not the public /re folder, skipping", flush=True)

    if chosen is None:
        print("No candidate reaches the public /re folder. Not uploading.", file=sys.stderr)
        ftp.quit()
        return 1

    cand, pwd = chosen
    print("Chosen candidate:", repr(cand), "->", pwd, flush=True)
    ftp.cwd(cand)
    print("Uploading", path, "to", ftp.pwd(), "as revolut-clone.apk", flush=True)
    with open(path, "rb") as handle:
        ftp.storbinary("STOR revolut-clone.apk", handle, blocksize=65536)
    try:
        print("Remote size:", ftp.size("revolut-clone.apk"), flush=True)
    except Exception:  # noqa: BLE001 - SIZE is optional on some servers
        pass
    ftp.quit()
    return 0


if __name__ == "__main__":
    sys.exit(main())
