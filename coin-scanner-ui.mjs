import {scanMarket, scanInterval, validAddress} from './coin-scanner.mjs';
import {solMint} from './phantom-swap.mjs';

const get = id => document.getElementById(id);
const status = get('scanner-status');
const list = get('scanner-results');
const storageKey = 'unfeal-scanner-watch-v1';
let watch = [];
try {
  const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
  if (Array.isArray(saved)) watch = [...new Set(saved.filter(validAddress))].slice(0,10);
} catch {}
let inFlight = false;
let latest;
const usd = new Intl.NumberFormat('de-AT', {style:'currency',currency:'USD',maximumFractionDigits:2});
const price = new Intl.NumberFormat('de-AT', {maximumSignificantDigits:6});
const fixed = new Intl.NumberFormat('de-AT', {maximumFractionDigits:1});

function saveWatch(next) {
  watch = next;
  try { localStorage.setItem(storageKey,JSON.stringify(next)); } catch {}
  if (latest) render(latest);
}
function node(tag,text) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  return element;
}
function render(snapshot) {
  const preferred = snapshot.coins.filter(coin=>watch.includes(coin.address));
  const others = snapshot.coins.filter(coin=>!watch.includes(coin.address) && coin.score >= 3);
  const cards = [...preferred,...others].slice(0,12).map(coin=>{
    const row = node('li');
    const heading = node('strong',coin.symbol + ' · ' + coin.score + '/5 Kriterien');
    const market = node('p','Kurs $' + price.format(coin.price) + ' · Liquidität ' + usd.format(coin.liquidity)
      + ' · 1h ' + (coin.change === null ? '—' : fixed.format(coin.change) + ' %')
      + ' · 1h-Volumen ' + (coin.volume === null ? '—' : usd.format(coin.volume)));
    const why = node('details');
    why.append(node('summary','Bewertung ansehen'),
      node('p','Erfüllt: ' + (coin.passed.join(' · ') || 'keine Kriterien')),
      node('p','Offen oder nicht erfüllt: ' + (coin.missing.join(' · ') || 'keine Kriterien')),
      node('small',coin.address));
    const actions = node('div');
    actions.className = 'swap-actions';
    const track = node('button',watch.includes(coin.address)?'Nicht mehr verfolgen':'Verfolgen');
    track.type = 'button';
    track.onclick = () => {
      if (!watch.includes(coin.address) && watch.length >= 10) {
        status.textContent = 'Deine Watchlist hat 10 Einträge. Entferne zuerst einen Coin.';
        return;
      }
      saveWatch(watch.includes(coin.address)?watch.filter(item=>item!==coin.address):[...watch,coin.address]);
    };
    const prepare = node('button','Für Swap übernehmen');
    prepare.type = 'button';
    prepare.onclick = () => {
      get('sell-mint').value = solMint;
      get('buy-mint').value = coin.address;
      get('buy-mint').dispatchEvent(new Event('input',{bubbles:true}));
      get('buy-mint').focus();
    };
    actions.append(track,prepare);
    const social = snapshot.social?.[coin.address];
    if (social) row.append(heading,market,node('p','X: '+social.count+' Beiträge mit dieser Mint in den letzten 24h'),why,actions);
    else row.append(heading,market,why,actions);
    return row;
  });
  for (const address of watch.filter(item=>!snapshot.coins.some(coin=>coin.address===item))) {
    const row = node('li');
    const remove = node('button','Nicht mehr verfolgen');
    remove.type = 'button';
    remove.onclick = () => saveWatch(watch.filter(item=>item!==address));
    row.append(node('p','Keine aktuellen Kursdaten für ' + address),remove);
    cards.push(row);
  }
  if (!cards.length) cards.push(node('li','Aktuell erfüllt kein gefundener Coin mindestens drei Kriterien.'));
  list.replaceChildren(...cards);
}
async function refresh(manual=false) {
  if (inFlight || (!manual && document.hidden)) return;
  inFlight = true;
  get('scanner-refresh').disabled = true;
  status.textContent = latest ? 'Kurse werden aktualisiert …' : 'Suche Solana-Coins und prüfe Kursdaten …';
  try {
    let snapshot;
    if (location.hostname !== 'appassets.androidplatform.net' && /^https?:$/.test(location.protocol)) {
      try {
        const response = await fetch('./api/scanner?' + new URLSearchParams({watch:watch.join(',')}), {signal:AbortSignal.timeout(4500)});
        if (response.ok && response.headers.get('content-type')?.includes('application/json')) snapshot = await response.json();
      } catch {}
    }
    snapshot ??= await scanMarket({watch});
    if (!Array.isArray(snapshot.coins) || !Number.isFinite(snapshot.at)) throw Error('Ungültige Scanner-Daten.');
    latest = snapshot;
    const time = new Intl.DateTimeFormat('de-AT',{hour:'2-digit',minute:'2-digit'}).format(snapshot.at);
    status.textContent = 'Stand ' + time + ' · ' + snapshot.coins.length + ' Coins geprüft'
      + (Date.now()-snapshot.at > 2*scanInterval ? ' · Daten nicht aktuell' : '')
      + (snapshot.discovery ? '' : ' · Token-Suche vorübergehend ausgefallen')
      + (snapshot.socialState === 'active' ? ' · X-Daten ergänzt, sofern verfügbar' : ' · Kursdaten');
    render(snapshot);
  } catch {
    status.textContent = latest
      ? 'Aktualisierung fehlgeschlagen. Die angezeigten Daten sind vom letzten erfolgreichen Abruf.'
      : 'Kursdaten konnten nicht geladen werden. Prüfe die Internetverbindung.';
  } finally {
    inFlight = false;
    get('scanner-refresh').disabled = false;
  }
}
get('scanner-refresh').onclick = () => void refresh(true);
get('scanner-watch').onsubmit = event => {
  event.preventDefault();
  const input = get('scanner-mint');
  const mint = input.value.trim();
  if (!validAddress(mint)) {
    status.textContent = 'Gib eine gültige Solana-Mint-Adresse ein.';
    return;
  }
  if (watch.includes(mint) || watch.length >= 10) {
    status.textContent = watch.includes(mint) ? 'Dieser Coin ist bereits auf der Watchlist.' : 'Die Watchlist hat 10 Einträge.';
    return;
  }
  saveWatch([...watch,mint]);
  input.value = '';
  void refresh(true);
};
document.addEventListener('visibilitychange',() => {
  if (!document.hidden && (!latest || Date.now()-latest.at >= scanInterval)) void refresh();
});
setInterval(refresh,scanInterval);
void refresh();
