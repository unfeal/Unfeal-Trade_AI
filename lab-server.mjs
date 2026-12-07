import {createServer} from 'node:http';
import {readFile, mkdir, writeFile, rename} from 'node:fs/promises';
import {market} from './agent-lab.mjs';
import {createSpotWorker} from './spot-worker.mjs';
import {createScanner} from './scanner-server.mjs';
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
  ['coin-scanner.mjs','text/javascript'],['coin-scanner-ui.mjs','text/javascript'],
  ['phantom-swap.mjs','text/javascript'],['unfeal-theme.css','text/css'],['unfeal-motion.mjs','text/javascript'],
  ['app-release.mjs','text/javascript'],['update-ui.mjs','text/javascript'],
  ['sw.js','text/javascript'],['manifest.webmanifest','application/manifest+json'],
  ['icon-192.png','image/png'],['icon-512.png','image/png']
]);
const keywords={BTC:'(BTC OR Bitcoin)',ETH:'(ETH OR Ethereum)',SOL:'(SOL OR Solana)'};
let lastQuery=0;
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
      if (await readFile(file).then(()=>true,error=>{if(error.code==='ENOENT') return false; throw error;})) continue;
      try {
        const day=(await market(coin,'1d')).at(-1);
        if (!day || new Date(day.t).toISOString().slice(0,10)!==utcDay) continue;
        const draft=new URL(utcDay+'-'+coin+'.tmp',reportsDir);
        await writeFile(draft,JSON.stringify({day:utcDay,coin,open:day.o,close:day.c,change:(day.c/day.o-1)*100}));
        await rename(draft,file);
      } catch {
        console.warn('Tagesbericht '+coin+' konnte nicht erstellt werden. Erneuter Versuch beim nächsten Intervall.');
      }
    }
  } finally {
    reporting=false;
  }
}
const server=createServer(async (req,res)=>{
  const send=(code,type,data)=>res.writeHead(code,{'Content-Type':type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-store'}).end(data);
  const url=new URL(req.url,'http://127.0.0.1');
  if (url.pathname==='/api/spot') {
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
    const token=process.env.MEME_DESK_X_BEARER_TOKEN;
    if (!token) return send(503,'text/plain','X API access required');
    if (Date.now()-lastQuery<5000) return send(429,'text/plain','Retry later');
    lastQuery=Date.now();
    const query=new URLSearchParams({query:keywords[coin]+' -is:retweet',max_results:'15','tweet.fields':'created_at'});
    try {
      const upstream=await fetch('https://api.x.com/2/tweets/search/recent?'+query,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(10000)});
      if (!upstream.ok) return send(upstream.status,'text/plain','X API error');
      const {data=[]}=await upstream.json();
      return send(200,'application/json',JSON.stringify(data.map(({text,created_at})=>({text,created_at}))));
    } catch {
      return send(502,'text/plain','X API unavailable');
    }
  }
  const file=url.pathname==='/'?'index.html':url.pathname.slice(1);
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
