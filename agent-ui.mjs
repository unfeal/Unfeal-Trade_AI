import {market, compare, run, direction} from './agent-lab.mjs';
import {auditStrategy,riskProfile,analyseNews,dailyReport} from './agent-reports.mjs';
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
  const {bars,settings,variants}=comparison;
  const variant=variants[get('variant').selectedIndex];
  const {test,validation,train,windows,costDrag}=variant;
  const audit=auditStrategy(bars,variant,settings);
  const risk=riskProfile(bars,variant,settings,audit);
  chart('equity',test.points,'equity');
  chart('drawdown',test.points,'drawdown');
  const signal=direction(bars,bars.length-1,variant.rules)?'Long':'Flat';
  get('simulation').textContent=comparison.coin+' · '+bars.length+' Stundenkerzen · Signal '+signal+
    ' · Schluss-Test '+usd(test.net)+' · '+test.trades.length+' geschlossene Trades.'+
    (test.qty?' Eine Position ist am Ende zum Schlusskurs bewertet.':'');
  list('audit',[
    'Chronologisch: 60 % Basiszeitraum, 20 % Validierung, 20 % Schluss-Test. Vorauswahl anhand der Validierung.',
    'Look-ahead-Prüfung: '+(audit.chronology?'Signale lagen vor oder zum Fill vor.':'Mindestens ein Fill ist zeitlich auffällig.')+
      ' '+(audit.prefixChecks?'Drei gekürzte Backtests ergaben dieselben historischen Fills und Equity-Werte.':'Kürzungstest auffällig.'),
    'Training '+usd(train.net)+' · Validierung '+usd(validation.net)+' · Schluss-Test '+usd(test.net)+'.',
    'Gebühr '+settings.fee+' bps und Slippage '+settings.slippage+' bps je Seite · Funding '+settings.funding+' bps/Stunde.',
    'Modellkosten ohne Funding '+usd(test.costsPaid)+' · Funding '+usd(test.fundingTotal)+' · Differenz ohne Kosten '+usd(costDrag)+'.',
    ...windows.map(({from,result})=>'Separates Testfenster ab '+new Date(from).toLocaleDateString('de-AT')+' · '+usd(result.net)+' · Drawdown '+pct(result.maxDrawdown)),
    ...(audit.flags.length?audit.flags:['Keine Auffälligkeit bei diesen Prüfungen. Weitere unabhängige Daten bleiben wichtig.'])
  ]);
  get('risk').textContent='Test-Drawdown '+pct(test.maxDrawdown)+' · Einsatz '+settings.exposure+
    ' % · eingestellter Hebel '+risk.leverage.toFixed(1)+'× · maximaler modellierter Portfoliohebel '+test.maxEffectiveLeverage.toFixed(2)+'×.';
  list('risk-alerts',[
    'Kostenstress: doppelte Gebühr und Slippage, höheres Funding · Netto '+usd(risk.stressed.net)+' · Drawdown '+pct(risk.stressed.maxDrawdown)+'.',
    ...(risk.alerts.length?risk.alerts:['Diese Laborkriterien haben kein auffälliges Risikoprofil markiert.'])
  ]);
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
  const settings=Object.fromEntries(['exposure','fee','slippage','funding','leverage'].map(key=>[key,get(key).valueAsNumber]));
  const selected=Object.fromEntries(['momentum','volatility'].map(key=>[key,get(key).checked]));
  get('analyze').disabled=true;
  get('arm').disabled=true;
  get('status').textContent='Hyperliquid-Daten werden geladen …';
  try {
    const bars=await market(coin);
    const variants=compare(bars,settings,selected);
    comparison={coin,bars,settings,variants};
    get('results').replaceChildren(...variants.map(({name,train,validation,test})=>{
      const row=document.createElement('tr');
      for (const value of [name,usd(train.net),usd(validation.net),usd(test.net),pct(test.maxDrawdown),test.trades.length]) {
        const cell=document.createElement('td');
        cell.textContent=value;
        row.append(cell);
      }
      return row;
    }));
    get('variant').replaceChildren(...variants.map(({name})=>new Option(name)));
    get('variant').disabled=false;
    get('variant').selectedIndex=variants.reduce((best,item,index)=>item.validation.net>variants[best].validation.net?index:best,0);
    renderVariant();
    get('arm').disabled=Boolean(session);
    get('status').textContent=coin+' · '+bars.length+' abgeschlossene Stundenkerzen';
    try {
      const saved=await fetch('./api/report?coin='+coin,{signal:AbortSignal.timeout(3000)})
        .then(response=>response.ok?response.json():null).catch(()=>null);
      const candle=saved?.coin===coin ? null : (await market(coin,'1d')).at(-1);
      if (!saved && !candle) throw Error('Keine abgeschlossene Tageskerze.');
      const day=candle ? dailyReport(coin,candle,bars) : saved;
      const range=Number.isFinite(day.low) && Number.isFinite(day.high) ? ' · Tagesspanne '+usd(day.low)+' bis '+usd(day.high) : '';
      const volume=Number.isFinite(day.volume)?' · Volumen '+day.volume.toLocaleString('de-AT')+' '+coin:'';
      get('report').textContent=day.day+' UTC · '+coin+' · Eröffnung '+usd(day.open)+' · Schluss '+usd(day.close)+' · Veränderung '+pct(day.change)+range+volume+
        (day.signal?' · Basissignal '+day.signal:'');
      list('daily-studies',(day.studies??[]).map(study=>study.name+' · Netto '+usd(study.net)+' · Drawdown '+pct(study.drawdown)+' · '+study.trades+' Trades'));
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
  get('news-summary').textContent='Zeitfenster werden abgeglichen …';
  list('social',[]);
  list('news-impact',[]);
  try {
    const response=await fetch('./api/x?coin='+encodeURIComponent(coin),{signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('X-Daten sind nicht erreichbar. Für X ist der konfigurierte Node.js-Server nötig.');
    const raw=await response.json();
    if (!Array.isArray(raw)) throw Error('Der Server hat keine gültigen X-Daten zurückgegeben.');
    const bars=comparison?.coin===coin ? comparison.bars : await market(coin);
    const posts=analyseNews(raw,bars);
    const totals=Object.groupBy(posts,post=>post.signal);
    get('social-status').textContent=coin+' · '+posts.length+' Posts, davon '+posts.filter(post=>post.reply).length+' Antworten · '+
      Object.entries(totals).map(([label,rows])=>label+' '+rows.length).join(' · ');
    list('social',posts.map(post=>new Date(post.created_at).toLocaleString('de-AT')+' · '+(post.reply?'Antwort':'Post')+
      (Number.isFinite(post.likes)?' · '+post.likes+' Likes':'')+' · '+post.text));
    const compared=posts.filter(post=>post.change!==null);
    const directional=compared.filter(post=>['Positiv','Negativ'].includes(post.signal));
    const aligned=directional.filter(post=>post.signal==='Positiv'?post.change>0:post.change<0);
    get('news-summary').textContent=compared.length+' von '+posts.length+' Posts mit vollständigem Kursfenster. '+
      aligned.length+' von '+directional.length+' eindeutigen Schlagwortsignalen passten zur beobachteten Richtung.';
    list('news-impact',posts.map(post=>new Date(post.created_at).toLocaleString('de-AT')+' · '+post.signal+' · '+
      (post.change===null?'vollständiges Kursfenster fehlt':pct(post.change)+' bis zum Ende der nächsten vollen Stunde')));
  } catch (error) {
    get('social-status').textContent=error.message;
    get('news-summary').textContent='Kein gemeinsames Kurs- und X-Signal verfügbar.';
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
