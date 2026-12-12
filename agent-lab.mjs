const HOUR = 3600000;

export function candles(rows, coin, now = Date.now(), period = HOUR) {
  if (!Array.isArray(rows)) throw Error('Ungültige Marktdaten.');
  const clean = new Map();
  for (const row of rows) {
    const {t,T,o,c,s,h,l,v} = row;
    if (s !== coin || !Number.isSafeInteger(t) || T !== t+period-1 || T >= now) continue;
    if (!(Number(o)>0 && Number(c)>0 && Number.isFinite(Number(o)) && Number.isFinite(Number(c)))) continue;
    const high=Number(h),low=Number(l),volume=Number(v);
    clean.set(t,{t,o:Number(o),c:Number(c),
      h:Number.isFinite(high) && high>=Math.max(Number(o),Number(c)) ? high:null,
      l:Number.isFinite(low) && low>0 && low<=Math.min(Number(o),Number(c)) ? low:null,
      v:Number.isFinite(volume) && volume>=0 ? volume:null});
  }
  const result = [...clean.values()].sort((a,b)=>a.t-b.t);
  if (result.some((bar,i)=>i && bar.t-result[i-1].t!==period)) throw Error('Die Kerzenreihe hat Lücken.');
  return result;
}

export async function market(coin, interval = '1h', count = interval==='1d'?8:1440) {
  const endTime = Date.now();
  const period = interval==='1d' ? 24*HOUR : HOUR;
  const response = await fetch('https://api.hyperliquid.xyz/info',{
    method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({type:'candleSnapshot',req:{coin,interval,startTime:endTime-count*period,endTime}}),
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
  const {exposure,fee,slippage,funding=0,leverage=1}=settings;
  if (!Number.isFinite(exposure) || exposure<=0 || exposure>100 ||
      !Number.isFinite(leverage) || leverage<1 || leverage>5 ||
      !Number.isFinite(fee) || fee<0 || fee>1000 ||
      !Number.isFinite(slippage) || slippage<0 || slippage>1000 ||
      !Number.isFinite(funding) || Math.abs(funding)>100) throw Error('Ungültige Simulationsparameter.');
  const cost=(fee+slippage)/10000;
  let cash=1000,qty=0,peak=cash,maxDrawdown=0,entry=0,margin=0,entryFee=0,fundingPaid=0;
  let costsPaid=0,fundingTotal=0,exposedBars=0,maxEffectiveLeverage=0,underwater=false,opened;
  const points=[], trades=[];
  const fills=[];
  for (let i=from;i<to;i++) {
    const {o,c,t}=bars[i];
    const long=!underwater && direction(bars,i-1,rules);
    if (long && !qty && cash>0) {
      const notional=cash*exposure/100*leverage/(1+cost*leverage);
      margin=notional/leverage;
      entryFee=notional*cost;
      entry=o;
      qty=notional/o;
      cash-=margin+entryFee;
      costsPaid+=entryFee;
      fundingPaid=0;
      opened=t;
      fills.push({side:'Long',t,signalAt:bars[i-1].t+HOUR,price:o});
    } else if (!long && qty) {
      const exitFee=qty*o*cost;
      const pnl=qty*(o-entry)-entryFee-exitFee-fundingPaid;
      cash+=margin+qty*(o-entry)-exitFee;
      costsPaid+=exitFee;
      trades.push({t,opened,pnl});
      fills.push({side:'Flat',t,signalAt:bars[i-1].t+HOUR,price:o});
      qty=0;
    }
    const hourlyFunding=qty*c*funding/10000;
    cash-=hourlyFunding;
    fundingPaid+=hourlyFunding;
    fundingTotal+=hourlyFunding;
    const equity=cash+(qty ? margin+qty*(c-entry)-qty*c*cost : 0);
    if (qty) {
      exposedBars++;
      if (equity>0) maxEffectiveLeverage=Math.max(maxEffectiveLeverage,qty*c/equity);
      if (equity<=0) underwater=true;
    }
    peak=Math.max(peak,equity);
    const drawdown=(peak-equity)/peak*100;
    maxDrawdown=Math.max(maxDrawdown,drawdown);
    points.push({t,equity,drawdown});
  }
  return {points,trades,fills,maxDrawdown,net:(points.at(-1)?.equity ?? 1000)-1000,qty,
    costsPaid,fundingTotal,exposedBars,maxEffectiveLeverage,underwater};
}

export function compare(bars, settings, selected = {momentum:true,volatility:true}) {
  if (bars.length<100) throw Error('Mindestens 100 abgeschlossene Stundenkerzen erforderlich.');
  const validationStart=Math.floor(bars.length*0.6);
  const testStart=Math.floor(bars.length*0.8);
  const variants=[['Basis: SMA 6/24',{}]];
  if (selected.momentum) variants.push(['+ Momentum',{momentum:true}]);
  if (selected.volatility) variants.push(['+ Volatilitätsfilter',{volatility:true}]);
  if (selected.momentum && selected.volatility) variants.push(['+ Beide Filter',selected]);
  return variants.map(([name,rules])=>{
    const train=run(bars,25,validationStart,rules,settings);
    const validation=run(bars,validationStart,testStart,rules,settings);
    const test=run(bars,testStart,bars.length,rules,settings);
    const gross=run(bars,testStart,bars.length,rules,{...settings,fee:0,slippage:0,funding:0});
    const mid=Math.floor((testStart+bars.length)/2);
    const windows=[[testStart,mid],[mid,bars.length]].map(([from,to])=>({
      from:bars[from].t,result:run(bars,from,to,rules,settings)
    }));
    return {name,rules,train,validation,test,testStart,windows,costDrag:gross.net-test.net};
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
