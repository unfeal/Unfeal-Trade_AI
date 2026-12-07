import {assess,compare,direction,run} from './agent-lab.mjs';

const HOUR=3600000;
const DAY=24*HOUR;

export function auditStrategy(bars,variant,settings) {
  const {testStart,test,train,validation,windows}=variant;
  const samples=[testStart,Math.floor((testStart+bars.length)/2),bars.length-1];
  const prefixChecks=samples.every(end=>{
    const truncated=run(bars.slice(0,end+1),testStart,end+1,variant.rules,settings);
    return JSON.stringify(truncated.points)===JSON.stringify(test.points.slice(0,end-testStart+1)) &&
      JSON.stringify(truncated.fills)===JSON.stringify(test.fills.filter(fill=>fill.t<=bars[end].t));
  });
  const chronology=test.fills.every(fill=>fill.signalAt<=fill.t);
  const flags=[];
  if (train.net>0 && validation.net<=0) flags.push('Positives Training, schwache Validierung.');
  if (validation.net>0 && test.net<=0) flags.push('Positive Validierung, schwacher Schluss-Test.');
  if (windows.some(({result})=>result.net<=0)) flags.push('Ergebnis ist in mindestens einem Testfenster nicht positiv.');
  if (test.trades.length<10) flags.push('Kleine Stichprobe mit weniger als 10 geschlossenen Test-Trades.');
  if (!settings.fee || !settings.slippage) flags.push('Gebühr oder Slippage steht auf null.');
  if (!prefixChecks || !chronology) flags.push('Zeitliche Ausführung oder Kürzungstest auffällig.');
  return {prefixChecks,chronology,flags};
}

export function riskProfile(bars,variant,settings,audit) {
  const leverage=settings.leverage??1;
  const stressed=run(bars,variant.testStart,bars.length,variant.rules,{
    ...settings,fee:settings.fee*2,slippage:settings.slippage*2,funding:Math.max(settings.funding??0,1)*2
  });
  const test=variant.test;
  const alerts=[];
  if (test.maxDrawdown>=10) alerts.push('Drawdown erreicht die Laborschwelle von 10 %.');
  if (stressed.net<=0) alerts.push('Kein positiver Nettoertrag im Kostenstress.');
  if (leverage>1) alerts.push('Hebel-Szenario ohne Liquidations- und Margin-Regeln.');
  if (test.underwater || stressed.underwater) alerts.push('Modell-Eigenkapital fällt auf null oder darunter.');
  if (audit.flags.length) alerts.push('Der Audit hat offene Prüfpunkte gemeldet.');
  return {stressed,alerts,leverage};
}

export function analyseNews(raw,bars,now=Date.now()) {
  const filtered=raw.filter(post=>typeof post?.text==='string' && Number.isFinite(Date.parse(post.created_at))
    && Date.parse(post.created_at)<=now);
  const byTime=new Map(bars.map(bar=>[bar.t+HOUR,bar]));
  return assess(filtered).map(post=>{
    const t=Date.parse(post.created_at);
    // Compare the last known close with the end of the first full trading hour after the post.
    const before=byTime.get(Math.floor(t/HOUR)*HOUR);
    const after=byTime.get(Math.ceil(t/HOUR)*HOUR+HOUR);
    const change=before && after && after.t+HOUR<=now ? (after.c/before.c-1)*100:null;
    return {...post,change};
  });
}

export function dailyReport(coin,day,hours) {
  const start=day.t,end=start+DAY;
  const available=hours.filter(bar=>bar.t<end);
  const session=available.filter(bar=>bar.t>=start);
  let studies=[];
  if (available.length>=100) {
    const variants=compare(available,{exposure:20,fee:5,slippage:10,funding:0,leverage:1});
    studies=variants.map(({name,test})=>({name,net:test.net,drawdown:test.maxDrawdown,trades:test.trades.length}));
  }
  return {day:new Date(start).toISOString().slice(0,10),coin,open:day.o,close:day.c,high:day.h??null,
    low:day.l??null, volume:day.v??null,change:(day.c/day.o-1)*100,hourCount:session.length,
    signal:available.length>=25?(direction(available,available.length-1,{})?'Long':'Flat'):null,studies};
}
