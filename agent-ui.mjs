import {market, compare, run, assess} from './agent-lab.mjs';
import {reviewTrade, currentReview, reviewKey} from './trade-review.mjs';

const get = id=>document.getElementById(id);
const usd = value=>value.toLocaleString('de-AT',{style:'currency',currency:'USD'});
const pct = value=>value.toFixed(2)+' %';
let comparison, session;
const sessionKey='memecoin-paper-session-v1';
try {
  const saved=JSON.parse(localStorage.getItem(sessionKey));
  if (saved?.bars?.length>=25 && ['BTC','ETH','SOL'].includes(saved.coin)) session=saved;
} catch {
  get('paper').textContent='Gespeicherte Sitzung konnte nicht geladen werden.';
}

function list(id, lines) {
  get(id).replaceChildren(...lines.map(line=>{
    const item=document.createElement('li');
    item.textContent=line;
    return item;
  }));
}

function chart(id, series, key) {
  const canvas=get(id), ctx=canvas.getContext('2d');
  const values=series.map(point=>point[key]);
  const low=Math.min(...values), spread=Math.max(...values)-low || 1;
  ctx.clearRect(0,0,canvas.width,canvas.height);
  ctx.beginPath();
  for (const [i,value] of values.entries()) {
    const x=6+i/(values.length-1 || 1)*(canvas.width-12);
    const y=canvas.height-8-(value-low)/spread*(canvas.height-16);
    if (i===0) ctx.moveTo(x,y);
    else ctx.lineTo(x,y);
  }
  ctx.strokeStyle=key==='drawdown'?'#ffabd4':'#d7adff';
  ctx.lineWidth=3;
  ctx.stroke();
  canvas.setAttribute('aria-label',(key==='equity'?'Equity':'Drawdown')+', '+values[0].toFixed(2)+' bis '+values.at(-1).toFixed(2));
}

function renderVariant() {
  const {train,test,windows,costDrag}=comparison.variants[get('variant').selectedIndex];
  chart('equity',test.points,'equity');
  chart('drawdown',test.points,'drawdown');
  const weakSample=test.trades.length<10;
  const performanceGap=train.net>0 && test.net<=0;
  list('audit',[
    'Zeitliche Trennung: 70 % Training, 30 % Test. Signal aus Kerzenschluss, Ausführung frühestens zur nächsten Eröffnung.',
    performanceGap?'Overfitting-Indiz: positives Training, Test fällt auf null oder darunter.':'Kein Vorzeichenwechsel von positivem Training zu negativem Test. Das belegt keine Robustheit.',
    weakSample?'Weniger als 10 geschlossene Test-Trades. Die Stichprobe ist klein.':'Weiter mit zusätzlichen, unberührten Zeiträumen validieren.',
    'Kosten: '+comparison.settings.fee+' bps Gebühr und '+comparison.settings.slippage+' bps Slippage je Seite, '+comparison.settings.funding+' bps Funding je Stunde. Differenz zum Lauf ohne Kosten: '+usd(costDrag)+'.',
    ...windows.map(({from,result})=>'Separates Testfenster ab '+new Date(from).toLocaleString('de-AT')+' · '+usd(result.net)+' · Drawdown '+pct(result.maxDrawdown)+' · '+result.trades.length+' Trades')
  ]);
  get('risk').textContent='Test-Drawdown '+pct(test.maxDrawdown)+' · Einsatz '+comparison.settings.exposure+' % · kein zusätzlicher Hebel. '+(test.maxDrawdown>=10?'Drawdown erreicht die Demo-Prüfschwelle von 10 %. ':'')+'Live-Status: ungeprüft.';
  renderTradeReview();
}

function renderTradeReview() {
  if (!comparison) return null;
  const {coin,bars,settings,variants}=comparison;
  const review=reviewTrade(coin,bars,variants[get('variant').selectedIndex],settings);
  get('review-signal').textContent=coin+' · '+review.signal+' · '+review.strategy;
  list('review-reasons',review.reasons.length?review.reasons:['Die Labor-Prüfpunkte sind erfüllt. Spot-Swap separat prüfen.']);
  get('review-open').disabled=!currentReview(review);
  return review;
}
get('review-open').onclick=()=>{
  const review=renderTradeReview();
  if (!currentReview(review)) return;
  try {
    sessionStorage.setItem(reviewKey,JSON.stringify(review));
    location.assign('./live.html?review=1');
  } catch {
    get('review-signal').textContent='Der Browser konnte den Prüfbericht nicht übergeben.';
  }
};
get('variant').onchange=renderVariant;
get('settings').onsubmit=async event=>{
  event.preventDefault();
  const coin=get('coin').value;
  const settings=Object.fromEntries(['exposure','fee','slippage','funding'].map(key=>[key,get(key).valueAsNumber]));
  const selected=Object.fromEntries(['momentum','volatility'].map(key=>[key,get(key).checked]));
  get('analyze').disabled=true;
  get('arm').disabled=true;
  get('status').textContent='Hyperliquid-Daten werden geladen …';
  try {
    const bars=await market(coin);
    const variants=compare(bars,settings,selected);
    comparison={coin,bars,settings,variants};
    get('results').replaceChildren(...variants.map(({name,train,test})=>{
      const row=document.createElement('tr');
      for (const value of [name,usd(train.net),usd(test.net),pct(test.maxDrawdown),test.trades.length]) {
        const cell=document.createElement('td');
        cell.textContent=value;
        row.append(cell);
      }
      return row;
    }));
    get('variant').replaceChildren(...variants.map(({name})=>new Option(name)));
    get('variant').disabled=false;
    renderVariant();
    get('arm').disabled=Boolean(session);
    get('status').textContent=coin+' · '+bars.length+' abgeschlossene Stundenkerzen';
    try {
      const saved=await fetch('./api/report?coin='+coin,{signal:AbortSignal.timeout(3000)})
        .then(response=>response.ok?response.json():null).catch(()=>null);
      const candle=saved?.coin===coin ? null : (await market(coin,'1d')).at(-1);
      if (!saved && !candle) throw Error('Keine abgeschlossene Tageskerze.');
      const day=candle ? {day:new Date(candle.t).toISOString().slice(0,10),close:candle.c,change:(candle.c/candle.o-1)*100} : saved;
      get('report').textContent=day.day+' UTC · '+coin+' · Schluss '+usd(day.close)+' · Tag '+pct(day.change)+' · Testvarianten: '+variants.map(v=>v.name+' '+usd(v.test.net)).join(' / ');
    } catch (error) {
      get('report').textContent=error.message;
    }
  } catch (error) {
    get('status').textContent='Analyse fehlgeschlagen: '+error.message;
    get('arm').disabled=!comparison || Boolean(session);
  } finally {
    get('analyze').disabled=false;
  }
};

