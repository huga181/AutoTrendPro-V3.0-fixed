/*
AutoTrade Pro v3.0 OAuth Worker
Cloudflare Worker + KV

Required environment variables:
  DERIV_CLIENT_ID     = OAuth client ID from developers.deriv.com
  DERIV_CLIENT_SECRET = OAuth client secret
  FRONTEND_ORIGIN     = https://huga181.github.io
  OAUTH_SESSIONS      = KV namespace binding

Deploy this Worker, then put its workers.dev URL into oauth.js as OAUTH_BACKEND_URL.
*/
const jsonHeaders={
  'Content-Type':'application/json',
  'Access-Control-Allow-Methods':'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers':'Content-Type,Authorization'
};
function cors(env){return {'Access-Control-Allow-Origin':env.FRONTEND_ORIGIN||'*',...jsonHeaders}}
function response(body,status=200,env={},extra={}){return new Response(JSON.stringify(body),{status,headers:{...cors(env),...extra}})}
function sessionId(){return crypto.randomUUID().replaceAll('-','')+crypto.randomUUID().replaceAll('-','')}
function auth(req){const h=req.headers.get('Authorization')||'';return h.startsWith('Bearer ')?h.slice(7):null}
async function readSession(req,env){
  const sid=auth(req); if(!sid)return null;
  const raw=await env.OAUTH_SESSIONS.get('s:'+sid); if(!raw)return null;
  return {sid,...JSON.parse(raw)};
}
async function derivFetch(path,method,token,env,body){
  const headers={'Authorization':`Bearer ${token}`,'Deriv-App-ID':env.DERIV_CLIENT_ID};
  if(body!==undefined)headers['Content-Type']='application/json';
  const r=await fetch('https://api.derivws.com'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const text=await r.text();let data;try{data=JSON.parse(text)}catch{data={raw:text}}
  if(!r.ok)throw new Error(data?.errors?.[0]?.message||data?.message||`Deriv API HTTP ${r.status}`);
  return data;
}
function chooseAccount(accounts,mode){
  const arr=Array.isArray(accounts)?accounts:(accounts?.data||[]);
  const demo=arr.filter(a=>String(a.account_type||a.type||'').toLowerCase()==='demo'||a.is_virtual===true||a.is_demo===true||String(a.loginid||'').startsWith('VRT'));
  const real=arr.filter(a=>!(String(a.account_type||a.type||'').toLowerCase()==='demo'||a.is_virtual===true||a.is_demo===true||String(a.loginid||'').startsWith('VRT')));
  const list=mode==='real'?real:demo;
  return list[0]||arr[0]||null;
}
async function refreshIfNeeded(sess,env){
  if(sess.expires_at && Date.now()<sess.expires_at-60000)return sess;
  if(!sess.refresh_token) return sess;
  const form=new URLSearchParams({
    grant_type:'refresh_token',
    refresh_token:sess.refresh_token,
    client_id:env.DERIV_CLIENT_ID,
    client_secret:env.DERIV_CLIENT_SECRET
  });
  const r=await fetch('https://auth.deriv.com/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
  const data=await r.json();
  if(!r.ok)throw new Error(data?.error_description||data?.error||`Refresh failed (HTTP ${r.status})`);
  sess.access_token=data.access_token;
  sess.refresh_token=data.refresh_token||sess.refresh_token;
  sess.expires_at=Date.now()+(Number(data.expires_in||3600)*1000);
  await env.OAUTH_SESSIONS.put('s:'+sess.sid,JSON.stringify(sess),{expirationTtl:Math.max(300,Math.floor((sess.expires_at-Date.now())/1000))});
  return sess;
}
export default {
  async fetch(req,env){
    if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors(env)});
    const url=new URL(req.url);
    try{
      if(url.pathname==='/health')return response({ok:true,service:'AutoTrade Pro OAuth',time:new Date().toISOString()},200,env);
      if(url.pathname==='/oauth/token'&&req.method==='POST'){
        const b=await req.json();
        if(b.client_id!==env.DERIV_CLIENT_ID)return response({error:{code:'invalid_client',message:'Client ID does not match the Worker configuration.'}},401,env);
        if(!b.code||!b.code_verifier||!b.redirect_uri)return response({error:{code:'invalid_request',message:'code, code_verifier and redirect_uri are required.'}},400,env);
        const form=new URLSearchParams({
          grant_type:'authorization_code',client_id:env.DERIV_CLIENT_ID,client_secret:env.DERIV_CLIENT_SECRET,
          code:b.code,code_verifier:b.code_verifier,redirect_uri:b.redirect_uri
        });
        const r=await fetch('https://auth.deriv.com/oauth2/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:form});
        const data=await r.json();
        if(!r.ok)return response({error:{code:data?.error||'token_exchange_failed',message:data?.error_description||'Deriv rejected the authorization code.',details:data}},r.status,env);
        const sid=sessionId(),ttl=Math.max(300,Number(data.expires_in||3600));
        const sess={access_token:data.access_token,refresh_token:data.refresh_token||null,expires_at:Date.now()+ttl*1000};
        await env.OAUTH_SESSIONS.put('s:'+sid,JSON.stringify({sid,...sess}),{expirationTtl:ttl});
        return response({session_id:sid,expires_in:ttl},200,env);
      }
      const sess0=await readSession(req,env);
      if(!sess0)return response({error:{code:'unauthorized',message:'OAuth session missing or expired. Connect with Deriv again.'}},401,env);
      const sess=await refreshIfNeeded(sess0,env);
      if(url.pathname==='/oauth/session'&&req.method==='GET'){
        const data=await derivFetch('/trading/v1/options/accounts','GET',sess.access_token,env);
        const accounts=data?.data||data?.accounts||[];
        const mode=req.headers.get('X-Deriv-Mode')||'demo';
        return response({ok:true,accounts,account:chooseAccount(accounts,mode),expires_at:sess.expires_at},200,env);
      }
      if(url.pathname==='/oauth/ws-url'&&req.method==='POST'){
        const b=await req.json().catch(()=>({})),mode=b.mode||'demo';
        const data=await derivFetch('/trading/v1/options/accounts','GET',sess.access_token,env);
        const accounts=data?.data||data?.accounts||[];
        const account=chooseAccount(accounts,mode);
        if(!account)return response({error:{code:'account_not_found',message:`No ${mode} Options account was returned by Deriv.`}},404,env);
        const accountId=account.account_id||account.id||account.loginid;
        if(!accountId)return response({error:{code:'account_id_missing',message:'Deriv returned an account without an account ID.'}},502,env);
        const otp=await derivFetch(`/trading/v1/options/accounts/${encodeURIComponent(accountId)}/otp`,'POST',sess.access_token,env);
        return response({ok:true,url:otp?.data?.url,account},200,env);
      }
      if(url.pathname==='/oauth/logout'&&req.method==='POST'){
        await env.OAUTH_SESSIONS.delete('s:'+sess.sid);return response({ok:true},200,env);
      }
      return response({error:{code:'not_found',message:'Route not found.'}},404,env);
    }catch(e){
      return response({error:{code:'backend_error',message:e.message||String(e)}},500,env);
    }
  }
};
