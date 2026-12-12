# Google sign-in in the phone browser

Google blocks its sign-in page inside app web views (`Error 403:
disallowed_useragent`). The app therefore signs in with Google in the real
phone browser (Chrome Custom Tab on Android, Safari sheet on iOS).

## Flow

1. The user taps **Continue with Google** in the app.
2. The app opens
   `https://volut.online/revolut_api/backend/api/v1/auth/google_browser.php?return=revolut://auth-callback`
   in the browser.
3. The page shows the official Google button (`ux_mode: redirect`). The user
   signs in with their Google account.
4. Google posts the signed ID token to
   `https://volut.online/revolut_api/backend/api/v1/auth/google_browser_callback.php`.
   The server verifies the token exactly like the native flow, stores the
   profile in a one-time ticket (hashed, 5 minutes, single use) and returns the
   browser to `revolut://auth-callback?ticket=...`.
5. The app reads the ticket and posts it to
   `POST /api/v1/auth/google/browser-complete`. The server consumes the ticket,
   creates or resumes the user, and returns the normal session.

No client secret is used. No native Google SDK is needed.

## The one setup step

In Google Cloud Console, open the **Web** OAuth client
(`48258980980-u4umrv8ja53hq6046bfhond33oged7jn.apps.googleusercontent.com`) and
add this under **Authorized redirect URIs**:

```
https://volut.online/revolut_api/backend/api/v1/auth/google_browser_callback.php
```

Save. Changes take about 5 minutes to apply. Without this line, Google refuses
to post the result and the browser shows a `redirect_uri_mismatch` page.

The callback must be served over `https` and must be on the same domain the
page reports. Do not add a trailing slash.

## Files

- `backend/api/v1/auth/google_browser.php` — browser start page (Google button).
- `backend/api/v1/auth/google_browser_callback.php` — verifies the ID token,
  makes the ticket, returns to the app.
- `backend/api/v1/auth/google_browser_complete.php` — `POST
  /auth/google/browser-complete`, ticket to session.
- `backend/includes/google_browser_tickets.php` — ticket store. It creates the
  `google_login_tickets` table on first use, so no migration run is required.
- `backend/database/migrations/2026_12_11_google_login_tickets.sql` — the same
  table, for an explicit schema.
- `src/services/googleAuth.js` — opens the browser, reads `ticket`.
- `src/services/authService.js` — `completeGoogleBrowserLogin(ticket)`.

## Notes

- The web build is unchanged: it still uses Google Identity Services with the
  same Web client ID.
- Old installs show the old error until the new APK is installed, because the
  flow lives in the app.
- If the browser does not return by itself, the callback page shows a
  **Return to Revolut** button. Tapping it opens the app.
