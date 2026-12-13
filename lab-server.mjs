import {createServer} from 'node:http';
import {readFile, mkdir, writeFile, rename} from 'node:fs/promises';
import {market} from './agent-lab.mjs';
import {dailyReport} from './agent-reports.mjs';
import {createSpotWorker} from './spot-worker.mjs';
import {createScanner} from './scanner-server.mjs';
import {createPaper} from './paper-server.mjs';
import {stageWindowsUpdate} from './windows-update.mjs';
import {swapQuote} from './swap-quote.mjs';
import {fileURLToPath} from 'node:url';
const paper=await createPaper({file:fileURLToPath(new URL('./market-reports/paper-session.json',import.meta.url))})
  .catch(error=>{console.warn('Paper-Sitzung nicht verfügbar: '+error.message);return null;});
import {defaultRepository,installedVersion,latestUpdate} from './app-release.mjs';
const spot=await createSpotWorker();
const scanner=createScanner();
const releaseRepository=process.env.MEME_DESK_GITHUB_REPO??defaultRepository;
if (!/^[\w.-]+\/[\w.-]+$/.test(releaseRepository)) throw Error('Ungültiges GitHub-Repository.');
let updateCache, updateExpires=0, updateRequest;

async function checkRelease() {
  if (Date.now()<updateExpires) return updateCache;
  if (!updateRequest) {
    updateRequest=(async ()=>{
      const token=process.env.MEME_DESK_GITHUB_TOKEN;
      const response=await fetch('https://api.github.com/repos/'+releaseRepository+'/releases/latest',{
        headers:{Accept:'application/vnd.github+json',...(token?{Authorization:'Bearer '+token}:{})},
        redirect:'error',signal:AbortSignal.timeout(5000)
      });
      if (!response.ok && response.status!==404) throw Error('GitHub update unavailable');
      updateCache=response.ok?latestUpdate(await response.json(),releaseRepository):null;
      updateExpires=Date.now()+15*60000;
      return updateCache;
    })().finally(()=>{updateRequest=undefined;});
  }
  return updateRequest;
}

