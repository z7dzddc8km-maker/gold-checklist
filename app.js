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
const $=id=>document.getElementById(id);
const OUT={open:"Open",win:"Win",loss:"Loss",even:"Break-even",skip:"Not taken"};
const base=()=>({rules:RULES.map(r=>({...r})),ticks:{},touched:0,draft:{entry:"",stop:"",target:"",lot:"0.01"},set:{cur:"USD",rate:"",size:"100",minR:"1.5",maxLoss:"20",maxDay:"50"},log:[]});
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
  for(const k of SETS)if(k in o(d.set))b.set[k]=str(d.set[k],20);
  if(Array.isArray(d.log))b.log=d.log.filter(t=>t&&t.id&&Number.isFinite(t.t)).map(t=>({id:str(t.id,60),t:t.t,side:t.side==="Sell"?"Sell":"Buy",entry:+t.entry||0,stop:+t.stop||0,target:+t.target||0,lot:+t.lot||0,loss:+t.loss||0,gain:+t.gain||0,r:+t.r||0,cur:str(t.cur,3),missed:Array.isArray(t.missed)?t.missed.map(x=>str(x,120)):[],outcome:t.outcome in OUT?t.outcome:"open",amount:str(t.amount,20),note:str(t.note,5000)}));
  return b}
function write(k,v){try{localStorage.setItem(k,v);return true}catch(e){return false}}
function read(k){try{return localStorage.getItem(k)}catch(e){return null}}
function store(){canSave=write(KEY,JSON.stringify(S));$("warn").hidden=canSave}
function load(){try{const t=read(KEY);return t?tidy(JSON.parse(t)):null}catch(e){return null}}
const keepLive=()=>write(LIVE,JSON.stringify(L));
function expire(){if(S.touched&&Date.now()-S.touched>HOUR){clearSetup();store();return true}return false}
function clearSetup(){S.ticks={};S.touched=0;for(const k of["entry","stop","target"])S.draft[k]=""}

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

function drawVault(lights,go){
  const n=lights.length,dots=lights.map((on,i)=>{const a=-Math.PI/2+i*2*Math.PI/n;
    return `<circle cx="${180+78*Math.cos(a)}" cy="${108+78*Math.sin(a)}" r="${n>12?5:8}" fill="${on?"#ffcf4a":"#0a2329"}" stroke="${on?"#fff3c4":"#5b7f86"}" stroke-width="2.5"/>`}).join("");
  const bar=(x,y)=>`<path d="M${x} ${y}h34l6 15h-46z" fill="#ffcf4a"/><path d="M${x-6} ${y+15}h46v5h-46z" fill="#c98f1f"/><path d="M${x+4} ${y+3}h22" stroke="#fff3c4" stroke-width="2.5"/>`;
  const sp=[0,60,120].map(a=>`<path d="M180 78V138" stroke="#8a5f12" stroke-width="9" stroke-linecap="round" transform="rotate(${a} 180 108)"/>`).join("");
  $("vault").innerHTML=`<path d="M0 0h360v210H0z" fill="#21545b"/><path d="M0 0h70l-18 46 14 58-24 50 12 56H0zM360 0h-64l20 52-16 50 26 54-14 54h48z" fill="#17424a"/><path d="M0 196h360v14H0z" fill="#0f2f36"/>
  <circle cx="180" cy="108" r="100" fill="#0a2329"/><circle cx="180" cy="108" r="90" fill="#4a2f0a"/>${bar(130,150)}${bar(180,150)}${bar(155,128)}${bar(134,106)}${bar(180,106)}${bar(157,84)}
  <g id="door"><circle cx="180" cy="108" r="94" fill="#4f7f88"/><path d="M180 14a94 94 0 0 1 0 188a80 94 0 0 0 0-188z" fill="#3b6770"/><circle cx="180" cy="108" r="60" fill="#2d5660" stroke="#7fb0b7" stroke-width="3"/>${dots}<g id="wheel">${sp}<circle cx="180" cy="108" r="30" fill="none" stroke="#ffcf4a" stroke-width="7"/><circle cx="180" cy="108" r="11" fill="#ffcf4a"/></g></g>`}

