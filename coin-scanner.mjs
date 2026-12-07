const dex = 'https://api.dexscreener.com';
export const scanInterval = 120000;
export const validAddress = value => typeof value === 'string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value);
const round = value => Math.round(value * 100) / 100;
const metric = value => typeof value === 'number' && Number.isFinite(value) ? value : null;

export async function scanMarket({watch = [], request = globalThis.fetch} = {}) {
  const watched = [...new Set(watch.filter(validAddress))].slice(0, 10);
  async function json(path) {
    const response = await request(dex + path, {signal: AbortSignal.timeout(10000), redirect: 'error'});
    if (!response.ok) throw Error('DEX Screener meldet HTTP ' + response.status);
    const data = await response.json();
    if (!Array.isArray(data)) throw Error('Unerwartete Antwort von DEX Screener.');
    return data;
  }
  let discovery = true;
  const profiles = await json('/token-profiles/latest/v1').catch(error => {
    if (!watched.length) throw error;
    discovery = false;
    return [];
  });
  const addresses = [...new Set([...watched, ...profiles.filter(row => row?.chainId === 'solana' &&
    validAddress(row.tokenAddress)).map(row => row.tokenAddress)])].slice(0, 30);
  const known = new Set(addresses);
  const pairs = addresses.length ? await json('/tokens/v1/solana/' + addresses.join(',')) : [];
  const best = new Map();
  for (const pair of pairs) {
    const address = pair?.baseToken?.address;
    if (pair?.chainId !== 'solana' || !known.has(address) || !validAddress(pair.pairAddress)) continue;
    const liquidity = metric(pair.liquidity?.usd);
    const price = typeof pair.priceUsd === 'string' ? Number(pair.priceUsd) : null;
    if (liquidity === null || liquidity <= 0 || !Number.isFinite(price) || price <= 0) continue;
    if ((best.get(address)?.liquidity ?? 0) >= liquidity) continue;
    const change = metric(pair.priceChange?.h1);
    const volume = metric(pair.volume?.h1);
    const buys = metric(pair.txns?.h1?.buys);
    const sells = metric(pair.txns?.h1?.sells);
    const ageHours = Number.isFinite(pair.pairCreatedAt) && pair.pairCreatedAt > 0 && pair.pairCreatedAt <= Date.now()
      ? (Date.now() - pair.pairCreatedAt) / 3600000 : null;
    const checks = [
      ['Liquidität ab 50.000 USD', liquidity >= 50000],
      ['1h-Volumen ab 10.000 USD', volume !== null && volume >= 10000],
      ['Mindestens 30 Swaps in 1h', buys !== null && sells !== null && buys + sells >= 30 && buys > 0 && sells > 0],
      ['1h-Kursänderung zwischen +2 % und +25 %', change !== null && change >= 2 && change <= 25],
      ['Pool mindestens 24 Stunden alt', ageHours !== null && ageHours >= 24]
    ];
    const passed = checks.filter(([,ok])=>ok).map(([label])=>label);
    const missing = checks.filter(([,ok])=>!ok).map(([label])=>label);
    best.set(address,{
      address, pair:pair.pairAddress, liquidity, volume, change, price, buys, sells, watched:watched.includes(address),
      symbol:typeof pair.baseToken.symbol === 'string' ? pair.baseToken.symbol.slice(0,18) : address.slice(0,8),
      ageHours:ageHours === null ? null : round(ageHours), passed, missing, score:passed.length
    });
  }
  const coins = [...best.values()].sort((a,b)=>b.score-a.score || b.liquidity-a.liquidity);
  return {at:Date.now(), discovery, coins, missingWatch:watched.filter(address=>!best.has(address))};
}