const assets = new Map([
  ['index.html','text/html'],['live.html','text/html'],['agent-lab.html','text/html'],['spot.html','text/html'],
  ['agent-ui.mjs','text/javascript'],['agent-lab.mjs','text/javascript'],['trade-review.mjs','text/javascript'],
  ['agent-reports.mjs','text/javascript'],
  ['live-signals.mjs','text/javascript'],
  ['trade-budget.mjs','text/javascript'],['trade-budget-ui.mjs','text/javascript'],
  ['swap-quote.mjs','text/javascript'],['swap-quote-ui.mjs','text/javascript'],
  ['coin-scanner.mjs','text/javascript'],['coin-scanner-ui.mjs','text/javascript'],
  ['phantom-swap.mjs','text/javascript'],['unfeal-theme.css','text/css'],['live-trading.css','text/css'],['unfeal-motion.mjs','text/javascript'],
  ['app-release.mjs','text/javascript'],['update-ui.mjs','text/javascript'],
  ['sw.js','text/javascript'],['manifest.webmanifest','application/manifest+json'],
  ['icon-192.png','image/png'],['icon-512.png','image/png']
]);
const keywords={BTC:'(BTC OR Bitcoin)',ETH:'(ETH OR Ethereum)',SOL:'(SOL OR Solana)'};
const xCache=new Map();
async function xPosts(coin) {
  const token=process.env.MEME_DESK_X_BEARER_TOKEN;
  if (!token) return {status:503,posts:[]};
  const cached=xCache.get(coin);
  if (cached && Date.now()<cached.until) return cached.result;
  const entry={until:Date.now()+30*60000};
  entry.result=(async ()=>{
    const query=new URLSearchParams({query:keywords[coin]+' -is:retweet',
      max_results:'25','tweet.fields':'created_at,referenced_tweets,public_metrics'});
    try {
      const upstream=await fetch('https://api.x.com/2/tweets/search/recent?'+query,{
        headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000),redirect:'error'
      });
      if (!upstream.ok) {
        entry.until=Date.now()+60000;
        return {status:upstream.status,posts:[]};
      }
      const {data=[]}=await upstream.json();
      return {status:200,posts:data.map(({id,text,created_at,referenced_tweets,public_metrics})=>({
        id,text,created_at,reply:referenced_tweets?.some(ref=>ref.type==='replied_to')??false,
        likes:public_metrics?.like_count??null
      }))};
    } catch {
      entry.until=Date.now()+60000;
      return {status:502,posts:[]};
    }
  })();
  xCache.set(coin,entry);
  return entry.result;
}
const reportsDir=new URL('./market-reports/',import.meta.url);
let reporting=false;
async function updateReports() {
  if (reporting) return;
  reporting=true;
  try {
    await mkdir(reportsDir,{recursive:true});
    const utcDay=new Date(Date.now()-86400000).toISOString().slice(0,10);
    for (const coin of Object.keys(keywords)) {
      const file=new URL(utcDay+'-'+coin+'.json',reportsDir);
      const saved=await readFile(file,'utf8').then(JSON.parse).catch(()=>null);
      if (saved?.hourCount===24 && saved?.studies?.length) continue;
      try {
        const day=(await market(coin,'1d')).at(-1);
        if (!day || new Date(day.t).toISOString().slice(0,10)!==utcDay) continue;
        const draft=new URL(utcDay+'-'+coin+'.tmp',reportsDir);
        const report=dailyReport(coin,day,await market(coin));
        if (report.hourCount!==24) continue;
        await writeFile(draft,JSON.stringify(report));
        await rename(draft,file);
      } catch {
        console.warn('Tagesbericht '+coin+' konnte nicht erstellt werden. Erneuter Versuch beim nächsten Intervall.');
      }
    }
  } finally {
    reporting=false;
  }
}
const windowsUpdateFile=process.env.UNFEAL_WINDOWS_UPDATE_FILE;
let applyingWindowsUpdate=false;
const server=createServer(async (req,res)=>{
  const send=(code,type,data)=>res.writeHead(code,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}).end(data);
  const url=new URL(req.url,'http://127.0.0.1');
  if(url.pathname==='/api/windows-update'){
    if(!windowsUpdateFile) return send(404,'text/plain','Not found');
    const host=req.headers.host;
    if(host!=='127.0.0.1:8787'||req.headers['sec-fetch-site']!=='same-origin')
      return send(403,'text/plain','Forbidden');
    if(req.method==='GET') return send(200,'application/json',JSON.stringify({enabled:true}));
    if(req.method!=='POST'||req.headers.origin!=='http://'+host) return send(403,'text/plain','Forbidden');
    if(applyingWindowsUpdate) return send(409,'text/plain','Ein Update läuft bereits.');
    const spotState=spot.status();
    if(spotState.active||spotState.busy||spotState.pending) return send(409,'text/plain','Stoppe den Spot-Bot vor dem Update.');
    applyingWindowsUpdate=true;
    try{
      const version=await stageWindowsUpdate(windowsUpdateFile);
      res.once('finish',()=>setTimeout(()=>process.exit(77),100));
      return send(200,'application/json',JSON.stringify({version}));
    }catch(error){
      applyingWindowsUpdate=false;
      return send(502,'text/plain',error.message);
    }
  }
  if (url.pathname==='/api/paper') {
    const host=req.headers.host;
    if (!['127.0.0.1:8787','localhost:8787'].includes(host) || req.headers['sec-fetch-site']==='cross-site') return send(403,'text/plain','Forbidden');
    if (!paper) return send(503,'text/plain','Die gespeicherte Paper-Sitzung konnte nicht gelesen werden.');
    try {
      let result;
      if (req.method==='GET') result=paper.status();
      else if (req.method==='POST' && req.headers.origin==='http://'+host && req.headers['sec-fetch-site']==='same-origin') {
        const action=url.searchParams.get('action');
        if (action==='stop') result=await paper.stop();
        else if (action==='poll') result=await paper.poll();
        else if (action==='start') {
          let body='';
          for await (const chunk of req) {
            body+=chunk;
            if (body.length>4096) return send(413,'text/plain','Anfrage zu groß.');
          }
          result=await paper.start(JSON.parse(body));
        } else return send(400,'text/plain','Unbekannte Aktion.');
      } else return send(403,'text/plain','Forbidden');
      return send(200,'application/json',JSON.stringify(result));
    } catch(error) {
      return send(400,'text/plain',error.message);
    }
  }
  if (url.pathname==='/api/spot') {
    if(applyingWindowsUpdate&&req.method==='POST') return send(409,'text/plain','Update läuft.');
    const host=req.headers.host;
    if (!['127.0.0.1:8787','localhost:8787'].includes(host) || req.headers['sec-fetch-site']==='cross-site') return send(403,'text/plain','Forbidden');
    if (!spot) return send(503,'text/plain','Spot-Bot ist nicht konfiguriert.');
    if (req.method==='POST') {
      if (req.headers.origin!=='http://'+host || req.headers['sec-fetch-site']!=='same-origin') return send(403,'text/plain','Forbidden');
      const action=url.searchParams.get('action');
      if (action==='start') spot.start();
      else if (action==='stop') spot.stop();
      else if (action==='check') {
        if (!await spot.preflight()) return send(409,'text/plain','Bot ist aktiv oder prüft eine ausstehende Order.');
      }
      else return send(400,'text/plain','Unknown action');
    } else if (req.method!=='GET') return send(405,'text/plain','Method not allowed');
    return send(200,'application/json',JSON.stringify(spot.status()));
  }
  if (req.method!=='GET') return send(405,'text/plain','Method not allowed');
  if (url.pathname==='/api/quote') {
    if (!['127.0.0.1:8787','localhost:8787'].includes(req.headers.host) || req.headers['sec-fetch-site']==='cross-site')
      return send(403,'text/plain','Forbidden');
    try {
      const quote=await swapQuote(url.searchParams.get('inputMint'),url.searchParams.get('outputMint'),url.searchParams.get('amount'));
      return send(200,'application/json',JSON.stringify(quote));
    } catch(error){return send(400,'text/plain',error.message);}
  }
  if (url.pathname==='/api/scanner') {
    if (!['127.0.0.1:8787','localhost:8787'].includes(req.headers.host) || req.headers['sec-fetch-site']==='cross-site') return send(403,'text/plain','Forbidden');
    const watch=url.searchParams.get('watch')??'';
    if (watch.length>449) return send(400,'text/plain','Watchlist too long');
    const snapshot=await scanner.status(watch.split(','));
    if (!snapshot) return send(503,'text/plain','Market scan unavailable');
    return send(200,'application/json',JSON.stringify(snapshot));
  }
  if (url.pathname==='/api/update') {
    try {return send(200,'application/json',JSON.stringify({installedVersion,update:await checkRelease()}));}
    catch {return send(503,'text/plain','GitHub momentan nicht erreichbar');}
  }
  if (url.pathname==='/api/report') {
    const coin=url.searchParams.get('coin');
    if (!Object.hasOwn(keywords,coin)) return send(400,'text/plain','Unknown market');
    const utcDay=new Date(Date.now()-86400000).toISOString().slice(0,10);
    try {
      return send(200,'application/json',await readFile(new URL(utcDay+'-'+coin+'.json',reportsDir)));
    } catch {
      return send(404,'text/plain','Report not available');
    }
  }
  if (url.pathname==='/api/x') {
    if (!['127.0.0.1:8787','localhost:8787'].includes(req.headers.host) || req.headers['sec-fetch-site']==='cross-site') return send(403,'text/plain','Forbidden');
    const coin=url.searchParams.get('coin');
    if (!Object.hasOwn(keywords,coin)) return send(400,'text/plain','Unknown market');
    const {status,posts}=await xPosts(coin);
    return send(status,'application/json',JSON.stringify(posts));
  }
  const file=url.pathname==='/'?'live.html':url.pathname.slice(1);
  if (!assets.has(file)) return send(404,'text/plain','Not found');
  try {
    send(200,assets.get(file),await readFile(new URL('./'+file,import.meta.url)));
  } catch {
    send(404,'text/plain','Not found');
  }
});
server.listen(8787,'127.0.0.1',()=>console.log('Memecoin Desk: http://127.0.0.1:8787'));
const refreshReports=()=>updateReports().catch(error=>console.warn('Tagesberichte: '+error.message));
refreshReports();
setInterval(refreshReports,15*60*1000);
if (paper) {
  const refreshPaper=()=>paper.poll().catch(error=>console.warn('Paper-Sitzung: '+error.message));
  void refreshPaper();
  setInterval(refreshPaper,60000);
}
if (process.env.UNFEAL_LAB_X==='1' && process.env.MEME_DESK_X_BEARER_TOKEN) {
  const observe=()=>Promise.all(Object.keys(keywords).map(xPosts));
  void observe();
  setInterval(observe,30*60*1000);
}
