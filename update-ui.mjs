import {installedVersion,defaultRepository,latestUpdate} from './app-release.mjs';

let lastCheck=0;
async function checkUpdate() {
  if (document.hidden || Date.now()-lastCheck<15*60000) return;
  lastCheck=Date.now();
  try {
    let response=await fetch('./api/update',{cache:'no-store',signal:AbortSignal.timeout(6000)});
    let update;
    if (response.ok && response.headers.get('content-type')?.includes('application/json')) {
      ({update}=await response.json());
    } else {
      response=await fetch('https://api.github.com/repos/'+defaultRepository+'/releases/latest',{signal:AbortSignal.timeout(6000)});
      if (!response.ok) return;
      update=latestUpdate(await response.json(),defaultRepository);
    }
    if (!update || !/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/tag\/v?\d+\.\d+\.\d+$/.test(update.url)) return;
    if (localStorage.getItem('memecoin-update-dismissed')===update.version) return;
    const dialog=document.getElementById('update-dialog');
    if (dialog.open) return;
    document.getElementById('update-version').textContent='Version '+update.version+' ist verfügbar. Installiert ist '+installedVersion+'.';
    document.getElementById('update-link').href=update.url;
    dialog.showModal();
    dialog.addEventListener('close',()=>localStorage.setItem('memecoin-update-dismissed',update.version),{once:true});
  } catch {
    // The app remains usable when GitHub is unavailable.
  }
}
void checkUpdate();
setInterval(checkUpdate,15*60000);
document.addEventListener('visibilitychange',checkUpdate);
