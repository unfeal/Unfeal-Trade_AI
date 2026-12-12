import {market,direction,assess} from './agent-lab.mjs';

const get=id=>document.getElementById(id);
const form=get('live-signal-form');
const marketInput=get('live-signal-market');
const load=get('live-signal-load');
const status=get('live-signal-status');
const results=get('live-signal-results');
const news=get('live-news');
const rows=get('live-news-posts');
const hour=3600000;
const localServer=location.protocol==='http:' && ['localhost:8787','127.0.0.1:8787'].includes(location.host);
const time=new Intl.DateTimeFormat('de-AT',{dateStyle:'short',timeStyle:'short'});
const variants=[
  ['SMA 6/24',{}],
  ['SMA + Momentum',{momentum:true}],
  ['SMA + Volatilitätsfilter',{volatility:true}],
  ['SMA + beide Filter',{momentum:true,volatility:true}]
];
const node=(tag,value)=>{
  const element=document.createElement(tag);
  element.textContent=value;
  return element;
};

async function loadNews(coin) {
  if (!localServer) {
    news.textContent='X-Signale sind in der lokalen Web-App mit Node.js-Server verfügbar.';
    return;
  }
  news.textContent='X-Posts werden abgerufen …';
  try {
    const response=await fetch('./api/x?coin='+encodeURIComponent(coin),{signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error(response.status===503?'X-API-Zugang auf dem Server fehlt.':'X-Daten derzeit nicht verfügbar (HTTP '+response.status+').');
    const raw=await response.json();
    if (!Array.isArray(raw)) throw Error('Ungültige X-Antwort.');
    const now=Date.now();
    const recent=assess(raw.filter(post=>{
      const posted=Date.parse(post?.created_at);
      return typeof post?.text==='string' && posted>=now-6*hour && posted<=now;
    })).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
    const positive=recent.filter(post=>post.signal==='Positiv').length;
    const negative=recent.filter(post=>post.signal==='Negativ').length;
    news.textContent=coin+' · letzte sechs Stunden · '+recent.length+' Posts · '+positive+' positiv · '+negative+' negativ · '+(recent.length-positive-negative)+' neutral oder gemischt.';
    rows.replaceChildren(...recent.slice(0,3).map(post=>{
      const item=node('li',time.format(new Date(post.created_at))+' · '+post.signal+' · ');
      if (/^\d{1,24}$/.test(post.id??'')) {
        const link=node('a',post.text.slice(0,200));
        link.href='https://x.com/i/web/status/'+post.id;
        link.target='_blank';
        link.rel='noopener noreferrer';
        item.append(link);
      } else item.append(post.text.slice(0,200));
      return item;
    }));
  } catch(error){
    news.textContent=error.message;
  }
}
async function loadMarket(coin){
  status.textContent='Hyperliquid-Kerzen werden abgerufen …';
  try {
    const bars=await market(coin,'1h',80);
    if (bars.length<25) throw Error('Zu wenige abgeschlossene Stundenkerzen.');
    const closeAt=bars.at(-1).t+hour;
    const signals=variants.map(([label,rules])=>[label,direction(bars,bars.length-1,rules)?'Long':'Flat']);
    const long=signals.filter(([,signal])=>signal==='Long').length;
    const fresh=Date.now()-closeAt<=2*hour;
    status.textContent=coin+' · letzter Stundenschluss '+time.format(closeAt)+' · '+(fresh?
      long+' von '+signals.length+' Strategien zeigen Long.':'Kursstand veraltet.');
    results.replaceChildren(...signals.map(([label,signal])=>{
      const row=document.createElement('tr');
      const heading=node('th',label);
      heading.scope='row';
      row.append(heading,node('td',fresh?signal:'—'));
      return row;
    }));
  } catch(error){
    status.textContent='Marktdaten nicht verfügbar: '+error.message;
  }
}
form.addEventListener('submit',async event=>{
  event.preventDefault();
  if (load.disabled) return;
  load.disabled=true;
  marketInput.disabled=true;
  rows.replaceChildren();
  results.replaceChildren();
  try {await Promise.all([loadMarket(marketInput.value),loadNews(marketInput.value)]);}
  finally {
    load.disabled=false;
    marketInput.disabled=false;
  }
});
