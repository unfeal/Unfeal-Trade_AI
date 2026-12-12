import {solMint,usdcMint,validMint} from './phantom-swap.mjs';

export const quoteLifetime=30000;
const maxUnits=18446744073709551615n;
const known=new Map([[solMint,{decimals:9,symbol:'SOL'}],[usdcMint,{decimals:6,symbol:'USDC'}]]);
const integer=value=>typeof value==='string' && /^\d{1,20}$/.test(value) && BigInt(value)<=maxUnits;

export function toUnits(value,decimals){
  if (!Number.isInteger(decimals)||decimals<0||decimals>18) throw Error('Ungültige Token-Dezimalstellen.');
  const match=String(value).trim().match(/^(\d{1,20})(?:[.,](\d{1,18}))?$/);
  if(!match || (match[2]?.length??0)>decimals) throw Error('Gib einen positiven Betrag mit bis zu '+decimals+' Dezimalstellen ein.');
  const units=BigInt(match[1]+(match[2]??'').padEnd(decimals,'0'));
  if(units<=0n||units>maxUnits) throw Error('Betrag liegt außerhalb des gültigen Bereichs.');
  return units.toString();
}
function formatUnits(value,metadata,mint){
  if(!metadata) return value+' Basiseinheiten ('+mint.slice(0,6)+'…)';
  const digits=value.padStart(metadata.decimals+1,'0');
  const whole=metadata.decimals?digits.slice(0,-metadata.decimals):digits;
  const fraction=metadata.decimals?digits.slice(-metadata.decimals).replace(/0+$/,''):'';
  return whole+(fraction?','+fraction:'')+' '+metadata.symbol;
}
export async function swapQuote(inputMint,outputMint,value,{request=globalThis.fetch,now=Date.now}={}){
  if(!validMint(inputMint)||!validMint(outputMint)||inputMint===outputMint) throw Error('Wähle zwei verschiedene gültige Solana-Token.');
  const metadata=new Map(known);
  async function get(endpoint,params){
    const response=await request(endpoint+'?'+new URLSearchParams(params),{cache:'no-store',signal:AbortSignal.timeout(8500),redirect:'error'});
    if(!response.ok) throw Error('Raydium meldet HTTP '+response.status+'.');
    const result=await response.json();
    if(result?.success!==true) throw Error('Raydium meldet kein verfügbares Angebot.');
    return result.data;
  }
  async function loadMints(mints){
    const missing=[...new Set(mints)].filter(mint=>!metadata.has(mint));
    if(!missing.length) return;
    const mintsData=await get('https://api-v3.raydium.io/mint/ids',{mints:missing.join(',')});
    if(!Array.isArray(mintsData)) throw Error('Token-Daten fehlen.');
    for(const item of mintsData){
      if(missing.includes(item?.address)&&Number.isInteger(item.decimals)&&item.decimals>=0&&item.decimals<=18)
        metadata.set(item.address,{decimals:item.decimals,symbol:typeof item.symbol==='string'&&item.symbol.trim()?item.symbol.trim().slice(0,16):item.address.slice(0,6)+'…'});
    }
  }
  await loadMints([inputMint,outputMint]);
  if(!metadata.has(inputMint)||!metadata.has(outputMint)) throw Error('Dezimalstellen des Tokenpaars fehlen.');
  const amount=toUnits(value,metadata.get(inputMint).decimals);
  const at=now(), slippageBps=50;
  const result=await get('https://transaction-v1.raydium.io/compute/swap-base-in',{inputMint,outputMint,amount,slippageBps:String(slippageBps),txVersion:'V0'});
  if(result?.swapType!=='BaseIn'||result.inputMint!==inputMint||result.outputMint!==outputMint||result.inputAmount!==amount||
     result.slippageBps!==slippageBps||!integer(result.outputAmount)||!integer(result.otherAmountThreshold)||
     BigInt(result.otherAmountThreshold)<=0n||BigInt(result.otherAmountThreshold)>BigInt(result.outputAmount)||
     !Number.isFinite(result.priceImpactPct)||!Array.isArray(result.routePlan)||!result.routePlan.length)
    throw Error('Angebot konnte nicht verifiziert werden.');
  const amounts=new Map();
  let feesComplete=true;
  for(const leg of result.routePlan){
    if(!validMint(leg?.feeMint)||!integer(leg.feeAmount)){feesComplete=false;continue;}
    amounts.set(leg.feeMint,(amounts.get(leg.feeMint)??0n)+BigInt(leg.feeAmount));
  }
  await loadMints([...amounts.keys()]).catch(()=>{});
  if(now()-at>=quoteLifetime) throw Error('Angebot ist bereits abgelaufen. Bitte neu abrufen.');
  return {at, expected:formatUnits(result.outputAmount,metadata.get(outputMint),outputMint),
    minimum:formatUnits(result.otherAmountThreshold,metadata.get(outputMint),outputMint),
    priceImpact:result.priceImpactPct, slippageBps,feesComplete,
    fees:[...amounts].map(([mint,fee])=>formatUnits(fee.toString(),metadata.get(mint),mint))};
}
