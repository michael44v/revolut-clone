# Android SMS gateway setup (server → phone → SMS)

Your PHP backend sends OTP codes through one old Android phone with a SIM card.
No paid SMS service is used. The backend calls the phone over HTTPS.

```
App ──POST /auth/otp/send──▶ PHP backend ──HTTPS──▶ Android gateway app ──SmsManager──▶ SIM ──▶ user's phone
```

## 1. Run the database migration

On the server, run this once:

```bash
mysql --default-character-set=utf8mb4 -u <db_user> -p <db_name> \
  < backend/database/migrations/2026_12_27_sms_otp.sql
```

This creates `sms_otp_challenges`, `sms_otp_tickets`, and `users.phone_verified_at`.

## 2. Put the secrets in the server env file only

In `backend/.env` **on the server** (never in git, never in app code):

```ini
SMS_GATEWAY_URL=https://gateway.example.com/send-sms
SMS_GATEWAY_TOKEN=<long random secret, e.g. 48 chars>
SMS_OTP_HASH_KEY=<different long random secret, at least 32 chars>
SMS_OTP_REQUIRED=1
SMS_GATEWAY_TIMEOUT=15
```

Generate secrets with `openssl rand -hex 32`. Restart PHP-FPM / clear OPcache after editing `.env`.

With `SMS_GATEWAY_URL` empty, OTP is off and the old password-only flow runs.
That is your rollback switch; `SMS_OTP_REQUIRED=0` has the same effect.

## 3. Make the phone reachable over HTTPS

The server must reach the phone. Pick one:

- **Public HTTPS tunnel (simplest):** run a tunnel on the phone network
  (for example Cloudflare Tunnel or Tailscale Funnel) that exposes the
  gateway app's `/send-sms` path as `https://gateway.example.com/send-sms`.
- **VPN:** put the phone and the server on the same Tailscale/WireGuard
  network and use the phone's private HTTPS address. The URL must be
  reachable from the PHP host, not from your laptop.

Use HTTPS always. The `Authorization: Bearer <token>` header must never
travel over plain HTTP.

## 4. Gateway app contract

Your Android gateway app must implement exactly this:

**Request**

```
POST /send-sms
Authorization: Bearer <SMS_GATEWAY_TOKEN>
Content-Type: application/json

{"to": "+15551234567", "message": "Your Revolut verification code is 123456...", "id": "otp-42"}
```

- `to` is already in E.164 form (`+` plus digits). Do not rewrite it.
- `id` is the backend challenge id, for tracing/duplicates.

**Response — success only when Android took the message**

```
HTTP 202
{"accepted": true, "id": "otp-42"}
```

Send `{"accepted": false, ...}` with a 4xx/5xx status for every failure
(no SIM, no signal, permission denied, queue full). The backend treats
anything else as "not sent" and deletes the pending code, so the user
can never verify a code that was not delivered.

Required phone setup:

- Default SMS app or `SEND_SMS` permission granted to the gateway app.
- SIM with credit and signal; disable battery optimisation for the app.
- Keep the phone powered and on the network at all times. One phone =
  one sending number; expect carrier limits on bulk OTP traffic.

## 5. Test end to end

1. Set the env vars and confirm the gateway answers:
   `curl -X POST https://gateway.example.com/send-sms -H "Authorization: Bearer <token>" -H 'Content-Type: application/json' -d '{"to":"+<your number>","message":"gateway test","id":"test-1"}'`
   Expect `{"accepted": true}` and a real SMS.
2. Open the app → register with your phone number → the code must arrive → enter it → account is created.
3. Log out → log in with phone + password → the app asks for the SMS code → enter it → you are in.
4. Wrong code, expired code (wait 6 minutes), and resend before 60 seconds must all show clear errors.

Server-side evidence lives in `backend/logs/sms_otp.log` (no codes, no tokens).
