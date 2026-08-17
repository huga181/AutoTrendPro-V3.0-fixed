# AutoTrade Pro v3.0 — OAuth Deployment

1. Register a NEW OAuth 2.0 app in Deriv's developer dashboard.
2. Register the exact callback:
   `https://huga181.github.io/AutoTrendPro-v3.0/callback/`
3. Deploy `worker.js` to Cloudflare Workers.
4. Create/bind a KV namespace as `OAUTH_SESSIONS`.
5. Set encrypted Worker secrets:
   `DERIV_CLIENT_ID`
   `DERIV_CLIENT_SECRET`
6. Set `FRONTEND_ORIGIN=https://huga181.github.io`.
7. Copy the Worker URL into `oauth.js`.
8. Copy the OAuth client ID into `oauth.js`.
9. Upload the complete frontend files to the GitHub Pages repository root, including the `callback/` folder.
10. Open the app over HTTPS.
11. Test Demo first.
12. Verify the dashboard receives live ticks and account information.
13. Keep execution locked while testing.

Do not put the Deriv client secret or a permanent PAT in the frontend.
