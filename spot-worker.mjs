import {readFile, writeFile, rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';

const SOL='So11111111111111111111111111111111111111112';
const rpc='https://api.mainnet-beta.solana.com';
const base='https://api.jup.ag/swap/v2';
const units=value=>typeof value==='string' && /^\d+$/.test(value) ? BigInt(value) : -1n;
const validRange=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const isMint=value=>typeof value==='string' && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value) && value!==SOL;
const discoveryInterval=10*60000;
const diagnosticError=error=>{
  if (['ENOTFOUND','EAI_AGAIN'].includes(error.cause?.code)) return 'DNS-Auflösung fehlgeschlagen.';
  if (error.name==='TimeoutError') return 'Zeitlimit beim API-Aufruf erreicht.';
  if (error.message==='fetch failed') return 'Netzwerkverbindung fehlgeschlagen.';
  return error.message;
};

export function selectDiscovered(rows, excluded, limit) {
  if (!Array.isArray(rows)) throw Error('Jupiter lieferte keine Token-Liste.');
  const seen=new Set(excluded);
  const tokens=[];
  for (const row of rows) {
    if (!isMint(row?.id) || seen.has(row.id) || !Number.isFinite(row.liquidity) ||
        row.liquidity<100000 || !Number.isFinite(row.organicScore) || row.organicScore<65 ||
        row.audit?.isSus===true || row.audit?.mintAuthorityDisabled!==true ||
        row.audit?.freezeAuthorityDisabled!==true) continue;
    seen.add(row.id);
    const label=typeof row.symbol==='string'?row.symbol.trim().slice(0,24):'';
    tokens.push({mint:row.id,label:label||row.id.slice(0,8),liquidity:row.liquidity,organicScore:row.organicScore});
    if (tokens.length>=limit) break;
  }
  return tokens;
}

export function checkQuote(order,inputMint,outputMint,amount,config) {
  const out=units(order.outAmount), min=units(order.otherAmountThreshold);
  if (order.inputMint!==inputMint || order.outputMint!==outputMint || units(order.inAmount)!==amount ||
      order.swapMode!=='ExactIn' || out<=0n || min<=0n || min>out ||
      min*10000n+10000n<out*BigInt(10000-config.slippageBps) ||
      !validRange(order.slippageBps,0,config.slippageBps) ||
      !Number.isFinite(order.priceImpact) || Math.abs(order.priceImpact)>config.maxImpactPct ||
      !validRange(order.feeBps,0,config.maxSwapFeeBps)) throw Error('Quote außerhalb der Limits.');
  return out;
}

export function decide(position, baseline, current, exitValue, settings) {
  if (position) {
    const change=(Number(exitValue)/Number(position.cost)-1)*100;
    return change<=-settings.stopPct || change>=settings.takePct ? 'sell' : null;
  }
  return baseline>0n && (Number(baseline)/Number(current)-1)*100>=settings.entryPct ? 'buy' : null;
}

export function finalizedFill(tx, pending, address, maxFees) {
  const {meta,transaction}=tx;
  const wallet=transaction?.message?.accountKeys?.[0];
  if (!meta || tx.transaction?.signatures?.[0]!==pending.signature || wallet?.pubkey!==address ||
      wallet.signer!==true || !Number.isSafeInteger(meta.preBalances?.[0]) ||
      !Number.isSafeInteger(meta.postBalances?.[0])) throw Error('On-chain-Zuordnung für ausstehende Order unklar.');
  const solDelta=BigInt(meta.postBalances[0])-BigInt(meta.preBalances[0]);
  if (meta.err) {
    if (solDelta>0n || -solDelta>BigInt(maxFees)) throw Error('Unerwartete SOL-Änderung bei fehlgeschlagener Order.');
    return {failed:true,fees:-solDelta};
  }
  if (!Array.isArray(meta.preTokenBalances) || !Array.isArray(meta.postTokenBalances)) throw Error('Token-Salden fehlen.');
  const balance=rows=>rows.filter(row=>row.mint===pending.mint && row.owner===address)
    .reduce((sum,row)=>{
      const amount=units(row.uiTokenAmount?.amount);
      if (amount<0n) throw Error('Ungültiger Token-Saldo.');
      return sum+amount;
    },0n);
  const tokenDelta=balance(meta.postTokenBalances)-balance(meta.preTokenBalances);
  const input=units(pending.input), minimum=units(pending.minimum);
  if (input<=0n || minimum<=0n) throw Error('Orderdaten für automatische Wiederaufnahme fehlen.');
  if (pending.side==='buy') {
    const fees=-solDelta-input;
    if (tokenDelta<minimum || fees<0n || fees>BigInt(maxFees)) throw Error('Kauf weicht von den gespeicherten Orderlimits ab.');
    return {input,output:tokenDelta,fees};
  }
  if (pending.side==='sell' && tokenDelta===-input && solDelta>0n && solDelta+BigInt(maxFees)>=minimum) {
    return {input,output:solDelta,fees:0n};
  }
  throw Error('Verkauf weicht von den gespeicherten Orderlimits ab.');
}