let lit="";
function show(){
  const c=calc(),left=S.rules.filter(r=>!done(r,c)),go=S.rules.length>0&&!left.length;
  $("word").textContent=go?"TRADE":"NO TRADE";$("verdict").className=go?"go":"";$("vault").setAttribute("class",go?"go":"");
  $("why").textContent=go?`All ${S.rules.length} rules pass. This is not a promise to win.`:`${S.rules.length-left.length} of ${S.rules.length} unlocked. Next: ${left[0].text}`;
  const lights=S.rules.map(r=>done(r,c)),key=lights.join();if(key!==lit){lit=key;const first=!$("door");if(first)drawVault(lights,go);
    else{const dots=$("door").querySelectorAll("circle[stroke-width='2.5']");if(dots.length!==lights.length)drawVault(lights,go);else dots.forEach((d,i)=>{d.setAttribute("fill",lights[i]?"#ffcf4a":"#0a2329");d.setAttribute("stroke",lights[i]?"#fff3c4":"#5b7f86")})}}
  for(const r of S.rules){const box=$("tick-"+r.id);if(!box)continue;box.checked=done(r,c);
    if(r.auto)$("hint-"+r.id).textContent=`At least ${S.set.minR||"?"}x the risk. `+(c.r?`Now ${c.r.toFixed(2)}x`:"Fills in from the risk box")}
  $("loss").textContent=c.ok?money(c.loss,c.cur):"–";$("gain").textContent=c.ok?money(c.gain,c.cur):"–";$("calcNote").textContent=c.note;
  $("save").disabled=!c.ok;$("save").textContent=go||!c.ok?"Save to journal":"Save as not taken";
  const cur=S.set.cur.toUpperCase();$("rateBox").hidden=cur==="USD";$("rateLabel").textContent=`1 USD in ${cur||"your currency"}`;
  return{c,go,left}}
function drawRules(){
  put($("rules"),...S.rules.map(r=>{const box=h("input",{type:"checkbox",id:"tick-"+r.id,disabled:!!r.auto});
    box.onchange=()=>{S.ticks[r.id]=box.checked;touch()};
    return h("label",{className:"rule"},box,h("span",{},h("b",{textContent:r.text}),h("small",{id:"hint-"+r.id,textContent:r.hint||""})))}));
  put($("ruleEdit"),...S.rules.map(r=>{const inp=h("input",{value:r.text,maxLength:120,ariaLabel:"Rule"});
    inp.onchange=()=>{const v=inp.value.trim();if(!v){inp.value=r.text;return}r.text=v;store();drawRules();show()};
    const del=h("button",{type:"button",textContent:"Remove",disabled:S.rules.length<2});del.setAttribute("aria-label","Remove "+r.text);
    del.onclick=()=>{const at=S.rules.indexOf(r);S.rules.splice(at,1);store();drawRules();show();toast("Rule removed",()=>{S.rules.splice(at,0,r);store();drawRules();show()})};
    return h("div",{className:"edit"},inp,del)}))}
function touch(){S.touched=Date.now();store();show()}
function fill(){for(const k of PRICES)$(k).value=S.draft[k];for(const k of SETS)$(k).value=S.set[k]}

/* ---------- journal ---------- */
const sign=t=>t.outcome==="win"?1:t.outcome==="loss"?-1:0,amount=t=>{const n=num(t.amount);return n>=0?n:0},result=t=>sign(t)*amount(t);
function head(t){const v=result(t),closed=sign(t)!==0;
  return[h("span",{},`${t.side} ${t.lot} at ${plain(t.entry)}`,h("small",{textContent:new Date(t.t).toLocaleString([],{dateStyle:"medium",timeStyle:"short"})})),
    h("span",{className:v>0?"gain":v<0?"loss":""},closed?(v>0?"+":"")+money(v,t.cur):OUT[t.outcome],h("small",{textContent:closed?OUT[t.outcome]:t.r.toFixed(2)+"x reward"}))]}
