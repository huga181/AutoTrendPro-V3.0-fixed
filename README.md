# AutoTrade Pro v3.0 — OAuth Fixed Build

This is a fresh rebuild of the uploaded `AutoTradePro_Deriv_Login_v3.0_COMPLETE.zip` authentication layer.

### What was wrong in the uploaded build

The original app used a PAT input and sent:

`{ authorize: deriv.token }`

to the old WebSocket URL:

`wss://ws.derivws.com/websockets/v3?app_id=...`

That is not the current Deriv OAuth 2.0 browser login architecture.

### What this build changes

- Deriv OAuth 2.0 Authorization Code flow
- PKCE S256
- fresh random `state`
- exact HTTPS callback at `/callback/`
- server-side authorization-code exchange in `worker.js`
- Deriv client secret stays on the backend
- OAuth session stored server-side in KV
- short-lived session ID in the browser
- current REST account lookup
- current authenticated WebSocket OTP flow
- demo/real account selection
- detailed error reporting
- public market-data mode remains available
- execution remains locked by default

### Files

- `index.html` — dashboard/login UI
- `app.js` — dashboard, public ticks, authenticated WebSocket handling and strategy UI
- `oauth.js` — browser OAuth/PKCE client
- `callback/index.html` — exact OAuth callback page
- `worker.js` — secure OAuth token exchange/session/OTP backend
- `wrangler.toml` — Cloudflare Worker configuration template
- `OAUTH_SETUP.md` — step-by-step deployment and Deriv registration
- `manifest.json`, icons, `sw.js` — PWA files

### Required configuration

You must create a new OAuth 2.0 app in Deriv's current developer dashboard and register:

`https://huga181.github.io/AutoTrendPro-v3.0/callback/`

Then configure the client ID and Worker URL in `oauth.js`.

The Deriv client secret must be stored as a Worker secret, never in GitHub Pages files.