get('news').onclick=async ()=>{
  const coin=get('coin').value;
  get('news').disabled=true;
  get('social-status').textContent='X-Posts und Antworten werden geladen …';
  list('social',[]);
  try {
    const response=await fetch('./api/x?coin='+encodeURIComponent(coin),{signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('X-Zugang fehlt oder meldet HTTP '+response.status+'.');
    const posts=assess(await response.json());
    const totals=Object.groupBy(posts,post=>post.signal);
    get('social-status').textContent=coin+' · '+posts.length+' Posts und Antworten · '+Object.entries(totals).map(([label,rows])=>label+' '+rows.length).join(' · ');
    list('social',posts.map(post=>new Date(post.created_at).toLocaleString('de-AT')+' · '+post.signal+' · '+post.text));
  } catch (error) {
    get('social-status').textContent=error.message;
  } finally {
    get('news').disabled=false;
  }
};

get('arm').onclick=()=>{
  const {coin,bars,settings,variants}=comparison;
  const rules=variants[get('variant').selectedIndex].rules;
  session={coin,bars:bars.slice(-25),settings,rules,armedAt:Date.now()};
  saveSession();
  get('arm').disabled=true;
  get('poll').disabled=false;
  get('stop-paper').disabled=false;
  get('paper').textContent=coin+' · startet bei der ersten vollständig nach Sitzungsstart gebildeten Stundenkerze.';
};

function saveSession() {
  try {
    if (session) localStorage.setItem(sessionKey,JSON.stringify(session));
    else localStorage.removeItem(sessionKey);
  } catch {
    get('status').textContent='Browser-Speicher nicht verfügbar. Änderungen an der Paper-Sitzung konnten nicht gespeichert werden.';
  }
}

async function poll() {
  if (!session || get('poll').disabled) return;
  get('poll').disabled=true;
  get('stop-paper').disabled=true;
  try {
    const latest=await market(session.coin);
    const additions=latest.filter(bar=>bar.t>session.bars.at(-1).t);
    const all=[...session.bars,...additions];
    if (all.some((bar,i)=>i && bar.t-all[i-1].t!==3600000)) throw Error('Kerzenlücke in der Paper-Sitzung.');
    const from=all.findIndex(bar=>bar.t>=session.armedAt);
    const result=from<0?null:run(all,from,all.length,session.rules,session.settings);
    session.bars=all;
    if (additions.length) saveSession();
    get('paper').textContent=session.coin+(result?' · Equity '+usd(1000+result.net)+' · Drawdown '+pct(result.maxDrawdown)+' · '+result.trades.length+' geschlossen · '+(result.qty?'Long':'Flat'):' · warte auf die erste neue Kerze.');
    list('paper-trades',result?.trades.slice(-10).reverse().map(({t,pnl})=>new Date(t).toLocaleString('de-AT')+' · '+usd(pnl)) ?? []);
  } catch (error) {
    get('paper').textContent=error.message;
  } finally {
    get('poll').disabled=false;
    get('stop-paper').disabled=false;
  }
}
get('poll').onclick=poll;
get('stop-paper').onclick=()=>{
  if (!confirm('Paper-Sitzung und gespeicherte Historie beenden?')) return;
  session=undefined;
  saveSession();
  get('poll').disabled=true;
  get('stop-paper').disabled=true;
  get('arm').disabled=!comparison || get('analyze').disabled;
  get('paper').textContent='Sitzung beendet.';
  list('paper-trades',[]);
};
if (session) {
  get('poll').disabled=false;
  get('stop-paper').disabled=false;
  get('paper').textContent=session.coin+' · gespeicherte Sitzung geladen.';
  poll();
}
setInterval(()=>{if (!document.hidden) poll();},60000);
setInterval(renderTradeReview,60000);
document.addEventListener('visibilitychange',()=>{if (!document.hidden) poll();});