function stats(){
  const c=S.log.filter(t=>["win","loss","even"].includes(t.outcome)),sums={};for(const t of c)sums[t.cur]=(sums[t.cur]||0)+result(t);
  $("sCount").textContent=c.length;$("sWon").textContent=c.length?Math.round(100*c.filter(t=>t.outcome==="win").length/c.length)+"%":"–";
  $("sNet").textContent=Object.entries(sums).map(([k,v])=>money(v,k)).join(", ")||"–";
  const x=Brain.score(S.log);$("level").textContent=x.level;$("streak").textContent=x.streak;$("xpText").textContent=`Level ${x.level}, ${x.left} XP to the next`;$("xpBar").style.width=100*x.part+"%";
  return x}
function drawLog(openId){
  stats();
  if(!S.log.length){put($("list"),h("p",{className:"hint",textContent:"No trades yet. Save one from the Vault."}));return}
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
      h("p",{textContent:t.missed.length?"Rules not met: "+t.missed.join(", "):"All rules met."}),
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

/* ---------- the team ---------- */
const FACE={scout:["#7fd1c7","<path d='M12 26h28' stroke='#17343a' stroke-width='4'/><circle cx='18' cy='26' r='7' fill='#fff' stroke='#17343a' stroke-width='3'/><circle cx='34' cy='26' r='7' fill='#fff' stroke='#17343a' stroke-width='3'/>"],
 research:["#f3a77c","<circle cx='18' cy='25' r='6' fill='#fff' stroke='#17343a' stroke-width='2.5'/><circle cx='34' cy='25' r='6' fill='#fff' stroke='#17343a' stroke-width='2.5'/><circle cx='18' cy='25' r='2' fill='#17343a'/><circle cx='34' cy='25' r='2' fill='#17343a'/><path d='M8 13L26 5l18 8-18 7z' fill='#17343a'/>"],
 checker:["#c9b4f2","<circle cx='18' cy='24' r='2.5' fill='#17343a'/><circle cx='33' cy='24' r='9' fill='#e9fbff' stroke='#17343a' stroke-width='3'/><path d='M39 31l7 8' stroke='#17343a' stroke-width='4' stroke-linecap='round'/>"],
 judge:["#f5e3c0","<path d='M7 34V18a19 14 0 0 1 38 0v16h-7V20H14v14z' fill='#fff' stroke='#8a9ea1' stroke-width='2'/><circle cx='20' cy='26' r='2.5' fill='#17343a'/><circle cx='32' cy='26' r='2.5' fill='#17343a'/>"],
 guard:["#9db4be","<path d='M9 21a17 15 0 0 1 34 0v5H9z' fill='#ffcf4a' stroke='#8a5f12' stroke-width='2'/><circle cx='20' cy='31' r='2.5' fill='#17343a'/><circle cx='32' cy='31' r='2.5' fill='#17343a'/>"]};
function face(k){const e=document.createElement("div");e.innerHTML=`<svg viewBox="0 0 52 52" aria-hidden="true"><circle cx="26" cy="26" r="24" fill="${FACE[k][0]}"/>${FACE[k][1]}<path d="M20 39q6 4 12 0" stroke="#17343a" stroke-width="3" fill="none" stroke-linecap="round"/></svg>`;return e.firstChild}
function mate(k,name,state,text,items){
  const cls=state==="Yes"||state==="Done"?"gain":state==="No"||state==="Failed"?"loss":"",box=h("div",{},h("span",{className:"tag "+cls,textContent:state}),h("b",{textContent:name}),h("p",{textContent:text}));
  if(items&&items.length)box.append(h("ul",{},...items));return h("div",{className:"mate"},face(k),box)}
function link(url,text){return /^https:\/\//.test(url)?h("a",{href:url,target:"_blank",rel:"noopener noreferrer",textContent:text}):""}

let idea=null,working="",researchError="";
function freshResearch(now){return L.research&&now-L.research.time<Brain.RULES.researchMin*60?L.research:null}
function think(){ /* turns the latest scan and research into the team's answers; one failure means no idea */
  const now=Date.now()/1000,R=freshResearch(now),self=L.selfNews&&Date.now()-L.selfNews<HOUR,team=[];
  $("selfNews").checked=!!self;idea=null;
  const gap=L.offset&&Date.now()-L.offset.at<HOUR?L.offset.gap:0,p=x=>plain(x+gap);
  let headline,x=null,steps=[];
  if(!M){headline=feedError?"I can't get the gold price right now.":"Tap Scan to look at gold.";team.push(mate("scout","Chart scout",feedError?"Failed":"Waiting",feedError||"No scan yet."))}
  else if(now-M.time>150){headline="The scan is old. Tap Scan again.";team.push(mate("scout","Chart scout","Waiting","My last scan is out of date."))}
  else{
    const v=Brain.findIdea(M.h1,M.m5,M.m1),t=v.trend;x=v.setup;
    steps.push(t.way==="none"?`Trend: not clear. Price is ${p(t.last)}, the 50-hour average ${p(t.fast)} and the 200-hour ${p(t.slow)}.`:`Trend: ${t.way}. Price ${p(t.last)} is ${t.way==="up"?"above":"below"} its 50-hour average (${p(t.fast)}), and that is ${t.way==="up"?"above":"below"} the 200-hour one (${p(t.slow)}).`);
    if(t.way!=="none"){const word=t.way==="up"?"low":"high";
      steps.push(x?`Sweep: price broke the ${word} at ${p(x.level)}, then closed back. That often traps traders on the wrong side.`:v.sweep?`Sweep: the ${word} at ${p(v.sweep.level)} was swept.`:v.levels.length?`Sweep: waiting for price to break a recent ${word}: ${v.levels.map(p).join(", ")}.`:`Sweep: no clear ${word} to watch yet.`);
      if(x)steps.push(`Confirmation: a 1-minute candle closed at ${p(x.entry)}, past the sweep candle.`,`Stop: ${p(x.stop)}, just beyond the sweep. If price gets there, the idea is wrong.`);
      else if(v.sweep)steps.push("Confirmation: no fresh one. Wait.")}
    headline=t.way==="none"?"No idea. The trend is not clear.":x?`${x.side==="buy"?"Buy":"Sell"} idea found.`:`Trend is ${t.way}. Waiting for a ${v.sweep?"fresh confirmation":"sweep"}.`;
    team.push(mate("scout","Chart scout",x?"Yes":"Waiting",x?"I found a setup.":"No setup yet.",steps.map(s=>h("li",{textContent:s}))))}

  /* research */
  if(working)team.push(mate("research","Researcher","Working",working));
  else if(R){
    team.push(mate("research","Researcher","Done",`Checked at ${time(R.time)}. Confirmed news pushes gold: ${R.bias==="neutral"?"no clear way":R.bias}.`,R.claims.map(c=>h("li",{},h("b",{textContent:`${c.direction==="up"?"Up":c.direction==="down"?"Down":"Neutral"}: `}),`${c.claim} ${c.reason} `,link(c.source_url,"Source")))));
    team.push(mate("checker","Fact checker",R.confirmed?"Done":"No",`${R.confirmed} of ${R.claims.length} confirmed by a second website.`,[...R.claims.filter(c=>!c.ok).map(c=>h("li",{textContent:`Rejected: ${c.claim} (${c.why})`})),...R.events.map(e=>h("li",{textContent:`Big news at ${time(e.time)}: ${e.title}`}))]))}
  else team.push(mate("research","Researcher",researchError?"Failed":"Waiting",researchError||(L.research?"My report is over 90 minutes old. Ask me again.":"Ask me to read the news and explain what is moving gold.")));

  /* judges */
  let ok=false;
  if(x){
    let j=Brain.judge(x,M.price,R,now);
    if(j.ok&&Brain.weekend(new Date()))j={ok:false,why:"The gold market is closed for the weekend."};
    if(j.ok&&!self&&!(R&&R.confirmed))j={ok:false,why:"The news is not checked. Ask the researcher, or check it yourself and tick the box below."};
    if(j.ok&&!R)j.why="The idea follows all five steps. You checked the news yourself.";
    const a=account(),risk=Math.abs(M.price-x.stop)*num(S.draft.lot)*a.size*a.rate;
    const g=Brain.guard(risk,S.log.map(t=>({t:t.t,outcome:t.outcome,value:amount(t)})),{trade:num(S.set.maxLoss),day:num(S.set.maxDay)},now);
    team.push(mate("judge","Judge",j.ok?"Yes":"No",j.why),mate("guard","Risk guard",g.ok?"Yes":"No",g.why+(risk>0?` Risk here is ${money(risk,a.cur)}.`:"")));
    ok=j.ok&&g.ok;
    if(ok){const s=x.side==="buy"?1:-1,risk=Math.abs(M.price-x.stop);
      idea={side:x.side,entry:M.price,stop:x.stop,target:M.price+s*Brain.RULES.targetR*risk};
      headline=`${s>0?"BUY":"SELL"} idea. The whole team says yes.`;
      $("iEntry").textContent=p(idea.entry);$("iStop").textContent=p(idea.stop);$("iTarget").textContent=p(idea.target);
      const reasons=steps.concat(`Target: ${p(idea.target)}, twice the risk.`,R?R.claims.filter(c=>c.ok).map(c=>`News (${c.direction}): ${c.claim} ${c.reason}`):[]);
      put($("whyList"),...reasons.map(r=>h("li",{textContent:r})))}
    else headline=`${x.side==="buy"?"Buy":"Sell"} setup seen, but the team says no: ${j.ok?g.why:j.why}`}
  else team.push(mate("judge","Judge","Waiting","Nothing to judge yet."),mate("guard","Risk guard","Waiting","Nothing to check yet."));
  $("idea").textContent=headline;$("levels").hidden=!idea;$("use").disabled=!idea||!(num($("mt5").value)>0);
  $("feed").textContent=M?`${M.name} ${plain(M.price)} at ${time(M.time)}. Scans every minute while this is open.`:"";
  put($("team"),...team);
  $("ask").disabled=!!working;$("ask").textContent=working?"Researcher is working...":"Ask the researcher";
  $("askNote").textContent=read(KEYBOX)?"Each tap costs money on your Claude account.":"Needs a Claude key. Add it in Setup, or check the news yourself below."}
function useIdea(){
  const price=num($("mt5").value);if(!idea||!M)return;
  const gap=price-M.price;
  if(!(price>0)||Math.abs(gap)>M.price*.02){toast("That price is too far from gold. Check it.");return}
  L.offset={gap,at:Date.now()};keepLive();
  S.draft.entry=plain(price);S.draft.stop=plain(idea.stop+gap);S.draft.target=plain(idea.target+gap);
  S.ticks={};for(const id of["trend","sweep","confirm","stop"])if(S.rules.some(r=>r.id===id))S.ticks[id]=true;
  $("mt5").value="";fill();touch();think();const own=S.rules.filter(r=>!done(r,calc()));
  toast(own.length?"Loaded. Now tick your own rules":"Loaded. Check it on your chart first");$("rules").scrollIntoView({block:"center"})}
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
function tab(t){for(const x of["vault","chart","journal","setup"])$("tab-"+x).hidden=x!==t;
  document.querySelectorAll("#nav button").forEach(b=>b.dataset.t===t?b.setAttribute("aria-current","page"):b.removeAttribute("aria-current"));
  if(t==="chart"&&!$("tv").firstChild)chart(frame);scrollTo(0,0)}
function drawAll(){fill();drawRules();drawLog();show();think()}
function keyNote(){$("keyNote").textContent=read(KEYBOX)?"A key is saved on this phone. It is not in your backup.":"No key saved."}

function start(){
  S=load()||base();
  try{const l=JSON.parse(read(LIVE));if(l&&typeof l=="object")L=Object.assign(L,l)}catch(e){}
  if(L.research&&!(Array.isArray(L.research.claims)&&Array.isArray(L.research.events)))L.research=null;
  expire();store();drawAll();keyNote();tab("vault");
  try{navigator.storage.persist().catch(()=>{})}catch(e){}
  document.querySelectorAll("#nav button").forEach(b=>b.onclick=()=>tab(b.dataset.t));
  document.querySelectorAll("#frames button").forEach(b=>b.onclick=()=>chart(b.dataset.i));
  $("toast").lastChild.onclick=()=>{$("toast").hidden=true;if(undo)undo();undo=null};
  for(const k of PRICES)$(k).oninput=()=>{S.draft[k]=$(k).value;touch();if(k==="lot")think()};
  for(const k of SETS)$(k).oninput=()=>{S.set[k]=$(k).value.trim();store();show();think()};
  $("scan").onclick=scan;$("use").onclick=useIdea;$("ask").onclick=askResearch;
  $("mt5").oninput=()=>{$("use").disabled=!idea||!(num($("mt5").value)>0)};
  $("selfNews").onchange=()=>{L.selfNews=$("selfNews").checked?Date.now():0;keepLive();think()};
  $("keySave").onclick=()=>{const v=$("key").value.trim();if(!/^sk-ant-/.test(v)){toast("A Claude key starts with sk-ant-");return}toast(write(KEYBOX,v)?"Key saved on this phone":"This browser can't save it");$("key").value="";keyNote();think()};
  $("keyDrop").onclick=()=>{try{localStorage.removeItem(KEYBOX)}catch(e){}$("key").value="";keyNote();think();toast("Key removed")};
  $("fresh").onclick=()=>{const old=JSON.stringify([S.ticks,S.draft,S.touched]);clearSetup();store();fill();show();toast("Ready for a new setup",()=>{[S.ticks,S.draft,S.touched]=JSON.parse(old);store();fill();show()})};
  $("addForm").onsubmit=e=>{e.preventDefault();const text=$("newRule").value.trim();if(!text)return;S.rules.push({id:"r"+Date.now().toString(36),text,hint:""});$("newRule").value="";store();drawRules();show()};
  $("save").onclick=()=>{
    if(expire()){drawAll();toast("That setup was over an hour old and was cleared");return}
    const{c,go,left}=show();if(!c.ok)return;const was=Brain.score(S.log);
    S.log.push({id:Date.now().toString(36)+Math.random().toString(36).slice(2,6),t:Date.now(),side:c.side,entry:c.e,stop:c.s,target:c.t,lot:c.l,loss:c.loss,gain:c.gain,r:c.r,cur:c.cur,missed:left.map(r=>r.text),outcome:go?"open":"skip",amount:"",note:""});
    clearSetup();store();fill();show();drawLog(S.log[S.log.length-1].id);think();tab("journal");
    const now=Brain.score(S.log),got=now.xp-was.xp;
    toast(!canSave?"Added, but this browser can't keep it":now.level>was.level?`Level ${now.level}!`:got?`${go?"Rules followed":"Good call walking away"}. +${got} XP`:"Saved. XP is done for today")};
  $("copy").onclick=async()=>{const text=JSON.stringify(S);$("backup").value=text;
    try{await navigator.clipboard.writeText(text);$("copied").textContent="Copied. Paste it into your notes."}catch(e){$("backup").select();$("copied").textContent="Copy the selected text below."}};
  $("restore").onclick=()=>{let raw;try{raw=JSON.parse($("backup").value)}catch(e){raw=null}
    if(!raw||!Array.isArray(raw.log)||!Array.isArray(raw.rules)){$("copied").textContent="That is not a backup from this page. Nothing changed.";return}
    const b=tidy(raw),have=new Set(S.log.map(t=>t.id)),extra=b.log.filter(t=>!have.has(t.id)),old=JSON.stringify(S);
    S.log.push(...extra);S.rules=b.rules;S.set=b.set;S.ticks={};store();drawAll();$("backup").value="";$("copied").textContent="";
    toast(`Restored. ${extra.length} trades added`,()=>{S=tidy(JSON.parse(old));store();drawAll()})};
  addEventListener("storage",e=>{if(e.key===KEY){const n=load();if(n){S=n;drawAll()}}});
  const look=()=>{if(document.hidden)return;if(expire()){fill();show()}if(!M||Date.now()/1000-M.time>=55)scan();else think()};
  setInterval(look,15000);document.addEventListener("visibilitychange",look);scan()}
try{start()}catch(e){$("why").textContent="The page could not start. Send this to Claude: "+(e&&e.message||e)}
}
