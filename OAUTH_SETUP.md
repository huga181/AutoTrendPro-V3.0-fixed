# AutoTrade Pro v3.0 — Correct Deriv OAuth Architecture

This project was rebuilt from the uploaded v3.0 files. The old authentication was **not OAuth**: it asked for a PAT and then sent `authorize` over the legacy WebSocket. It had no PKCE, state, callback handler, server-side code exchange, or current OTP WebSocket flow.

## New flow

AutoTrade Pro → Deriv OAuth → exact callback `/AutoTrendPro-v3.0/callback/` → Worker verifies/exchanges code → Worker stores OAuth tokens in KV → browser receives a short-lived session ID → Worker obtains a fresh Deriv OTP WebSocket URL → AutoTrade Pro connects to the authenticated demo/real WebSocket.

The browser never receives the Deriv client secret.

## 1. Register the OAuth app

In the Deriv developer dashboard, create a **new OAuth 2.0 application**. Do not use the old legacy App ID.

Register this exact HTTPS redirect URI:

`https://huga181.github.io/AutoTrendPro-v3.0/callback/`

The URI must match exactly, including the path and trailing slash.

Request the `trade` scope because the current Options account and OTP endpoints require it.

## 2. Configure oauth.js

Open `oauth.js` and replace:

- `YOUR_DERIV_OAUTH_CLIENT_ID`
- `https://YOUR-OAUTH-WORKER.workers.dev`

Do not put the Deriv client secret in oauth.js.

## 3. Deploy worker.js

A backend is required for the secure token exchange. Cloudflare Workers is one practical option.

Create a KV namespace and bind it as `OAUTH_SESSIONS`.

Set encrypted Worker secrets:

`DERIV_CLIENT_ID`
`DERIV_CLIENT_SECRET`

Set `FRONTEND_ORIGIN` to:

`https://huga181.github.io`

Deploy the Worker and put its workers.dev URL in oauth.js.

## 4. Test

Open the GitHub Pages app.

1. Create/unlock the local PIN.
2. Choose Demo.
3. Tap **Connect with Deriv**.
4. Sign in on Deriv.
5. Approve the requested permission.
6. Deriv redirects to `/callback/`.
7. The Worker exchanges the authorization code.
8. The app returns to the dashboard.
9. The Worker requests a fresh authenticated WebSocket OTP.
10. Live account data and ticks connect.

## Error diagnostics

The app now surfaces actual errors such as:

- `invalid_client`
- `invalid_grant`
- redirect URI mismatch
- state mismatch
- expired OAuth session
- missing account
- OTP failure
- WebSocket failure

It no longer reduces every failure to “check App ID/token”.

## Important

The app remains execution-locked by default. OAuth connection does not itself place a trade.

Deriv's current documentation says OAuth apps use Authorization Code + PKCE, require an exact HTTPS redirect URI, and the authorization code should be exchanged server-side. Authenticated Options WebSockets are established by requesting a short-lived OTP URL from the REST API and then opening the returned WebSocket URL.
