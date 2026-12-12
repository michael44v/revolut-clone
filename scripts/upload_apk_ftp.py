#!/usr/bin/env python3
"""Upload the APK to public_html/re/ on the host (volut.online/re/).

Why not the FTP-Deploy action? The FTP account home is the backend
folder (.../public_html/revolut_api/backend/). The public /re/
folder is two levels up from there: ../../re/. That action strips
"../" from server-dir, so its uploads landed inside the backend
tree (backend/re/, backend/public_html/re/). ftplib sends a real
CWD command, and this script checks the real server path returned
by PWD before it uploads anything.

Env (from GitHub secrets): FTP_SERVER, FTP_USERNAME, FTP_PASSWORD.
Usage: python3 scripts/upload_apk_ftp.py [path-to-apk]
"""

import ftplib
import os
import sys


def main() -> int:
    path = sys.argv[1] if len(sys.argv) > 1 else "apk-out/revolut-clone.apk"
    server = os.environ["FTP_SERVER"]
    user = os.environ["FTP_USERNAME"]
    password = os.environ["FTP_PASSWORD"]

    ftp = ftplib.FTP(server, timeout=120)
    ftp.login(user, password)
    home = ftp.pwd()
    print("FTP home:", home, flush=True)

    candidates = ["../../re/", "../../../re/", "../../../../re/", "/public_html/re/"]
    found = []
    for cand in candidates:
        try:
            ftp.cwd(cand)
            pwd = ftp.pwd()
            print("CWD", cand, "->", pwd, flush=True)
            found.append((cand, pwd))
            ftp.cwd(home)
        except Exception as exc:  # noqa: BLE001 - probe step, report and continue
            print("CWD", cand, "failed:", exc, flush=True)

    # Best match: a real path ending in public_html/re.
    good = [c for c, p in found if p.rstrip("/").endswith("public_html/re")]
    if not good:
        # Fallback: a path ending in /re that is not inside the backend tree.
        good = [
            c
            for c, p in found
            if p.rstrip("/").endswith("/re") and "backend" not in p
        ]
    if not good:
        print("No candidate reaches public_html/re. Not uploading.", file=sys.stderr)
        ftp.quit()
        return 1

    chosen = good[0]
    ftp.cwd(chosen)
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
