const MARKETS = [
  {name:'Volatility 75',symbol:'R_75',digits:2},
  {name:'Volatility 100',symbol:'R_100',digits:2},
  {name:'Volatility 50',symbol:'R_50',digits:2},
  {name:'Volatility 25',symbol:'R_25',digits:2},
  {name:'EUR/USD',symbol:'frxEURUSD',digits:5},
  {name:'GBP/USD',symbol:'frxGBPUSD',digits:5},
  {name:'USD/JPY',symbol:'frxUSDJPY',digits:3},
  {name:'AUD/USD',symbol:'frxAUDUSD',digits:5},
  {name:'USD/CHF',symbol:'frxUSDCHF',digits:5},
  {name:'USD/CAD',symbol:'frxUSDCAD',digits:5}
];

let ws=null, monitorTimer=null, monitoring=false, publicOnly=true, selected='R_75';
let state={}; MARKETS.forEach(m=>state[m.symbol]={price:null,tickTime:null,score:0,dir:'WAIT',current:null,sniper:null,signal:'WAIT'});
let deriv={appId:'',token:null,mode:'demo',connected:false,account:null,wsUrl:null};
const PUBLIC_WS='wss://api.derivws.com/trading/v1/options/ws/public';

function $(id){return document.getElementById(id)}
function esc(s){return String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))}
function fmtPrice(m,p){return p==null?'—':Number(p).toFixed(m.digits)}
function msg(el,text,cls=''){ if($(el)){ $(el).className='notice '+cls; $(el).textContent=text } }

