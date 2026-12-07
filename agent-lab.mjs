const HOUR = 3600000;

export function candles(rows, coin, now = Date.now(), period = HOUR) {
  if (!Array.isArray(rows)) throw Error('Ungültige Marktdaten.');
  const clean = new Map();
  for (const row of rows) {
    const {t,T,o,c,s} = row;
    if (s !== coin || !Number.isSafeInteger(t) || T !== t+period-1 || T >= now) continue;
    if (!(Number(o)>0 && Number(c)>0 && Number.isFinite(Number(o)) && Number.isFinite(Number(c)))) continue;
    clean.set(t,{t,o:Number(o),c:Number(c)});
  }
  const result = [...clean.values()].sort((a,b)=>a.t-b.t);
  if (result.some((bar,i)=>i && bar.t-result[i-1].t!==period)) throw Error('Die Kerzenreihe hat Lücken.');
  return result;
}

export async function market(coin, interval = '1h') {
  const endTime = Date.now();
  const period = interval==='1d' ? 24*HOUR : HOUR;
  const response = await fetch('https://api.hyperliquid.xyz/info',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:'candleSnapshot',req:{coin,interval,startTime:endTime-(interval==='1d'?4:480)*period,endTime}}),
    signal:AbortSignal.timeout(12000)
  });
  if (!response.ok) throw Error('Hyperliquid meldet HTTP '+response.status+'.');
  return candles(await response.json(),coin,endTime,period);
}

export function direction(bars, i, rules) {
  if (i<24) return false;
  const mean = n => bars.slice(i-n+1,i+1).reduce((sum,bar)=>sum+bar.c,0)/n;
  return mean(6)>mean(24) &&
    (!rules.momentum || bars[i].c>bars[i-6].c) &&
    (!rules.volatility || Math.abs(bars[i].c/bars[i-1].c-1)<0.02);
}

export function run(bars, from, to, rules, settings) {
  const cost = (settings.fee+settings.slippage)/10000;
  let cash=1000, qty=0, peak=cash, maxDrawdown=0, entry=0, fundingPaid=0;
  const points=[], trades=[];
  for (let i=from;i<to;i++) {
    const {o,c,t}=bars[i];
    const long=direction(bars,i-1,rules);
    if (long && !qty && cash>0) {
      entry=cash*settings.exposure/100;
      qty=entry/(1+cost)/o;
      cash-=entry;
      fundingPaid=0;
    } else if (!long && qty) {
      const proceeds=qty*o*(1-cost);
      cash+=proceeds;
      trades.push({t,pnl:proceeds-entry-fundingPaid});
      qty=0;
    }
    const funding=qty*c*(settings.funding ?? 0)/10000;
    cash-=funding;
    fundingPaid+=funding;
    const equity=cash+qty*c*(1-cost);
    peak=Math.max(peak,equity);
    const drawdown=(peak-equity)/peak*100;
    maxDrawdown=Math.max(maxDrawdown,drawdown);
    points.push({t,equity,drawdown});
  }
  return {points,trades,maxDrawdown,net:(points.at(-1)?.equity ?? 1000)-1000,qty};
}

export function compare(bars, settings, selected = {momentum:true,volatility:true}) {
  if (bars.length<100) throw Error('Mindestens 100 abgeschlossene Stundenkerzen erforderlich.');
  const split=Math.floor(bars.length*0.7);
  const variants=[['Basis: SMA 6/24',{}]];
  if (selected.momentum) variants.push(['+ Momentum',{momentum:true}]);
  if (selected.volatility) variants.push(['+ Volatilitätsfilter',{volatility:true}]);
  if (selected.momentum && selected.volatility) variants.push(['+ Beide Filter',selected]);
  return variants.map(([name,rules])=>{
    const train=run(bars,25,split,rules,settings);
    const test=run(bars,split,bars.length,rules,settings);
    const gross=run(bars,split,bars.length,rules,{...settings,fee:0,slippage:0,funding:0});
    const mid=Math.floor((split+bars.length)/2);
    const windows=[[split,mid],[mid,bars.length]].map(([from,to])=>({
      from:bars[from].t,result:run(bars,from,to,rules,settings)
    }));
    return {name,rules,train,test,windows,costDrag:gross.net-test.net};
  });
}

const words = {
  positive:/\b(bullish|breakout|approved|approval|adoption|upgrade|rally|hausse|zulassung)\b/i,
  negative:/\b(bearish|exploit|hacked|hack|outage|lawsuit|dump|crash|ban|ausfall)\b/i
};
export function assess(posts) {
  return posts.map(post=>{
    const positive=words.positive.test(post.text);
    const negative=words.negative.test(post.text);
    return {...post,signal:positive===negative?(positive?'Gemischt':'Neutral'):positive?'Positiv':'Negativ'};
  });
}
