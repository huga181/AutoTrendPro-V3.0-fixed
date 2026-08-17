/* AutoTrade Pro v3.0 — Deriv OAuth 2.0 + PKCE
   Configure these two values before deployment.
*/
const DERIV_OAUTH_CLIENT_ID = 'YOUR_DERIV_OAUTH_CLIENT_ID';
const OAUTH_BACKEND_URL = 'https://YOUR-OAUTH-WORKER.workers.dev';
const OAUTH_REDIRECT_URI = 'https://huga181.github.io/AutoTrendPro-v3.0/callback/';

function oauthReady(){
  return !DERIV_OAUTH_CLIENT_ID.startsWith('YOUR_') &&
         !OAUTH_BACKEND_URL.includes('YOUR-OAUTH-WORKER');
}
function oauthBackend(path){return OAUTH_BACKEND_URL.replace(/\/$/,'')+path}
function oauthB64(bytes){
  let s=''; for(const b of bytes)s+=String.fromCharCode(b);
  return btoa(s).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
}
function randomVerifier(){
  const chars='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~';
  const a=new Uint8Array(64);crypto.getRandomValues(a);return [...a].map(x=>chars[x%chars.length]).join('');
}
async function sha256Base64Url(text){
  const d=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text));
  return oauthB64(new Uint8Array(d));
}
async function connectDerivOAuth(){
  if(!oauthReady()){
    msg('derivMsg','OAuth is not configured yet. Set DERIV_OAUTH_CLIENT_ID and OAUTH_BACKEND_URL in oauth.js, then register the exact callback URL shown below.','danger-text');
    return;
  }
  const mode=$('accountMode').value;
  if(mode==='real'&&!$('realAck').checked){
    msg('derivMsg','Tick the Real-mode acknowledgement first.','danger-text');return;
  }
  const verifier=randomVerifier(), challenge=await sha256Base64Url(verifier);
  const state=oauthB64(crypto.getRandomValues(new Uint8Array(24)));
  sessionStorage.setItem('atp_pkce_verifier',verifier);
  sessionStorage.setItem('atp_oauth_state',state);
  sessionStorage.setItem('atp_requested_mode',mode);
  const u=new URL('https://auth.deriv.com/oauth2/auth');
  u.searchParams.set('response_type','code');
  u.searchParams.set('client_id',DERIV_OAUTH_CLIENT_ID);
  u.searchParams.set('redirect_uri',OAUTH_REDIRECT_URI);
  u.searchParams.set('scope','trade');
  u.searchParams.set('state',state);
  u.searchParams.set('code_challenge',challenge);
  u.searchParams.set('code_challenge_method','S256');
  window.location.href=u.toString();
}
async function oauthFetch(path,options={}){
  const session=sessionStorage.getItem('atp_oauth_session');
  if(!session)throw new Error('No OAuth session. Connect with Deriv again.');
  const headers=new Headers(options.headers||{});
  headers.set('Authorization','Bearer '+session);
  headers.set('Content-Type','application/json');
  const r=await fetch(oauthBackend(path),{...options,headers});
  let body=null;try{body=await r.json()}catch{}
  if(!r.ok)throw new Error(body?.error?.message||body?.message||`Backend HTTP ${r.status}`);
  return body;
}
async function handleOAuthCallback(){
  const q=new URLSearchParams(location.search);
  const error=q.get('error'),desc=q.get('error_description');
  const out=$('callbackMsg');
  if(error){
    if(out)out.innerHTML=`<b>Deriv OAuth error:</b> ${esc(error)}${desc?`<br>${esc(desc)}`:''}`;
    return;
  }
  const code=q.get('code'),returnedState=q.get('state'),savedState=sessionStorage.getItem('atp_oauth_state'),verifier=sessionStorage.getItem('atp_pkce_verifier');
  if(!code||!returnedState)throw new Error('Deriv callback did not contain an authorization code and state.');
  if(!savedState||returnedState!==savedState)throw new Error('State mismatch. OAuth was stopped for safety.');
  if(!verifier)throw new Error('PKCE verifier is missing. Start the Deriv connection again.');
  if(!oauthReady())throw new Error('OAuth client is not configured in oauth.js.');
  if(out)out.textContent='Exchanging authorization code securely…';
  const r=await fetch(oauthBackend('/oauth/token'),{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({client_id:DERIV_OAUTH_CLIENT_ID,code,code_verifier:verifier,redirect_uri:OAUTH_REDIRECT_URI})
  });
  let body=null;try{body=await r.json()}catch{}
  if(!r.ok)throw new Error(body?.error?.message||body?.message||`Token exchange failed (HTTP ${r.status})`);
  sessionStorage.setItem('atp_oauth_session',body.session_id);
  sessionStorage.removeItem('atp_pkce_verifier');sessionStorage.removeItem('atp_oauth_state');
  if(out)out.textContent='Connected. Returning to AutoTrade Pro…';
  setTimeout(()=>location.href='../?oauth=success',250);
}
async function resumeOAuthSession(){
  const session=sessionStorage.getItem('atp_oauth_session');
  if(!session){connectPublic();return;}
  try{
    const me=await oauthFetch('/oauth/session');
    deriv.mode=sessionStorage.getItem('atp_requested_mode')||'demo';
    deriv.appId=DERIV_OAUTH_CLIENT_ID; deriv.token='oauth-session'; deriv.account=me.account||null;
    publicOnly=false;
    hideLogin(); updateConnectionUI('AUTHENTICATED');
    if(me.account)updateAccountUI(me.account);
    await connectAuthenticatedWs();
    msg('derivMsg','OAuth session active. Authenticated WebSocket obtained through Deriv OTP.');
  }catch(e){
    sessionStorage.removeItem('atp_oauth_session');
    showOAuthError(e.message||'OAuth session expired. Connect with Deriv again.');
  }
}
async function getAuthenticatedWsUrl(){
  const mode=sessionStorage.getItem('atp_requested_mode')||'demo';
  const data=await oauthFetch('/oauth/ws-url',{method:'POST',body:JSON.stringify({mode})});
  if(data.account)updateAccountUI(data.account);
  return data;
}
function showCallbackError(e){const el=$('callbackMsg');if(el){el.className='error';el.innerHTML='<b>Connection failed:</b> '+esc(e.message||String(e));}}
if(location.pathname.endsWith('/callback/')||location.pathname.endsWith('/callback/index.html')){
  addEventListener('DOMContentLoaded',()=>handleOAuthCallback().catch(showCallbackError));
}
