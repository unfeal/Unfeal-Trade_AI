import {swapQuote,quoteLifetime} from './swap-quote.mjs';

import {validateTradeBudget} from './trade-budget-ui.mjs';

const get=id=>document.getElementById(id);
const button=get('quote-load');
const amount=get('quote-amount');
const sell=get('sell-mint');
const buy=get('buy-mint');
const status=get('quote-status');
const detail=get('quote-detail');
let revision=0,timer;

function clear(){
  revision++;
  clearInterval(timer);
  detail.hidden=true;
  button.disabled=false;
  status.textContent='';
}
get('trade-form').addEventListener('input',clear);
amount.addEventListener('keydown',event=>{
  if(event.key==='Enter'){event.preventDefault();button.click();}
});
for(const id of ['preset','reverse']) get(id).addEventListener('click',clear);
button.addEventListener('click',async()=>{
  clear();
  const current=revision;
  const values=[sell.value.trim(),buy.value.trim(),amount.value];
  button.disabled=true;
  status.textContent='Raydium-Angebot wird abgerufen …';
  try {
    validateTradeBudget(values[0],values[2]);
    const local=location.protocol==='http:'&&['localhost:8787','127.0.0.1:8787'].includes(location.host);
    let quote;
    if(local){
      const response=await fetch('./api/quote?'+new URLSearchParams({inputMint:values[0],outputMint:values[1],amount:values[2]}),
        {signal:AbortSignal.timeout(26000),cache:'no-store'});
      if(!response.ok) throw Error(await response.text());
      quote=await response.json();
    }else quote=await swapQuote(...values);
    if(current!==revision)return;
    get('quote-expected').textContent=quote.expected;
    get('quote-minimum').textContent=quote.minimum;
    get('quote-impact').textContent=new Intl.NumberFormat('de-AT',{maximumFractionDigits:4}).format(quote.priceImpact)+' %';
    get('quote-fees').textContent=(quote.fees.join(' · ')||'Keine Angabe')+(!quote.feesComplete?' · Angaben unvollständig':'');
    detail.hidden=false;
    const tick=()=>{
      const seconds=Math.max(0,Math.floor((Date.now()-quote.at)/1000));
      if(seconds*1000>=quoteLifetime){
        clear();
        status.textContent='Angebot abgelaufen. Bitte neu abrufen.';
      }else status.textContent='Raydium-Referenz · vor '+seconds+' s abgerufen';
    };
    timer=setInterval(tick,1000);
    tick();
  }catch(error){
    if(current===revision) status.textContent=error instanceof TypeError?'Raydium ist hier gerade nicht erreichbar.':error.message;
  }finally{
    if(current===revision)button.disabled=false;
  }
});
