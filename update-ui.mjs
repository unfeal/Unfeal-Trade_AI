import {installedVersion,defaultRepository,latestUpdate} from './app-release.mjs';

const get=id=>document.getElementById(id);
const button=get('update-check');
const status=get('update-status');
const dialog=get('update-dialog');
const dismissalKey='memecoin-update-dismissed';
let lastCheck=0, busy=false, shownVersion;

get('app-version').textContent='Version '+installedVersion;
dialog.addEventListener('close',()=>{
  try {localStorage.setItem(dismissalKey,shownVersion);} catch {}
});

async function fetchUpdate() {
  const local=await fetch('./api/update',{cache:'no-store',signal:AbortSignal.timeout(6000)}).catch(()=>null);
  if (local?.ok && local.headers.get('content-type')?.includes('application/json')) return (await local.json()).update;
  const remote=await fetch('https://api.github.com/repos/'+defaultRepository+'/releases/latest',{signal:AbortSignal.timeout(6000)});
  if (!remote.ok) throw Error('GitHub meldet HTTP '+remote.status);
  return latestUpdate(await remote.json(),defaultRepository);
}

async function checkUpdate(manual=false) {
  if (busy || (!manual && (document.hidden || Date.now()-lastCheck<15*60000))) return;
  busy=true;
  lastCheck=Date.now();
  button.disabled=true;
  if (manual) status.textContent='Suche nach Updates …';
  try {
    const update=await fetchUpdate();
    const release=update?.url?.match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/tag\/(v?\d+\.\d+\.\d+)$/);
    if (!release || update.version!==release[1].replace(/^v/,'')) {
      if (manual) status.textContent='Du nutzt die aktuelle Version.';
      return;
    }
    let dismissed;
    try {dismissed=localStorage.getItem(dismissalKey);} catch {}
    if ((!manual && dismissed===update.version) || dialog.open) return;
    shownVersion=update.version;
    get('update-version').textContent='Version '+update.version+' ist verfügbar. Installiert ist '+installedVersion+'.';
    get('update-link').href=update.url;
    const download=get('update-download');
    const isAndroid=location.hostname==='appassets.androidplatform.net';
    const filename=isAndroid?'unfeal-trading-ai.apk':'memecoin-desk-mobile.zip';
    const expected=update.url.replace('/releases/tag/','/releases/download/')+'/'+filename;
    download.textContent=isAndroid?'APK herunterladen':'App-Dateien herunterladen';
    download.hidden=(isAndroid?update.apk:update.download)!==expected;
    if (!download.hidden) download.href=expected;
    status.textContent='';
    dialog.showModal();
  } catch {
    if (manual) status.textContent='Update-Suche fehlgeschlagen. Prüfe deine Verbindung zu GitHub.';
  } finally {
    button.disabled=false;
    busy=false;
  }
}
button.addEventListener('click',()=>checkUpdate(true));
void checkUpdate();
setInterval(checkUpdate,15*60000);
document.addEventListener('visibilitychange',()=>checkUpdate());
