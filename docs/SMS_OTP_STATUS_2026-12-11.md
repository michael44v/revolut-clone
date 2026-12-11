# Codes on WhatsApp (Wasender) — to make it work, do these 3 things

The app and the server code now send codes with Wasender (WhatsApp).
Wasender sends WhatsApp messages, not SMS texts. The user's phone must
have WhatsApp on that number.

It does not work yet. The server is missing exactly these things:

1. **The database tables** — the migration was never run on the server.
   Live check error: `Table 'volutonl_rev.sms_otp_challenges' doesn't exist`.
   Fix: run `backend/database/migrations/2026_12_27_sms_otp.sql` in MySQL once.
2. **`WASENDER_TOKEN`** — not set in the server `.env`, so the check
   `sms_otp_required()` returns false and phone users fall back to password only.
   Fix: set `WASENDER_TOKEN=wsk_sg_...` (your channel token) in the server `.env`.
3. **A Wasender number that is connected** — Wasender sends from the number
   you link. The token belongs to that number. If the number is not linked,
   Wasender cannot send.

Nothing to build in the app. The sender change is in
`backend/includes/sms_otp.php` (POST to `api.wasender.dev/messages/text`).

## Quick order of work

1. Run the migration SQL on the server MySQL (phpMyAdmin works too).
2. In the server `backend/.env` set:
   - `WASENDER_TOKEN=wsk_sg_...`
   - `SMS_OTP_HASH_KEY=<long random secret, at least 32 characters>`
   - `SMS_OTP_REQUIRED=1`
3. Restart PHP / clear the cache on the server.
4. Test: register with a real phone number that has WhatsApp, follow the
   new phone flow (enter number, Continue -> code page -> details),
   check the code arrives on WhatsApp first, then enter the code.
   The code screen also has Paste code and Copy code buttons.

## Run the migration with curl (one-time file)

The file `backend/run_sms_migration.php` is now on the server. It is
locked until you set `MIGRATION_KEY` in the server `.env`. Steps:

1. In the server `backend/.env` add one line (make a long random key,
   for example with `openssl rand -hex 32`):

   ```ini
   MIGRATION_KEY=<your long random key>
   ```

2. Run this curl (change the key part to your key):

   ```bash
   curl -s -X POST https://volut.online/revolut_api/backend/run_sms_migration.php \
     -H "X-Migration-Key: <your key>"
   ```

3. Good reply: `"success": true`, checks all `true`.
   The file then deletes itself. Wrong key gives `401`. No key in
   `.env` gives `503` (that is the reply today).

4. After the good reply, remove the `MIGRATION_KEY` line from `.env`
   again. The file is gone, so the key does nothing after that.

Full guide: `docs/SMS_GATEWAY_ANDROID_SETUP.md` (now describes Wasender).

### Security note

The Wasender token was shared in chat. Treat it as public now. Make a
new token in Wasender, use the new one on the server, and do not share
it again. The token lives only in the server `.env`, never in app code.