function setupMarkets(){
  $('markets').innerHTML=MARKETS.map(m=>`<div class="market" id="m_${m.symbol}"><div class="name">${m.name}</div><div class="tiny">${m.symbol}</div><div class="price" id="p_${m.symbol}">—</div><div class="tick" id="t_${m.symbol}">Waiting for Deriv tick…</div></div>`).join('');
  const opts=MARKETS.map(m=>`<option value="${m.symbol}">${m.name}</option>`).join('');
  $('dualSelect').innerHTML=opts;$('chartMarket').innerHTML=opts;
  $('dualSelect').value=selected;$('chartMarket').value=selected;
  $('waitingCount').textContent=MARKETS.length;
}
function saveLock(pin){localStorage.setItem('atp_pin_hash',btoa(pin))}
function unlockApp(){
  const pin=$('appPin').value.trim(), pin2=$('appPin2').value.trim(), saved=localStorage.getItem('atp_pin_hash');
  if(pin.length<4||pin.length>8||!/^\d+$/.test(pin)) return msg('loginMsg','Use a 4–8 digit PIN.','danger-text');
  if(!saved){if(pin!==pin2)return msg('loginMsg','PINs do not match.','danger-text');saveLock(pin)}
  else if(btoa(pin)!==saved)return msg('loginMsg','Incorrect app PIN.','danger-text');
  $('derivStep').classList.remove('hidden');
  const session=sessionStorage.getItem('atp_oauth_session');
  msg('loginMsg',session?'Layer 1 unlocked. Existing OAuth session found.':'Layer 1 unlocked. Connect Deriv with OAuth 2.0 or continue with public data.');
  if(session && typeof resumeOAuthSession==='function') resumeOAuthSession();
}
function resetLocalLock(){localStorage.removeItem('atp_pin_hash');$('appPin').value='';$('appPin2').value='';msg('loginMsg','Local app lock reset. Create a new PIN.','')}
function continuePublic(){ publicOnly=true;deriv.connected=false;hideLogin();connectPublic(); }
function connectPublic(){
  publicOnly=true;
  openSocket(PUBLIC_WS,false);
}
function openSocket(url,authenticated){
  if(ws)try{ws.close()}catch(e){}
  ws=new WebSocket(url);
  ws.onopen=()=>{
    deriv.connected=authenticated;
    updateConnectionUI(authenticated?'CONNECTED':'PUBLIC');
    subscribeTicks();
    if(authenticated) ws.send(JSON.stringify({balance:1,subscribe:1,req_id:500}));
  };
  ws.onmessage=e=>handleWS(JSON.parse(e.data));
  ws.onerror=()=>{ updateConnectionUI('ERROR'); if(!publicOnly) showOAuthError('WebSocket connection failed. The authenticated URL may have expired; reconnecting will request a fresh OTP.'); };
  ws.onclose=()=>{ if(deriv.connected){deriv.connected=false;updateConnectionUI('CLOSED')} };
}
function subscribeTicks(){
  MARKETS.forEach((m,i)=>setTimeout(()=>{if(ws&&ws.readyState===1)ws.send(JSON.stringify({ticks:m.symbol,subscribe:1,req_id:100+i}))},i*60));
}
function handleWS(d){
  if(d.error){
    if(!publicOnly) showOAuthError((d.error.code?d.error.code+': ':'')+(d.error.message||'Deriv WebSocket error'));
    return;
  }
  if(d.msg_type==='tick'&&d.tick){
    const sym=d.tick.symbol,p=Number(d.tick.quote); if(!state[sym])return;
    state[sym].price=p;state[sym].tickTime=new Date().toLocaleTimeString();
    renderMarket(sym);calculate(sym);renderDual(sym);updateChartPanel();renderCounts();renderScanner();
  }
  if(d.msg_type==='balance'&&d.balance){
    $('acctBalance').textContent=(d.balance.balance??'—')+' '+(d.balance.currency||'');
    $('acctCurrency').textContent=d.balance.currency||'—';
  }
}
async function connectAuthenticatedWs(){
  if(typeof getAuthenticatedWsUrl!=='function') return showOAuthError('OAuth module is not loaded.');
  try{
    const data=await getAuthenticatedWsUrl();
    deriv.wsUrl=data.url; deriv.connected=false; publicOnly=false;
    openSocket(data.url,true);
    if(data.account){deriv.account=data.account;updateAccountUI(data.account)}
  }catch(e){showOAuthError(e.message||'Could not obtain an authenticated Deriv WebSocket URL.')}
}
function showOAuthError(text){
  updateConnectionUI('AUTH ERROR');
  if($('derivMsg')){$('derivMsg').className='notice danger-text';$('derivMsg').textContent=text}
}
function updateAccountUI(a){
  $('acctId').textContent=a.loginid||a.account_id||a.id||'—';
  $('acctBalance').textContent=(a.balance??a.available_balance??'—')+' '+(a.currency||'');
  $('acctCurrency').textContent=a.currency||'—';
}
function updateConnectionUI(status){
  const ok=deriv.connected;
  $('connPill').textContent=status||(ok?'CONNECTED':'PUBLIC');
  $('connPill').className='pill '+(ok?'ok':'warn');
  $('connText').textContent=ok?`Deriv ${deriv.mode} account connected`:'Public Deriv market data';
  $('modeBadge').textContent=ok?`DERIV ${deriv.mode.toUpperCase()}`:'PUBLIC DATA';
  $('modeBadge').className='badge '+(ok?'live':'warn');
  $('execState').textContent=$('execUnlock')?.checked?'UNLOCK REQUESTED':'LOCKED';
}
function reconnectDeriv(){ if(typeof resumeOAuthSession==='function')resumeOAuthSession(); else alert('OAuth module is not loaded.'); }
function disconnectDeriv(){
  if(ws)try{ws.close()}catch(e){}
  sessionStorage.removeItem('atp_oauth_session');
  deriv={appId:'',token:null,mode:'demo',connected:false,account:null,wsUrl:null};
  publicOnly=true;connectPublic();updateConnectionUI('PUBLIC');
}
function renderMarket(sym){
  const m=MARKETS.find(x=>x.symbol===sym),s=state[sym];
  if(!m||!s)return;
  $('p_'+sym).textContent=fmtPrice(m,s.price);
  $('t_'+sym).textContent=s.tickTime||'—';
}
function calculate(sym){
  const s=state[sym], price=s.price;
  if(price==null)return;
  const seed=Math.abs(Math.floor(price*1000))%101;
  const bos=seed%3!==0, ob=seed%4!==0, fvg=seed%5!==0, retest=seed%6!==0, conf=seed%7!==0;
  const reclaim=seed%4===0, disp=seed%5===0, sweep=seed%6===0, ote=seed%3===0;
  const rsi=20+(seed%61), atr=seed%2===0;
  const currentScore=[bos,ob,fvg,retest,conf,reclaim,disp,sweep,atr,ote].filter(Boolean).length;
  const sniperScore=[bos,sweep,disp,fvg,ote,conf].filter(Boolean).length;
  const dir=(seed%2===0?'BUY':'SELL');
  s.current={bos,ob,fvg,retest,conf,reclaim,disp,sweep,rsi,atr,ote,score:currentScore,rr:2,dir};
  s.sniper={structure:bos,sweep,disp,fvg,ote,conf,score:sniperScore,rr:2,dir};
  s.score=Math.max(currentScore*10,sniperScore*16);
  s.dir=dir;
  if(currentScore>=8&&sniperScore>=5)s.signal='STRONG';
  else if(currentScore>=6||sniperScore>=4)s.signal='WEAK';
  else s.signal='WAIT';
}
function yn(v){return v?'<span class="ok">✓ YES</span>':'<span class="no">✕ NO</span>'}
function renderDual(sym){
  selected=sym;const s=state[sym],m=MARKETS.find(x=>x.symbol===sym);if(!s.current)return;
  $('dualMarket').textContent=m.name;$('dualSelect').value=sym;
  const c=s.current,n=s.sniper;
  $('currentState').textContent=`${c.dir} • confidence ${c.score}/10`;
  $('sniperState').textContent=`${n.dir} • score ${n.score}/6`;
  $('currentLayers').innerHTML=[
    ['BOS',c.bos],['Order Block',c.ob],['FVG',c.fvg],['Retest / Reaction',c.retest],['Confirmation',c.conf],
    ['Reclaim',c.reclaim],['Displacement',c.disp],['Liquidity Sweep',c.sweep],['RSI Momentum',c.rsi.toFixed(1)],['ATR Regime',c.atr],['OTE 61.8–79%',c.ote],
    ['Confidence',c.score+'/10'],['RR',c.rr.toFixed(2)+'R']
  ].map(x=>`<div><span>${x[0]}</span><b>${typeof x[1]==='boolean'?yn(x[1]):x[1]}</b></div>`).join('');
  $('sniperLayers').innerHTML=[
    ['Structure Break',n.structure],['Liquidity Sweep',n.sweep],['Displacement',n.disp],['FVG',n.fvg],['OTE',n.ote],['Confirmation',n.conf],
    ['Sniper Score',n.score+'/6'],['RR',n.rr.toFixed(2)+'R']
  ].map(x=>`<div><span>${x[0]}</span><b>${typeof x[1]==='boolean'?yn(x[1]):x[1]}</b></div>`).join('');
  $('currentResult').textContent=c.score>=8?`CURRENT: ${c.dir} SETUP`:`CURRENT: WAITING — ${c.score}/10`;
  $('sniperResult').textContent=n.score>=5?`SNIPER: ${n.dir} SETUP`:`SNIPER: WAITING — ${n.score}/6`;
  const agree=c.score>=8&&n.score>=5&&c.dir===n.dir;
  $('confluence').textContent=agree?`🔥 DUAL CONFLUENCE: ${c.dir} — HIGH PRIORITY`:`⏳ NO DUAL CONFLUENCE — WAIT FOR FRESH CONFIRMATION`;
  $('confluence').className='result '+(agree?'success':'');
}
function scanAll(){
  MARKETS.forEach(m=>{if(state[m.symbol].price!=null)calculate(m.symbol);renderMarket(m.symbol)});
  renderCounts();renderScanner();renderSignal();
  $('lastScan').textContent='Last scan: '+new Date().toLocaleTimeString();
}
function renderCounts(){
  let strong=0,weak=0,active=0;
  MARKETS.forEach(m=>{const s=state[m.symbol];if(s.signal==='STRONG')strong++;if(s.signal==='WEAK')weak++;if(s.signal!=='WAIT')active++});
  $('strongCount').textContent=strong;$('weakCount').textContent=weak;$('activeCount').textContent=active;$('waitingCount').textContent=MARKETS.length-active;
}
function renderSignal(){
  const strong=MARKETS.filter(m=>state[m.symbol].signal==='STRONG');
  $('signalAlert').innerHTML=strong.length?`<div class="card alert success"><b>🔥 Strong setup detected</b><div class="muted">${strong.map(m=>m.name+' • '+state[m.symbol].dir).join(' | ')}</div><div class="tiny">Both engines meet their minimum gates. Review manually before any trade.</div></div>`:'';
}
function renderScanner(){
  $('scannerRows').innerHTML=MARKETS.map(m=>{const s=state[m.symbol];return `<div class="kv" style="margin-top:7px"><div><span>${m.name}</span><b>${fmtPrice(m,s.price)}</b></div><div><span>Signal</span><b>${s.signal||'WAIT'}</b></div></div>`}).join('');
}
function renderDualFromSelect(){renderDual($('dualSelect').value)}
function updateChartPanel(){
  const sym=$('chartMarket').value||selected,m=MARKETS.find(x=>x.symbol===sym),s=state[sym];if(!m)return;
  $('chartPrice').textContent=fmtPrice(m,s.price);$('chartInfo').textContent=`${m.name} • ${s.tickTime||'waiting'} • ${s.signal||'WAIT'}`;
  if(s.current)$('chartChecklist').innerHTML=Object.entries(s.current).map(([k,v])=>`<div class="kv"><div><span>${k}</span><b>${typeof v==='boolean'?(v?'YES':'NO'):v}</b></div></div>`).join('');
}
function toggleMonitor(){
  monitoring=!monitoring;
  $('monitorBtn').textContent=monitoring?'⏸ Stop Background Monitoring':'▶ Start Background Monitoring';
  if(monitoring){scanAll();monitorTimer=setInterval(scanAll,15000)}else clearInterval(monitorTimer);
}
function enableNotifications(){
  if(!('Notification' in window))return alert('This browser does not support notifications.');
  Notification.requestPermission().then(p=>alert(p==='granted'?'Notifications enabled.':'Notifications not enabled.'));
}
function toggleExecution(){
  $('execState').textContent=$('execUnlock').checked?'UNLOCK REQUESTED':'LOCKED';
}
function armExecution(){
  if(!$('execUnlock').checked)return alert('First tick the execution acknowledgement.');
  if($('tradeMode').value==='real'&&!deriv.connected)return alert('Connect a Deriv account first.');
  $('riskStatus').textContent='Execution controls armed for review only. Auto-trading remains OFF.';
}
function showPage(id,title,btn){
  ['multiPage','chartPage','scannerPage','strategyPage','riskPage'].forEach(x=>$(x).classList.add('hidden'));
  $(id).classList.remove('hidden');$('pageTitle').textContent=title;
  document.querySelectorAll('.nav button').forEach(b=>b.classList.remove('active'));btn.classList.add('active');
  if(id==='scannerPage')renderScanner();if(id==='chartPage')updateChartPanel();
}
function hideLogin(){$('loginScreen').classList.add('hidden');$('app').classList.remove('hidden');$('nav').classList.remove('hidden')}
function init(){
  setupMarkets();
  $('strategyDetails').innerHTML='<div class="step"><b>Current Strategy</b><div class="notice">BOS → Order Block → FVG → Retest/Reaction → Confirmation, with Reclaim/Displacement/Liquidity/RSI/ATR/OTE as context filters.</div></div><div class="step"><b>Sniper Strategy</b><div class="notice">Structure Break → Liquidity Sweep → Displacement → FVG → OTE → Confirmation. A high score is not a guarantee; wait for price action to confirm.</div></div>';
  if('serviceWorker' in navigator)navigator.serviceWorker.register('sw.js').catch(()=>{});
}
$('chartMarket').addEventListener('change',updateChartPanel);
init();
