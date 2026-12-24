"use strict";
{
/* Built-in rules. To add one for everybody, add a line. auto:"reward" is ticked by the calculator. */
const RULES=[
 {id:"trend",text:"Higher-timeframe trend",hint:"The trade goes with the bigger trend"},
 {id:"sweep",text:"Liquidity sweep",hint:"Price took out a clear high or low"},
 {id:"confirm",text:"Confirmation",hint:"A candle closed in the trade direction"},
 {id:"stop",text:"Clear stop",hint:"The stop sits where the idea is wrong"},
 {id:"reward",text:"Reward",auto:"reward"}];
/* KEY holds the journal: never rename it, or saved trades disappear. */
const KEY="gold-checklist-v1",KEYBOX="gold-claude-key",LIVE="gold-live-v1",HOUR=36e5,PRICES=["entry","stop","target","lot"],SETS=["cur","rate","size","minR","maxLoss","maxDay"];
/* What each strategy does, and how it did on 90 days of past prices with $0.30 costs per trade. */
const ABOUT={
 sweep:["Buys after a low is swept, sells after a high is swept.","157 trades, 36% won, lost a little overall"],
 pullback:["Joins the trend after a small dip to the average.","287 trades, 34% won, lost a little overall"],
 breakout:["Follows price when it breaks to a new high or low.","324 trades, 31% won, lost overall"]};
const TESTED="Tested on 90 days to 24 Dec 2026";
const MINE={name:"Mine",trigger:"pullback",trend:true,stop:1,r:2},LOOKS=["red","blue","gold"];
const $=id=>document.getElementById(id);
const OUT={open:"Open",win:"Win",loss:"Loss",even:"Break-even",skip:"Not taken"};
const base=()=>({rules:RULES.map(r=>({...r})),ticks:{},touched:0,draft:{entry:"",stop:"",target:"",lot:"0.01",plan:""},plan:"sweep",mine:{...MINE},look:"red",set:{cur:"USD",rate:"",size:"100",minR:"1.5",maxLoss:"20",maxDay:"50"},log:[]});
let S=base(),canSave=true,undo=null,timer=0;
let L={research:null,selfNews:0,offset:null}; /* research, "I checked" time and broker price gap */

function put(e,...kids){e.textContent="";e.append(...kids)}
function h(tag,props,...kids){const e=Object.assign(document.createElement(tag),props);e.append(...kids);return e}
/* Accepts 2650.5, 2650,5 and 2,650.50 */
function num(t){
  let s=String(t==null?"":t).replace(/[\s']/g,"");
  if(s.includes(",")&&s.includes("."))s=s.lastIndexOf(",")>s.lastIndexOf(".")?s.replace(/\./g,"").replace(",","."):s.replace(/,/g,"");
  else if(/^[1-9]\d{0,2}(,\d{3})+$/.test(s))s=s.replace(/,/g,"");
  else s=s.replace(",",".");
  return /^(\d+\.?\d*|\.\d+)$/.test(s)?+s:NaN}
function money(n,cur){try{return new Intl.NumberFormat("en",{style:"currency",currency:cur,currencyDisplay:"code"}).format(n)}catch(e){return n.toFixed(2)+" "+cur}}
const plain=n=>String(+n.toFixed(2)),time=s=>new Date(s*1000).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"});

function tidy(d){ /* saved or pasted data: keep only what has the right shape */
  const b=base(),str=(v,n=500)=>String(v==null?"":v).slice(0,n),o=v=>v&&typeof v=="object"?v:{};
  d=o(d);
  if(Array.isArray(d.rules)&&d.rules.length)b.rules=d.rules.filter(r=>r&&r.id&&r.text).map(r=>({id:str(r.id,60),text:str(r.text,120),hint:str(r.hint,120),...(r.auto==="reward"?{auto:"reward"}:{})}));
  if(!b.rules.length)b.rules=base().rules;
  for(const r of b.rules)if(o(d.ticks)[r.id]===true)b.ticks[r.id]=true;
  b.touched=+d.touched||0;
  for(const k of PRICES)if(k in o(d.draft))b.draft[k]=str(d.draft[k],20);
  b.draft.plan=str(o(d.draft).plan,20);
  if(d.plan==="mine"||Object.keys(Brain.PLANS).includes(d.plan))b.plan=d.plan;
  if(LOOKS.includes(d.look))b.look=d.look;
  const m=o(d.mine);b.mine={name:str(m.name,14).trim()||"Mine",trigger:Brain.TRIGGERS.includes(m.trigger)?m.trigger:MINE.trigger,trend:m.trend!==false,stop:[1,1.5,2].includes(m.stop)?m.stop:1,r:[1.5,2,3].includes(m.r)?m.r:2};
  for(const k of SETS)if(k in o(d.set))b.set[k]=str(d.set[k],20);
  if(Array.isArray(d.log))b.log=d.log.filter(t=>t&&t.id&&Number.isFinite(t.t)).map(t=>({id:str(t.id,60),t:t.t,side:t.side==="Sell"?"Sell":"Buy",entry:+t.entry||0,stop:+t.stop||0,target:+t.target||0,lot:+t.lot||0,loss:+t.loss||0,gain:+t.gain||0,r:+t.r||0,cur:str(t.cur,3),missed:Array.isArray(t.missed)?t.missed.map(x=>str(x,120)):[],outcome:t.outcome in OUT?t.outcome:"open",amount:str(t.amount,20),note:str(t.note,5000),plan:str(t.plan,20)}));
  return b}
function write(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}}
function read(k){try{return localStorage.getItem(k)}catch(e){return null}}
function store(){canSave=write(KEY,JSON.stringify(S));$("warn").hidden=canSave}
function load(){try{const t=read(KEY);return t?tidy(JSON.parse(t)):null}catch(e){return null}}
const keepLive=()=>write(LIVE,JSON.stringify(L));
function expire(){if(S.touched&&Date.now()-S.touched>HOUR){clearSetup();store();return true}return false}
function clearSetup(){S.ticks={};S.touched=0;for(const k of["entry","stop","target","plan"])S.draft[k]=""}

/* ---------- calculator and checklist ---------- */
function account(){const cur=S.set.cur.toUpperCase();return{cur,size:num(S.set.size),rate:cur==="USD"?1:num(S.set.rate)}}
function calc(){
  const [e,s,t,l]=PRICES.map(k=>num(S.draft[k])),{cur,size,rate}=account(),minR=num(S.set.minR);
  const no=note=>({ok:false,note,pass:false});
  if(!(e>0&&s>0&&t>0))return no("Fill in entry, stop and target.");
  if(e===s)return no("The stop can't equal the entry.");
  const buy=s<e;
  if(buy?t<=e:t>=e)return no(buy?"The stop is below entry, so this is a buy. The target must be above entry.":"The stop is above entry, so this is a sell. The target must be below entry.");
  const risk=Math.abs(e-s),rew=Math.abs(t-e),r=rew/risk,c={side:buy?"Buy":"Sell",e,s,t,l,r,cur,pass:minR>0&&r>=minR-1e-9};
  const lead=`${c.side}. Risk ${plain(risk)}, reward ${plain(rew)}: ${r.toFixed(2)}x. `;
  if(!(l>0))return{...c,ok:false,note:lead+"Enter a lot size."};
  if(!(size>0))return{...c,ok:false,note:lead+"Enter the ounces per lot in Setup."};
  if(!/^[A-Z]{3}$/.test(cur))return{...c,ok:false,note:lead+"Enter a 3-letter currency in Setup."};
  if(!(rate>0))return{...c,ok:false,note:lead+`Enter how many ${cur} one USD buys in Setup.`};
  return{...c,ok:true,loss:risk*l*size*rate,gain:rew*l*size*rate,note:lead+"Spread, commission and slippage are not included."}}
const done=(r,c)=>r.auto?c.pass:S.ticks[r.id]===true;
/* A trade from a signal already passed the built-in checks, so only reward and the person's own checks are left. */
const builtIn=r=>!r.auto&&RULES.some(x=>x.id===r.id&&x.text===r.text);
const active=()=>S.draft.plan?S.rules.filter(r=>!builtIn(r)):S.rules;
function show(){
  const c=calc(),rules=active(),left=rules.filter(r=>!done(r,c)),go=c.ok&&!left.length;
  $("word").textContent=go?"TRADE":"NO TRADE";$("verdict").className=go?"go":"";
  $("why").textContent=go?"All checks pass. This is not a promise to win.":!c.ok&&!left.length?c.note:!c.s?"Use a signal, or type your own prices below.":`Still to pass: ${left[0].text}`;
  $("from").textContent=S.draft.plan?`From the ${S.draft.plan} signal. Check it on your chart first.`:"Your own trade idea.";
  for(const r of rules){const box=$("tick-"+r.id);if(!box)continue;box.checked=done(r,c);
    if(r.auto)$("hint-"+r.id).textContent=`At least ${S.set.minR||"?"}x the risk. `+(c.r?`Now ${c.r.toFixed(2)}x`:"Fills in from the prices")}
  $("loss").textContent=c.ok?money(c.loss,c.cur):"–";$("gain").textContent=c.ok?money(c.gain,c.cur):"–";$("calcNote").textContent=c.note;
  $("save").disabled=!c.ok;$("save").textContent=go||!c.ok?"Save to journal":"Save as not taken";
  const cur=S.set.cur.toUpperCase();$("rateBox").hidden=cur==="USD";$("rateLabel").textContent=`1 USD in ${cur||"your currency"}`;
  return{c,go,left}}
function drawRules(){
  put($("rules"),...active().map(r=>{const box=h("input",{type:"checkbox",id:"tick-"+r.id,disabled:!!r.auto});
    box.onchange=()=>{S.ticks[r.id]=box.checked;touch()};
    return h("label",{className:"rule"},box,h("span",{},h("b",{textContent:r.text}),h("small",{id:"hint-"+r.id,textContent:r.hint||""})))}));
  put($("ruleEdit"),...S.rules.map(r=>{const inp=h("input",{value:r.text,maxLength:120,ariaLabel:"Check"});
    inp.onchange=()=>{const v=inp.value.trim();if(!v){inp.value=r.text;return}r.text=v;store();drawRules();show()};
    const del=h("button",{type:"button",textContent:"Remove",disabled:S.rules.length<2});del.setAttribute("aria-label","Remove "+r.text);
    del.onclick=()=>{const at=S.rules.indexOf(r);S.rules.splice(at,1);store();drawRules();show();toast("Check removed",()=>{S.rules.splice(at,0,r);store();drawRules();show()})};
    return h("div",{className:"edit"},inp,del)}))}
function touch(){S.touched=Date.now();store();show()}
function fill(){for(const k of PRICES)$(k).value=S.draft[k];for(const k of SETS)$(k).value=S.set[k]}

/* ---------- journal ---------- */
const sign=t=>t.outcome==="win"?1:t.outcome==="loss"?-1:0,amount=t=>{const n=num(t.amount);return n>=0?n:0},result=t=>sign(t)*amount(t);
function head(t){const v=result(t),closed=sign(t)!==0;
  return[h("span",{},`${t.side} ${t.lot} at ${plain(t.entry)}`,h("small",{textContent:(t.plan?t.plan+", ":"")+new Date(t.t).toLocaleString([],{dateStyle:"medium",timeStyle:"short"})})),
    h("span",{className:v>0?"gain":v<0?"loss":""},closed?(v>0?"+":"")+money(v,t.cur):OUT[t.outcome],h("small",{textContent:closed?OUT[t.outcome]:t.r.toFixed(2)+"x reward"}))]}
function stats(){
  const c=S.log.filter(t=>["win","loss","even"].includes(t.outcome)),sums={};for(const t of c)sums[t.cur]=(sums[t.cur]||0)+result(t);
  $("sCount").textContent=c.length;$("sWon").textContent=c.length?Math.round(100*c.filter(t=>t.outcome==="win").length/c.length)+"%":"–";
  $("sNet").textContent=Object.entries(sums).map(([k,v])=>money(v,k)).join(", ")||"–";
  const x=Brain.score(S.log);$("level").textContent=x.level;$("xpText").textContent=`Level ${x.level}, ${x.left} XP to the next`;$("xpBar").style.width=100*x.part+"%";
  return x}
function drawLog(openId){
  stats();
  if(!S.log.length){put($("list"),h("p",{className:"hint",textContent:"No trades yet. Save one from My trade."}));return}
  put($("list"),...S.log.slice().sort((a,b)=>b.t-a.t).map(t=>{
    const sum=h("summary",{},...head(t)),id="t"+t.id,out=h("select",{id:id+"-out"},...Object.entries(OUT).map(([v,x])=>h("option",{value:v,textContent:x})));out.value=t.outcome;
    const amt=h("input",{id:id+"-amt",inputMode:"decimal",autocomplete:"off",value:t.amount}),amtBox=h("label",{className:"f"},`Amount won or lost, ${t.cur}`,amt);
    const note=h("textarea",{id:id+"-note",value:t.note,placeholder:"What went well, what to change"});
    const upd=()=>{amtBox.hidden=!sign(t);put(sum,...head(t));stats();store();think()};amtBox.hidden=!sign(t);
    out.onchange=()=>{t.outcome=out.value;if(sign(t))t.amount=amt.value=(t.outcome==="win"?t.gain:t.loss).toFixed(2);upd()};
    amt.oninput=()=>{t.amount=amt.value;upd()};note.oninput=()=>{t.note=note.value;store();stats()};
    const del=h("button",{type:"button",textContent:"Delete trade"});
    del.onclick=()=>{S.log=S.log.filter(x=>x!==t);store();drawLog();think();toast("Trade deleted",()=>{S.log.push(t);store();drawLog();think()})};
    return h("details",{className:"trade",open:t.id===openId},sum,h("div",{className:"body"},
      h("p",{textContent:`Stop ${plain(t.stop)}, target ${plain(t.target)}. Planned loss ${money(t.loss,t.cur)}, profit ${money(t.gain,t.cur)}.`}),
      h("p",{textContent:t.missed.length?"Checks not passed: "+t.missed.join(", "):"All checks passed."}),
      h("label",{className:"f"},"Outcome",out),amtBox,h("label",{className:"f"},"Notes",note),del))}))}

/* ---------- live gold price ---------- */
/* PAXG is a token backed by one ounce of gold. Its public price needs no key. */
const FEEDS=[
 {name:"Binance PAXG",url:(m,n)=>`https://data-api.binance.vision/api/v3/klines?symbol=PAXGUSDT&interval=${m===60?"1h":m+"m"}&limit=${n}`,rows:d=>d.map(r=>[r[0]/1000,+r[1],+r[2],+r[3],+r[4]])},
 {name:"Coinbase PAXG",url:m=>`https://api.exchange.coinbase.com/products/PAXG-USD/candles?granularity=${m*60}`,rows:d=>d.map(r=>[r[0],+r[3],+r[2],+r[1],+r[4]])},
 {name:"Kraken PAXG",url:m=>`https://api.kraken.com/0/public/OHLC?pair=PAXGUSD&interval=${m}`,rows:d=>{if(d.error&&d.error.length)throw new Error(d.error[0]);return Object.values(d.result).find(Array.isArray).map(r=>[r[0],+r[1],+r[2],+r[3],+r[4]])}}];
let feedAt=0,M=null,busy=false,feedError="";
async function bars(feed,m,want){
  const stop=new AbortController(),t=setTimeout(()=>stop.abort(),12000);
  try{const r=await fetch(feed.url(m,want+1),{signal:stop.signal,cache:"no-store"});if(!r.ok)throw new Error("HTTP "+r.status);
    const all=feed.rows(await r.json()).filter(x=>x.every(Number.isFinite)&&x[4]>0).sort((a,b)=>a[0]-b[0]).map(x=>({t:x[0],o:x[1],h:x[2],l:x[3],c:x[4]}));
    const now=Date.now()/1000,closed=all.filter(b=>b.t+m*60<=now);
    return{closed:closed.slice(-want),price:all.length?all[all.length-1].c:NaN,at:all.length?all[all.length-1].t:0}}
  finally{clearTimeout(t)}}
async function market(){
  const errors=[];
  for(let i=0;i<FEEDS.length;i++){const at=(feedAt+i)%FEEDS.length,f=FEEDS[at];
    try{const [a,b,c]=await Promise.all([bars(f,60,300),bars(f,5,100),bars(f,1,120)]);
      if(a.closed.length<210||b.closed.length<30||c.closed.length<30)throw new Error("not enough history");
      if(Date.now()/1000-c.at>300)throw new Error("prices are old");
      feedAt=at;return{h1:a.closed,m5:b.closed,m1:c.closed,price:c.price,name:f.name,time:Date.now()/1000}}
    catch(e){errors.push(f.name+": "+(e.name==="AbortError"?"too slow":e.message))}}
  throw new Error(errors.join("; "))}
async function scan(){
  if(busy)return;busy=true;$("scan").disabled=true;$("scan").textContent="Scanning...";
  try{M=await market();feedError=""}catch(e){M=null;feedError=e.message}
  busy=false;$("scan").disabled=false;$("scan").textContent="Scan now";think()}

/* ---------- signal ---------- */
const icon=n=>{const e=document.createElement("div");e.innerHTML=`<svg aria-hidden="true"><use href="#i-${n}"/></svg>`;return e.firstChild};
const planOf=k=>k==="mine"?S.mine:Brain.PLANS[k];
function link(url,text){return /^https:\/\//.test(url)?h("a",{href:url,target:"_blank",rel:"noopener noreferrer",textContent:text}):""}
let idea=null,working="",researchError="",room=null;
function freshResearch(now){return L.research&&now-L.research.time<Brain.RULES.researchMin*60?L.research:null}
function drawPlans(){
  put($("plans"),...[...Object.keys(Brain.PLANS),"mine"].map(k=>{const b=h("button",{className:"plan",type:"button"},icon(k),planOf(k).name);
    b.dataset.p=k;b.setAttribute("aria-pressed",S.plan===k);b.onclick=()=>{S.plan=k;room=null;store();drawPlans();think()};return b}));
  const m=S.mine,own=S.plan==="mine";$("mineBox").hidden=!own;
  $("planText").textContent=own?`${ABOUT[m.trigger][0]} These settings are not tested.`:`${ABOUT[S.plan][0]} ${TESTED}: ${ABOUT[S.plan][1]}.`;
  $("mName").value=m.name;$("mTrigger").value=m.trigger;$("mTrend").value=m.trend?"1":"0";$("mStop").value=m.stop;$("mR").value=m.r}

function explain(v,plan,p){ /* plain reasons from the chart */
  const t=v.trend,up=v.way==="up",x=v.setup,side=up?"low":"high",out={};
  out.trend=t.way==="none"?`Not clear. Price is ${p(t.last)}, the 50-hour average ${p(t.fast)} and the 200-hour ${p(t.slow)}.`
    :`Price ${p(t.last)} is ${t.way==="up"?"above":"below"} its 50-hour average (${p(t.fast)}), and that is ${t.way==="up"?"above":"below"} the 200-hour one (${p(t.slow)}).`;
  const lv=v.levels.map(p).join(", ");
  if(x){
    out.setup=plan.trigger==="sweep"?[`Price broke the ${side} at ${p(x.level)}, then closed back. That often traps traders on the wrong side.`,`A 1-minute candle then closed at ${p(x.entry)}, which confirms it.`]
      :plan.trigger==="pullback"?[`Price ${up?"dipped":"rose"} to its 5-minute average at ${p(x.level)}, then a candle closed back ${up?"above":"below"} it. The small move against the trend may be over.`]
      :[`A 5-minute candle closed ${up?"above":"below"} ${p(x.level)}, the ${up?"highest":"lowest"} price of the 20 candles before it.`];
    out.stop=`Stop at ${p(x.stop)}. If price gets there, the idea is wrong.`}
  else out.setup=[v.way==="none"?"Waiting for a clear trend first.":plan.trigger==="sweep"?(v.seen!==null?`The ${side} at ${p(v.seen)} was swept. Waiting for a fresh confirmation.`:lv?`Waiting for price to sweep a recent ${side}: ${lv}.`:`No clear ${side} to watch yet.`)
      :plan.trigger==="pullback"?`Waiting for price to touch its 5-minute average near ${lv} and bounce.`:`Waiting for a 5-minute close ${up?"above":"below"} ${lv}.`];
  return out}

function think(){ /* turns the latest prices into one signal. If any part is missing, there is no signal. */
  const now=Date.now()/1000,R=freshResearch(now),self=!!L.selfNews&&Date.now()-L.selfNews<HOUR,shut=Brain.weekend(new Date());
  const gap=L.offset&&Date.now()-L.offset.at<HOUR?L.offset.gap:0,p=x=>plain(x+gap),li=s=>h("li",{textContent:s});
  const live=M&&now-M.time<=150&&!shut,plan=planOf(S.plan),a=account();
  const rooms={trend:["Trend","–",false,[]],setup:["Setup","–",false,[]],news:["News","Check",false,[]],risk:["Risk","–",false,[]]};
  let word="WAIT",text="",cls="",reasons=[];idea=null;$("selfNews").checked=self;

  /* news */
  const N=rooms.news,near=R&&R.events.find(e=>Math.abs(e.time-now)<=Brain.RULES.blackoutMin*60);
  if(working)N[3].push(li(working));
  else if(R){
    N[3].push(li(`Checked at ${time(R.time)}. ${R.confirmed} of ${R.claims.length} reasons confirmed by a second website. News pushes gold: ${R.bias==="neutral"?"no clear way":R.bias}.`));
    R.claims.forEach(c=>N[3].push(h("li",{},h("b",{textContent:c.ok?`${c.direction==="up"?"Up":c.direction==="down"?"Down":"Neutral"}: `:"Not used: "}),c.ok?`${c.claim} ${c.reason} `:`${c.claim} (${c.why}) `,link(c.source_url,"Source"))));
    R.events.forEach(e=>N[3].push(li(`Big news at ${time(e.time)}: ${e.title}`)))}
  else if(researchError)N[3].push(li(researchError));
  const newsOk=self||!!(R&&R.confirmed);if(near)N[1]="Too close";else if(newsOk){N[1]="Clear";N[2]=true}

  /* chart */
  let x=null,why=null;
  document.querySelectorAll(".plan i").forEach(e=>e.remove());
  if(live){
    document.querySelectorAll(".plan").forEach(b=>{const s=Brain.findIdea(M.h1,M.m5,M.m1,planOf(b.dataset.p)).setup,has=s&&Brain.judge(s,M.price,R,now).ok;
      if(has)b.append(document.createElement("i"));b.setAttribute("aria-label",planOf(b.dataset.p).name+(has?", setup ready":""))});
    const v=Brain.findIdea(M.h1,M.m5,M.m1,plan),t=v.trend;x=v.setup;why=explain(v,plan,p);
    rooms.trend=["Trend",t.way==="none"?"Unclear":t.way==="up"?"Up":"Down",t.way!=="none"||!plan.trend,[li(why.trend)].concat(plan.trend?[]:[li("Your strategy trades both ways, so this doesn't block it.")])];
    rooms.setup=["Setup",x?"Ready":"Waiting",!!x,why.setup.concat(why.stop||[]).map(li)];
    text=x?"":why.setup[0]}

  /* risk */
  const risk=x?Math.abs(M.price-x.stop)*num(S.draft.lot)*a.size*a.rate:NaN,limits={trade:num(S.set.maxLoss),day:num(S.set.maxDay)};
  const g=Brain.guard(x?risk:1e-9,S.log.map(t=>({t:t.t,outcome:t.outcome,value:amount(t)})),limits,now);
  rooms.risk=["Risk",g.ok?"OK":"Stop",g.ok,[li(x||!g.ok?g.why:"No open trade, and today's loss limit is not reached.")].concat(risk>0?[li(`This trade risks about ${money(risk,a.cur)} with ${S.draft.lot} lot.`)]:[])];

  if(shut){word="CLOSED";text="Gold is closed for the weekend."}
  else if(!live){text=M?"Prices are old. Tap Scan now.":feedError?"I can't get the gold price right now.":"Getting the gold price...";if(feedError&&!M){word="OFFLINE";rooms.setup[3].push(li(feedError))}}
  else if(x){
    const j=Brain.judge(x,M.price,R,now),buy=x.side==="buy";
    if(!j.ok)text=`A ${x.side} setup came, but not now. ${j.why}`;
    else if(!g.ok)text=`A ${x.side} setup is here, but skip it. ${g.why}`;
    else if(!newsOk){word="CHECK NEWS";text=`A ${x.side} setup is ready. Check for big news first.`}
    else{
      word=buy?"BUY":"SELL";cls=x.side;text=`${plan.name} signal. Risk 1 to make ${x.r}.`;
      const d=Math.abs(M.price-x.stop);idea={side:x.side,entry:M.price,stop:x.stop,r:x.r,plan:plan.name};
      $("iEntry").textContent=p(idea.entry);$("iStop").textContent=p(idea.stop);$("iTarget").textContent=p(M.price+(buy?1:-1)*x.r*d);
      reasons=["Trend: "+why.trend].concat(why.setup,why.stop,R?R.claims.filter(c=>c.ok).map(c=>`News (${c.direction}): ${c.claim} ${c.reason}`):"You checked the news yourself.");
      put($("whyList"),...reasons.map(li))}}
  $("sig").textContent=word;$("sig").className=word.length>7?"long":"";$("idea").textContent=text;$("ship").className=cls;
  $("levels").hidden=!idea;$("use").disabled=!idea||!(num($("mt5").value)>0);

  /* rooms */
  const pick=room||(word==="CHECK NEWS"?"news":Object.keys(rooms).find(k=>!rooms[k][2]&&k!=="news")||"setup"),D=rooms[pick];
  if(!$("rooms").firstChild)put($("rooms"),...Object.keys(rooms).map(k=>{const b=h("button",{className:"room",type:"button"},icon(k),h("span",{},rooms[k][0],h("b")));b.dataset.r=k;b.onclick=()=>{room=k;think()};return b}));
  for(const b of $("rooms").children){const r=rooms[b.dataset.r];b.className="room"+(r[2]?" on":"");b.querySelector("b").textContent=r[1];b.setAttribute("aria-pressed",b.dataset.r===pick)}
  $("detail").hidden=!!idea&&!room;$("dTitle").textContent=D[0]+": "+D[1].toLowerCase().replace(/^ok$/,"OK");put($("dList"),...D[3]);$("newsBox").hidden=pick!=="news";
  $("ask").disabled=!!working;$("ask").textContent=working?"Researcher is working...":"Ask the researcher";
  $("askNote").textContent=read(KEYBOX)?"Each use costs money on your Claude account.":"The researcher needs a paid key. You can skip it.";
  $("feed").textContent=M?`${M.name} ${plain(M.price)} at ${time(M.time)}. Scans every minute while this is open.`:""}
function useIdea(){
  const price=num($("mt5").value);if(!idea||!M)return;
  const gap=price-M.price;
  if(!(price>0)||Math.abs(gap)>M.price*.02){toast("That price is too far from gold. Check it.");return}
  L.offset={gap,at:Date.now()};keepLive();
  /* Round the target outward so rounding never drops the reward below the plan. */
  const s=idea.side==="buy"?1:-1,entry=+plain(price),stop=+plain(idea.stop+gap),reach=Math.ceil(idea.r*Math.abs(entry-stop)*100-1e-6)/100;
  S.draft.entry=plain(entry);S.draft.stop=plain(stop);S.draft.target=plain(entry+s*reach);S.draft.plan=idea.plan;S.ticks={};
  $("mt5").value="";fill();drawRules();touch();think();tab("trade");toast("Signal loaded. Check it on your chart first")}
async function askResearch(){
  const key=read(KEYBOX);if(!key){tab("setup");$("key").focus();toast("Add your Claude key here first");return}
  if(working)return;researchError="";working="Starting.";think();
  try{L.research=await Researcher.run(key,t=>{working=t;think()});keepLive()}catch(e){L.research=null;keepLive();researchError=e.message}
  working="";think()}

/* ---------- page ---------- */
function toast(text,back){clearTimeout(timer);undo=back||null;$("toast").firstChild.textContent=text;$("toast").lastChild.hidden=!back;$("toast").hidden=false;timer=setTimeout(()=>$("toast").hidden=true,back?7000:3500)}
let frame="5";
function chart(i){frame=i;const f=h("iframe",{title:"TradingView gold chart",src:`https://s.tradingview.com/widgetembed/?symbol=OANDA%3AXAUUSD&interval=${i}&theme=dark&style=1&hide_side_toolbar=1&locale=en`});
  f.setAttribute("allow","fullscreen");put($("tv"),f);document.querySelectorAll("#frames button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.i===i))}
function tab(t){for(const x of["signal","chart","trade","journal","setup"])$("tab-"+x).hidden=x!==t;
  document.querySelectorAll("[data-t]").forEach(b=>b.dataset.t===t?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
  if(t==="chart"&&!$("tv").firstChild)chart(frame);scrollTo(0,0)}
function drawLook(){document.documentElement.dataset.look=S.look;document.querySelectorAll("#looks button").forEach(b=>b.setAttribute("aria-pressed",b.dataset.l===S.look))}
function drawAll(){fill();drawLook();drawPlans();drawRules();drawLog();show();think()}
function keyNote(){$("keyNote").textContent=read(KEYBOX)?"A key is saved on this phone. It is not in your backup.":"No key saved."}

function start(){
  S=load()||base();
  try{const l=JSON.parse(read(LIVE));if(l&&typeof l=="object")L=Object.assign(L,l)}catch(e){}
  if(L.research&&!(Array.isArray(L.research.claims)&&Array.isArray(L.research.events)))L.research=null;
  expire();store();drawAll();keyNote();tab("signal");
  try{navigator.storage.persist().catch(()=>{})}catch(e){}
  document.querySelectorAll("[data-t]").forEach(b=>b.onclick=()=>tab(b.dataset.t));
  document.querySelectorAll("#looks button").forEach(b=>b.onclick=()=>{S.look=b.dataset.l;store();drawLook()});
  for(const id of["mName","mTrigger","mTrend","mStop","mR"])$(id).onchange=()=>{S.mine={name:$("mName").value.trim()||"Mine",trigger:$("mTrigger").value,trend:$("mTrend").value==="1",stop:+$("mStop").value,r:+$("mR").value};store();drawPlans();think()};
  $("editRules").onclick=()=>{tab("setup");$("ruleBox").scrollIntoView()};
  document.querySelectorAll("#frames button").forEach(b=>b.onclick=()=>chart(b.dataset.i));
  $("toast").lastChild.onclick=()=>{$("toast").hidden=true;if(undo)undo();undo=null};
  for(const k of PRICES)$(k).oninput=()=>{S.draft[k]=$(k).value;touch();if(k==="lot")think()};
  for(const k of SETS)$(k).oninput=()=>{S.set[k]=$(k).value.trim();store();show();think()};
  $("scan").onclick=scan;$("use").onclick=useIdea;$("ask").onclick=askResearch;
  $("mt5").oninput=()=>{$("use").disabled=!idea||!(num($("mt5").value)>0)};
  $("selfNews").onchange=()=>{L.selfNews=$("selfNews").checked?Date.now():0;keepLive();think()};
  $("keySave").onclick=()=>{const v=$("key").value.trim();if(!/^sk-ant-/.test(v)){toast("A Claude key starts with sk-ant-");return}toast(write(KEYBOX,v)?"Key saved on this phone":"This browser can't save it");$("key").value="";keyNote();think()};
  $("keyDrop").onclick=()=>{try{localStorage.removeItem(KEYBOX)}catch(e){}$("key").value="";keyNote();think();toast("Key removed")};
  $("fresh").onclick=()=>{const old=JSON.stringify([S.ticks,S.draft,S.touched]);clearSetup();store();fill();drawRules();show();toast("Cleared",()=>{[S.ticks,S.draft,S.touched]=JSON.parse(old);store();fill();drawRules();show()})};
  $("addForm").onsubmit=e=>{e.preventDefault();const text=$("newRule").value.trim();if(!text)return;S.rules.push({id:"r"+Date.now().toString(36),text,hint:""});$("newRule").value="";store();drawRules();show()};
  $("save").onclick=()=>{
    if(expire()){drawAll();toast("That setup was over an hour old and was cleared");return}
    const{c,go,left}=show();if(!c.ok)return;const was=Brain.score(S.log);
    S.log.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),t:Date.now(),side:c.side,entry:c.e,stop:c.s,target:c.t,lot:c.l,loss:c.loss,gain:c.gain,r:c.r,cur:c.cur,missed:left.map(r=>r.text),outcome:go?"open":"skip",amount:"",note:"",plan:S.draft.plan});
    clearSetup();store();fill();drawRules();show();drawLog(S.log[S.log.length-1].id);think();tab("journal");
    const now=Brain.score(S.log),got=now.xp-was.xp;
    toast(!canSave?"Added, but this browser can't keep it":now.level>was.level?`Level ${now.level}!`:got?`${go?"Checks followed":"Good call walking away"}. +${got} XP`:"Saved. XP is done for today")};
  $("copy").onclick=async()=>{const text=JSON.stringify(S);$("backup").value=text;
    try{await navigator.clipboard.writeText(text);$("copied").textContent="Copied. Paste it into your notes."}catch(e){$("backup").select();$("copied").textContent="Copy the selected text below."}};
  $("restore").onclick=()=>{let raw;try{raw=JSON.parse($("backup").value)}catch(e){raw=null}
    if(!raw||!Array.isArray(raw.log)||!Array.isArray(raw.rules)){$("copied").textContent="That is not a backup from this page. Nothing changed.";return}
    const b=tidy(raw),have=new Set(S.log.map(t=>t.id)),extra=b.log.filter(t=>!have.has(t.id)),old=JSON.stringify(S);
    S.log.push(...extra);for(const k of["rules","set","plan","mine","look"])S[k]=b[k];clearSetup();store();drawAll();$("backup").value="";$("copied").textContent="";
    toast(`Restored. ${extra.length} trades added`,()=>{S=tidy(JSON.parse(old));store();drawAll()})};
  addEventListener("storage",e=>{if(e.key===KEY){const n=load();if(n){S=n;drawAll()}}});
  const look=()=>{if(document.hidden)return;if(expire()){fill();drawRules();show()}if(!M||Date.now()/1000-M.time>=55)scan();else think()};
  setInterval(look,15000);document.addEventListener("visibilitychange",look);scan()}
try{start()}catch(e){$("idea").textContent="The page could not start. Send this to Claude: "+(e&&e.message||e)}
}
