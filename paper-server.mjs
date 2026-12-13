import {readFile,mkdir,writeFile,rename} from 'node:fs/promises';
import {dirname} from 'node:path';
import {market,run} from './agent-lab.mjs';

const hour=3600000;
const bounds={exposure:[1,100],fee:[0,100],slippage:[0,500],funding:[-10,10],leverage:[1,5]};
const contiguous=bars=>bars.every((bar,i)=>Number.isSafeInteger(bar.t)&&Number.isFinite(bar.o)&&Number.isFinite(bar.c)&&bar.o>0&&bar.c>0&&(!i||bar.t-bars[i-1].t===hour));
function config(input) {
  if (!['BTC','ETH','SOL'].includes(input?.coin)) throw Error('Ungültiger Markt.');
  const settings={};
  for (const [name,[low,high]] of Object.entries(bounds)) {
    const value=input.settings?.[name];
    if (!Number.isFinite(value)||value<low||value>high) throw Error('Ungültige Einstellung: '+name);
    settings[name]=value;
  }
  const rules={momentum:input.rules?.momentum===true,volatility:input.rules?.volatility===true};
  return {coin:input.coin,settings,rules};
}
export async function createPaper({file,loadMarket=market,now=Date.now}) {
  let state=await readFile(file,'utf8').then(JSON.parse).catch(error=>{
    if (error.code==='ENOENT') return null;
    throw error;
  });
  if (state) {
    config(state);
    if (!Array.isArray(state.bars)||state.bars.length<25||!contiguous(state.bars)||
        !Number.isSafeInteger(state.armedAt)||typeof state.active!=='boolean') throw Error('Paper-Zustandsdatei ist ungültig.');
  }
  let queue=Promise.resolve(), issue=null, lastCheckedAt=null;
  function serial(action) {
    const pending=queue.then(action);
    queue=pending.catch(()=>{});
    return pending;
  }
  async function write(next) {
    await mkdir(dirname(file),{recursive:true});
    const temp=file+'.tmp';
    await writeFile(temp,JSON.stringify(next),'utf8');
    await rename(temp,file);
    state=next;
  }
  function status() {
    if (!state) return {active:false};
    const {bars,settings,rules,coin,active,armedAt}=state;
    const from=bars.findIndex(bar=>bar.t>=armedAt);
    const result=from<0?null:run(bars,from,bars.length,rules,settings);
    return {active,coin,armedAt,lastCandle:bars.at(-1).t,lastCheckedAt,issue,result:result&&{
      equity:1000+result.net,drawdown:result.maxDrawdown,position:result.qty?'Long':'Flat',
      count:result.trades.length,trades:result.trades.slice(-10).reverse()
    }};
  }
  const start=input=>serial(async()=>{
    if (state?.active) throw Error('Eine Paper-Sitzung läuft bereits.');
    const selected=config(input);
    const bars=(await loadMarket(selected.coin)).slice(-25);
    if (bars.length<25||!contiguous(bars)) throw Error('Zu wenige vollständige Stundenkerzen.');
    await write({...selected,bars,armedAt:now(),active:true});
    issue=null;
    lastCheckedAt=now();
    return status();
  });
  const stop=()=>serial(async()=>{
    if (state?.active) await write({...state,active:false});
    return status();
  });
  const poll=()=>serial(async()=>{
    if (!state?.active) return status();
    try {
      const latest=state.bars.at(-1).t;
      const expected=Math.floor(now()/hour)*hour-hour;
      if(latest>=expected) return status();
      lastCheckedAt=now();
      const count=Math.min(5000,Math.max(2,Math.ceil((expected-latest)/hour)+1));
      const recent=await loadMarket(state.coin,'1h',count);
      const additions=recent.filter(bar=>bar.t>latest && bar.t<=expected);
      if (additions.length) {
        const bars=[...state.bars,...additions];
        if (!contiguous(bars)) throw Error('Kerzenlücke. Paper-Sitzung wird am letzten vollständigen Stand gehalten.');
        await write({...state,bars});
      }
      issue=state.bars.at(-1).t<expected?'Aktuelle Stundenkerze fehlt. Der Server versucht es erneut.':null;
    } catch(error) {
      issue=error.message;
    }
    return status();
  });
  return {status,start,stop,poll};
}
