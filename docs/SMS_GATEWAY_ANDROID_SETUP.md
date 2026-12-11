# Verification codes via Wasender (WhatsApp)

Your PHP backend sends the 6-digit codes through Wasender. Wasender sends
**WhatsApp messages**, not carrier SMS texts. The same flow works on login
and registration. Nothing changes in the app screens except the words.

```
App ──POST /auth/otp/send──▶ PHP backend ──HTTPS──▶ Wasender ──WhatsApp──▶ user's phone
```

## 1. Run the database migration (once)

On the server, run this once:

```bash
mysql --default-character-set=utf8mb4 -u <db_user> -p <db_name> \
  < backend/database/migrations/2026_12_27_sms_otp.sql
```

This creates `sms_otp_challenges`, `sms_otp_tickets`, and `users.phone_verified_at`.

Live check on 2026-12-11: the tables do not exist yet on the server. The
error was: `Table 'volutonl_rev.sms_otp_challenges' doesn't exist`. Codes
cannot be sent until this SQL file has run.

## 2. Put the secrets in the server env file only

In `backend/.env` **on the server** (never in git, never in app code):

```ini
WASENDER_TOKEN=wsk_sg_...
SMS_OTP_HASH_KEY=<long random secret, at least 32 chars>
SMS_OTP_REQUIRED=1
WASENDER_TIMEOUT=15
```

Notes:

- The token is your Wasender **channel token** (`wsk_...`), the same one
  from your curl example. It sends as your connected WhatsApp number.
- Legacy names also work: `WASENDER_API_KEY` or `SMS_GATEWAY_TOKEN` are
  accepted if `WASENDER_TOKEN` is empty. `SMS_GATEWAY_URL` is ignored.
- Generate the hash key with `openssl rand -hex 32`.
- Restart PHP-FPM / clear OPcache after editing `.env`.
- With no token set, OTP is off and the old password-only flow runs.
  That is your rollback switch; `SMS_OTP_REQUIRED=0` has the same effect.

## 3. How the backend sends (your curl, now in PHP)

```bash
curl -X POST https://api.wasender.dev/messages/text \
  -H "Authorization: Bearer <WASENDER_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"to": "2348055697540", "body": "Your Revolut verification code is 123456. It expires in 5 minutes. Do not share it with anyone."}'
```

- `to` is digits only, no plus sign, no spaces. The backend converts
  `+234 805 569 7540` to `2348055697540` for you.
- Success is `HTTP 200 {"sent": true, "message": {...}}`. The backend
  accepts a code as sent only on that reply. Any other reply marks the
  code `failed`, so an undelivered code can never be used.

## 4. Test end to end

1. Run the migration (step 1) and set the env vars (step 2).
2. Open the app → register with a real phone number → the code must
   arrive on **WhatsApp** → enter it → account is created.
3. Log out → log in with phone + password → the app asks for the code →
   enter it → you are in.
4. Wrong code, expired code (wait 6 minutes), and resend before 60
   seconds must all show clear errors.

Server-side evidence lives in `backend/logs/sms_otp.log` (no codes, no tokens).

## 5. Important limits of WhatsApp codes

- The user phone must have **WhatsApp** on that number. A number without
  WhatsApp will not receive the code.
- Wasender drives WhatsApp through an unofficial client. Use a number you
  can afford to lose. Meta can block numbers that look like spam.
- One Wasender number sends all codes. The sender shows as that number.