export async function createSpotWorker() {
  const configPath=process.env.MEME_DESK_SPOT_CONFIG;
  const apiKey=process.env.JUPITER_API_KEY;
  if (!configPath) return null;
  if (!apiKey) throw Error('JUPITER_API_KEY fehlt.');
  const c=JSON.parse(await readFile(configPath,'utf8'));
  const live=process.env.MEME_DESK_SPOT_MODE==='mainnet';
  const discovery=c.discovery===true;
  const configured=c.tokens ?? (c.mint ? [{mint:c.mint,label:c.mint.slice(0,8)}] : []);
  if (!Array.isArray(configured) || configured.length>6 || (!configured.length && (!discovery || live)) ||
      configured.some(token=>!token || !isMint(token.mint) || typeof token.label!=='string' || !token.label.trim() || token.label.length>24) ||
      new Set(configured.map(token=>token.mint)).size!==configured.length ||
      !validRange(c.orderLamports,1000000,1000000000) ||
      !validRange(c.dailyBuyLamports,c.orderLamports,2000000000) ||
      !validRange(c.reserveLamports,10000000,1000000000) ||
      !validRange(c.maxFeeLamports,5000,c.reserveLamports) ||
      !validRange(c.maxSwapFeeBps,0,100) || !validRange(c.slippageBps,1,200) ||
      !validRange(c.maxImpactPct,1,5) ||
      ![c.entryPct,c.stopPct,c.takePct].every(n=>validRange(n,1,30))) throw Error('Ungültige Spot-Konfiguration.');

  let signer, Transaction, address, encodeSignature;
  if (live) {
    if (!process.env.MEME_DESK_BOT_KEYPAIR) throw Error('Dateipfad zur separaten Bot-Wallet fehlt.');
    const {Keypair,PublicKey,VersionedTransaction}=await import('@solana/web3.js');
    encodeSignature=(await import('bs58')).default.encode;
    for (const {mint} of configured) new PublicKey(mint);
    const key=JSON.parse(await readFile(process.env.MEME_DESK_BOT_KEYPAIR,'utf8'));
    if (!Array.isArray(key)||key.length!==64||!key.every(n=>validRange(n,0,255))) throw Error('Ungültige Bot-Wallet-Datei.');
    signer=Keypair.fromSecretKey(Uint8Array.from(key));
    Transaction=VersionedTransaction;
    address=signer.publicKey.toBase58();
  }
  const statePath=configPath+(live?'.mainnet-state.json':'.paper-state.json');
  const identity=JSON.stringify([address??'paper']);
  let state={identity,position:null,pending:null,day:'',spent:0,log:[]}, active=false,busy=false,balance=null,message='Pausiert',check=null;
  try { state=JSON.parse(await readFile(statePath,'utf8')); }
  catch(error) { if (error.code!=='ENOENT') throw error; }
  if (state.identity!==identity) {
    const [wallet,legacyMint]=JSON.parse(state.identity);
    if (wallet!==(address??'paper') || typeof legacyMint!=='string') throw Error('Wallet passt nicht zur gespeicherten Sitzung.');
    state={...state,identity,
      position:state.position && {...state.position,mint:legacyMint},
      pending:state.pending && {...state.pending,mint:legacyMint},
      log:state.log.map(entry=>({...entry,mint:entry.mint??legacyMint}))};
  }
  const newCandidate=token=>({...token,samples:[],change:null,status:'Warte auf Quotes'});
  const fixed=configured.map(token=>newCandidate({mint:token.mint,label:token.label,source:'Watchlist'}));
  let discovered=[], lastDiscovery=0;
  let discoveryStatus=!discovery?'Discovery deaktiviert':live?'Discovery im Paper-Modus verfügbar':
    fixed.length===6?'Alle sechs Plätze durch die Watchlist belegt':'Warte auf Token-Suche';
  async function refreshDiscovery() {
    if (!discovery || live || fixed.length>=6 || Date.now()-lastDiscovery<discoveryInterval) return;
    lastDiscovery=Date.now();
    try {
      const feed=await json('https://api.jup.ag/tokens/v2/toporganicscore/5m?limit=50',{headers:{'x-api-key':apiKey}});
      const selected=selectDiscovered(feed,fixed.map(token=>token.mint),6-fixed.length);
      discovered=selected.map(meta=>{
        const existing=discovered.find(token=>token.mint===meta.mint);
        return existing ? Object.assign(existing,meta) : newCandidate({...meta,source:'Discovery'});
      });
      discoveryStatus=discovered.length+' Kandidaten · Jupiter Top Organic Score';
    } catch {
      discovered=[];
      discoveryStatus='Jupiter-Token-Suche fehlgeschlagen. Nächster Versuch nach 10 Minuten.';
    }
  }
  async function save(next) {
    const temp=statePath+'.'+randomUUID()+'.tmp';
    await writeFile(temp,JSON.stringify(next),{flag:'wx',mode:0o600,flush:true});
    await rename(temp,statePath);
    state=next;
  }
  async function json(url,options={}) {
    const response=await fetch(url,{...options,redirect:'error',signal:AbortSignal.timeout(15000)});
    if (!response.ok) throw Error('API meldet HTTP '+response.status+'.');
    return response.json();
  }
  const jup=(path,body)=>json(base+path,body?{
    method:'POST',headers:{'x-api-key':apiKey,'Content-Type':'application/json'},body:JSON.stringify(body)
  }:{headers:{'x-api-key':apiKey}});
  const chain=async (method,params)=>{
    const {result,error}=await json(rpc,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})});
    if (error || result===undefined) throw Error('Solana RPC meldet einen Fehler.');
    return result;
  };
  async function quote(inputMint,outputMint,amount,taker) {
    const params=new URLSearchParams({inputMint,outputMint,amount:String(amount),slippageBps:String(c.slippageBps)});
    if (taker) params.set('taker',taker);
    const order=await jup('/order?'+params);
    checkQuote(order,inputMint,outputMint,amount,c);
    return order;
  }
  async function book(side,mint,input,output,fees) {
    const day=new Date().toISOString().slice(0,10);
    const cost=side==='buy' ? String(input+fees) : state.position.cost;
    const entry={time:new Date().toISOString(),side,mint,input:String(input),output:String(output),signature:state.pending?.signature,
      pnl:side==='sell'?String(output-fees-BigInt(cost)):null};
    await save({...state,pending:null,day,spent:(state.day===day?state.spent:0)+(side==='buy'?Number(input+fees):0),
      position:side==='buy'?{mint,qty:String(output),cost}:null,log:[entry,...state.log].slice(0,100)});
  }
  async function reconcile() {
    const pending=state.pending;
    if (!pending?.signature) throw Error('Ausstehende Order hat keine prüfbare Signatur.');
    const tx=await chain('getTransaction',[pending.signature,{encoding:'jsonParsed',commitment:'finalized',maxSupportedTransactionVersion:0}]);
    if (!tx) {
      message='Order wartet auf On-chain-Klärung.';
      return;
    }
    const feeLimit=validRange(pending.feeLimit,5000,1000000000)?pending.feeLimit:c.maxFeeLamports;
    const fill=finalizedFill(tx,pending,address,feeLimit);
    if (fill.failed) {
      active=false;
      const day=new Date().toISOString().slice(0,10);
      const entry={time:new Date().toISOString(),side:pending.side,mint:pending.mint,failed:true,pnl:String(-fill.fees),signature:pending.signature};
      await save({...state,pending:null,day,spent:(state.day===day?state.spent:0)+Number(fill.fees),log:[entry,...state.log].slice(0,100)});
      message='Fehlgeschlagene Order final bestätigt. Bot pausiert.';
      return;
    }
    await book(pending.side,pending.mint,fill.input,fill.output,fill.fees);
    message='Order on-chain bestätigt und verbucht.';
  }
  async function execute(side,input,quoted) {
    const mint=side==='buy'?quoted.outputMint:quoted.inputMint;
    if (!live) return active ? book(side,mint,input,units(quoted.outAmount),0n) : undefined;
    const order=await quote(quoted.inputMint,quoted.outputMint,input,address);
    const fees=['signatureFeeLamports','prioritizationFeeLamports','rentFeeLamports'].reduce((sum,key)=>sum+(order[key]??NaN),0);
    if (!validRange(fees,0,c.maxFeeLamports) || order.taker!==address || !order.transaction || !order.requestId ||
        typeof order.lastValidBlockHeight!=='string') throw Error('Signierbare Order passt nicht zu Wallet und Gebührenlimit.');
    if (balance<c.reserveLamports+fees+(side==='buy'?Number(input):0)) throw Error('SOL-Guthaben oder Gebührenreserve zu niedrig.');
    const tx=Transaction.deserialize(Buffer.from(order.transaction,'base64'));
    if (tx.message.header.numRequiredSignatures!==1 || !tx.message.staticAccountKeys[0].equals(signer.publicKey)) throw Error('Nur Orders mit Bot-Wallet als einzigem Signierer werden akzeptiert.');
    if (side==='sell' && !decide(state.position,0n,0n,units(order.outAmount)-BigInt(fees),c)) return;
    const wire=Buffer.from(tx.serialize()).toString('base64');
    const simulation=await chain('simulateTransaction',[wire,{encoding:'base64',sigVerify:false,commitment:'confirmed'}]);
    if (simulation.value.err) throw Error('On-chain-Simulation fehlgeschlagen.');
    if (!active) return;
    tx.sign([signer]);
    const signature=encodeSignature(tx.signatures[0]);
    await save({...state,pending:{side,mint,input:String(input),minimum:order.otherAmountThreshold,feeLimit:c.maxFeeLamports,
      requestId:order.requestId,signature,time:new Date().toISOString()}});
    if (!active) {
      await save({...state,pending:null});
      return;
    }
    const result=await jup('/execute',{signedTransaction:Buffer.from(tx.serialize()).toString('base64'),
      requestId:order.requestId,lastValidBlockHeight:order.lastValidBlockHeight});
    const output=units(result.outputAmountResult);
    if (result.status!=='Success' || result.code!==0 || result.signature!==signature || units(result.inputAmountResult)!==input ||
        output<units(order.otherAmountThreshold)) throw Error('Ausführung unklar. Order im Explorer prüfen.');
    await reconcile();
  }
  async function scan(stake) {
    await refreshDiscovery();
    if (!active) return [];
    const candidates=[...fixed,...discovered];
    const quotes=await Promise.all(candidates.map(async token=>{
      try {
        const order=await quote(SOL,token.mint,stake);
        const current=Number(units(order.outAmount));
        const now=Date.now();
        if (now-(token.samples.at(-1)?.time??now)>90000) token.samples=[];
        const baseline=token.samples.length===6 ? token.samples[0].out : null;
        token.change=baseline===null?null:(baseline/current-1)*100;
        token.samples.push({time:now,out:current});
        if (token.samples.length>6) token.samples.shift();
        token.status=token.change===null?'Sammelt Quotes':'Quote geprüft';
        return {token,order};
      } catch {
        token.samples=[];
        token.change=null;
        token.status='Quote fehlt oder außerhalb der Limits';
        return null;
      }
    }));
    return quotes.filter(quote=>quote && quote.token.change!==null && quote.token.change>=c.entryPct)
      .sort((a,b)=>b.token.change-a.token.change);
  }
  async function preflight() {
    if (busy || active || state.pending) return false;
    busy=true;
    const checks=[];
    try {
      if (live) {
        try {
          balance=(await chain('getBalance',[address,{commitment:'confirmed'}])).value;
          if (!Number.isSafeInteger(balance)) throw Error('Ungültiger Wallet-Saldo.');
          const needed=c.orderLamports+c.reserveLamports+c.maxFeeLamports;
          checks.push({name:'Wallet und SOL-Reserve',ok:balance>=needed,detail:balance>=needed?'Guthaben für einen Kauf plus Reserve verfügbar.':'Für Kauf, maximale Gebühren und Reserve fehlen '+((needed-balance)/1e9)+' SOL.'});
        } catch (error) {
          balance=null;
          checks.push({name:'Solana RPC',ok:false,detail:diagnosticError(error)});
        }
      }
      await refreshDiscovery();
      const candidates=[...fixed,...discovered];
      if (!candidates.length) checks.push({name:'Jupiter-Token-Suche',ok:false,detail:discoveryStatus});
      const stake=BigInt(c.orderLamports);
      checks.push(...await Promise.all(candidates.map(async token=>{
        try {
          const buy=await quote(SOL,token.mint,stake);
          const sell=await quote(token.mint,SOL,units(buy.otherAmountThreshold));
          return {name:token.label,ok:true,detail:'Kauf- und Rückswap-Quote verfügbar · simulierte Mindest-Rückgabe '+(Number(units(sell.otherAmountThreshold))/1e9)+' SOL vor Netzwerkgebühren.'};
        } catch (error) {
          return {name:token.label,ok:false,detail:diagnosticError(error)};
        }
      })));
      check={time:new Date().toISOString(),checks};
      return true;
    } finally {busy=false;}
  }
  async function tick() {
    if ((!active && !state.pending) || busy) return;
    busy=true;
    try {
      if (state.pending) {
        await reconcile();
        return;
      }
      if (live) {
        balance=(await chain('getBalance',[address,{commitment:'confirmed'}])).value;
        if (!Number.isSafeInteger(balance)) throw Error('Ungültiger Wallet-Saldo.');
      }
      const stake=BigInt(c.orderLamports);
      if (state.position) {
        const qty=BigInt(state.position.qty);
        const order=await quote(state.position.mint,SOL,qty);
        if (decide(state.position,0n,0n,units(order.outAmount)-BigInt(live?c.maxFeeLamports:0),c)==='sell') {
          await execute('sell',qty,order);
          if (!live) message='Paper-Ausstieg verbucht.';
        } else message='Offene Position wird beobachtet.';
        if (active) await scan(stake);
        return;
      }
      const ranked=await scan(stake);
      const day=new Date().toISOString().slice(0,10);
      if ((state.day===day?state.spent:0)+c.orderLamports+(live?c.maxFeeLamports:0)>c.dailyBuyLamports) {
        message='Kaufbudget für heute erreicht.';
        return;
      }
      message='Beobachtung · '+(fixed.length+discovered.length)+' Tokens';
      for (const {token,order} of ranked) {
        if (!active) break;
        try {
          await quote(token.mint,SOL,units(order.otherAmountThreshold));
        } catch {
          token.status='Kein Rückswap innerhalb der Limits';
          continue;
        }
        await execute('buy',stake,order);
        break;
      }
    } catch (error) {
      if (state.pending || live) active=false;
      message=diagnosticError(error);
    } finally {busy=false;}
  }
  setInterval(tick,60000).unref();
  if (state.pending) void tick();
  return {
    preflight,
    start(){if (!active && !state.pending && !busy) {active=true; void tick();}},
    stop(){active=false; message='Pausiert.';},
    status(){return {live,address,balance,active,busy,message,check,discoveryStatus,position:state.position,pending:state.pending,log:state.log,
      tokens:[...fixed,...discovered].map(({mint,label,samples,change,status,source,liquidity,organicScore})=>({mint,label,change,status,source,liquidity,organicScore,
        trend:samples.map(({out})=>samples[0].out/out)}))};}
  };
}
