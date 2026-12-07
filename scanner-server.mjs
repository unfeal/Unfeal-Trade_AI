import {scanMarket,scanInterval,validAddress} from './coin-scanner.mjs';

export function createScanner() {
  const xToken=process.env.MEME_DESK_X_BEARER_TOKEN;
  const xEnabled=process.env.UNFEAL_SCANNER_X==='1' && Boolean(xToken);
  const watch=(process.env.UNFEAL_SCANNER_WATCH || '').split(',').map(value=>value.trim()).filter(validAddress).slice(0,10);
  let snapshot, pending, lastAttempt=0, lastSocial=0, social={}, watchCache;

  async function refreshSocial(coins) {
    if (!xEnabled || Date.now()-lastSocial < 30*60000) return;
    lastSocial=Date.now();
    const next={};
    const selected=coins.filter(coin=>coin.score>=3).slice(0,3);
    const start=new Date(Date.now()-24*60*60000).toISOString();
    await Promise.all(selected.map(async coin=>{
      const query=new URLSearchParams({
        query:'"'+coin.address+'" -is:retweet',
        start_time:start,
        granularity:'hour'
      });
      try {
        const response=await fetch('https://api.x.com/2/tweets/counts/recent?'+query,{
          headers:{Authorization:'Bearer '+xToken},
          signal:AbortSignal.timeout(8000),redirect:'error'
        });
        if (!response.ok) return;
        const {meta}=await response.json();
        if (Number.isSafeInteger(meta?.total_tweet_count) && meta.total_tweet_count>=0) {
          next[coin.address]={count:meta.total_tweet_count, at:Date.now()};
        }
      } catch {}
    }));
    social=next;
  }
  async function refresh() {
    if (pending) return pending;
    if (Date.now()-lastAttempt<scanInterval) return snapshot;
    lastAttempt=Date.now();
    pending=scanMarket({watch}).then(result=>{
      snapshot=result;
      void refreshSocial(result.coins);
      return result;
    }).catch(()=>snapshot).finally(()=>{pending=undefined;});
    return pending;
  }
  function decorate(result) {
    if (!result) return;
    return {...result,socialState:xEnabled?'active':'off',
      social:Object.fromEntries(Object.entries(social).filter(([,entry])=>Date.now()-entry.at<60*60000))};
  }
  async function status(demand=[]) {
    const requested=[...new Set(demand.filter(validAddress))].slice(0,10);
    if (!requested.length || requested.every(address=>watch.includes(address))) return decorate(snapshot ?? await refresh());
    const key=requested.join(',');
    if (watchCache?.key===key && Date.now()-watchCache.at<scanInterval) return decorate(await watchCache.result);
    const result=scanMarket({watch:[...requested,...watch].slice(0,10)}).catch(()=>undefined);
    watchCache={key,at:Date.now(),result};
    return decorate(await result);
  }
  void refresh();
  setInterval(refresh,scanInterval).unref();
  return {status};
}
