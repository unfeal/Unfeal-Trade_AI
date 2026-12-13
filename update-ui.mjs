import {installedVersion,defaultRepository,latestUpdate,newerVersion} from './app-release.mjs';

const get=id=>document.getElementById(id);
const button=get('update-check');
const status=get('update-status');
const dialog=get('update-dialog');
const download=get('update-download');
const releaseLink=get('update-link');
const notes=document.createElement('section');
notes.className='update-notes';
notes.hidden=true;
const notesTitle=document.createElement('h3');
notesTitle.textContent='In dieser Version';
const notesList=document.createElement('ul');
notes.append(notesTitle,notesList);
get('update-version').after(notes);
const isAndroid=location.hostname==='appassets.androidplatform.net';
const interval=15*60000;
const dismissalKey='memecoin-update-dismissed';
let nextCheck=0, busy=false, shownVersion, applying=false;
const install=document.createElement('button');
install.type='button';
install.textContent='Jetzt aktualisieren';
install.hidden=true;
const installStatus=document.createElement('p');
installStatus.setAttribute('role','status');
download.before(install,installStatus);
window.unfealUpdateStatus=message=>{
  install.disabled=false;
  installStatus.textContent=message;
};

async function installWindows(){
  if(applying) return;
  applying=true;
  install.disabled=true;
  installStatus.textContent='Update wird heruntergeladen und geprüft …';
  try{
    const response=await fetch('./api/windows-update',{method:'POST',signal:AbortSignal.timeout(150000)});
    if(!response.ok) throw Error(await response.text());
    const {version}=await response.json();
    installStatus.textContent='Die App startet neu …';
    for(let attempt=0;attempt<25;attempt++){
      await new Promise(resolve=>setTimeout(resolve,1000));
      const source=await fetch('./app-release.mjs',{cache:'no-store',signal:AbortSignal.timeout(1500)})
        .then(result=>result.ok?result.text():'').catch(()=>'');
      if(source.includes("installedVersion='"+version+"'")){location.reload();return;}
    }
    throw Error('Der Neustart konnte nicht bestätigt werden. Öffne die Windows-App erneut.');
  }catch(error){
    installStatus.textContent=error.message;
    applying=false;
    install.disabled=false;
  }
}
install.addEventListener('click',installWindows);

get('app-version').textContent='Version '+installedVersion;
if (isAndroid) {
  download.removeAttribute('target');
  releaseLink.removeAttribute('target');
}
dialog.addEventListener('close',()=>{
  try {localStorage.setItem(dismissalKey,shownVersion);} catch {}
});

async function fetchUpdate() {
  if (!isAndroid) {
    const data=await fetch('./api/update',{cache:'no-store',signal:AbortSignal.timeout(3000)})
      .then(response=>response.ok && response.headers.get('content-type')?.includes('application/json') ? response.json() : null)
      .catch(()=>null);
    if (data && Object.hasOwn(data,'update')) return data.update;
  }
  const remote=await fetch('https://api.github.com/repos/'+defaultRepository+'/releases/latest',{
    cache:'no-store',signal:AbortSignal.timeout(8000)
  });
  if (!remote.ok) throw Error('GitHub meldet HTTP '+remote.status);
  return latestUpdate(await remote.json(),defaultRepository);
}

async function checkUpdate(manual=false) {
  if (busy || (!manual && (document.hidden || Date.now()<nextCheck))) return;
  busy=true;
  button.disabled=true;
  if (manual) status.textContent='Suche nach Updates …';
  try {
    const update=await fetchUpdate();
    nextCheck=Date.now()+interval;
    const release=update?.url?.match(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/tag\/(v?\d+\.\d+\.\d+)$/);
    if (!release || update.version!==release[1].replace(/^v/,'') || !newerVersion(update.version)) {
      if (manual) status.textContent='Du nutzt die aktuelle Version.';
      return;
    }
    let dismissed;
    try {dismissed=localStorage.getItem(dismissalKey);} catch {}
    if ((!manual && dismissed===update.version) || dialog.open) return;
    shownVersion=update.version;
    get('update-version').textContent='Version '+update.version+' ist verfügbar. Installiert ist '+installedVersion+'.';
    const summary=Array.isArray(update.notes) ? update.notes.filter(item=>typeof item==='string' && item.trim()).slice(0,4) : [];
    notesList.replaceChildren(...summary.map(item=>{
      const line=document.createElement('li');
      line.textContent=item.trim().slice(0,180);
      return line;
    }));
    notes.hidden=summary.length===0;
    releaseLink.href=update.url;
    const filename=isAndroid?'unfeal-trading-ai.apk':'memecoin-desk-mobile.zip';
    const expected=update.url.replace('/releases/tag/','/releases/download/')+'/'+filename;
    download.textContent=isAndroid?'APK herunterladen':'App-Dateien herunterladen';
    download.hidden=(isAndroid?update.apk:update.download)!==expected;
    if (!download.hidden) download.href=expected;
    else download.removeAttribute('href');
    const windows=!isAndroid && update.exe && location.origin==='http://127.0.0.1:8787' &&
      await fetch('./api/windows-update',{signal:AbortSignal.timeout(1500)})
        .then(response=>response.ok).catch(()=>false);
    install.hidden=!windows;
    get('update-android').hidden=!(isAndroid&&!download.hidden);
    installStatus.textContent='';
    if(windows) download.hidden=true;
    status.textContent='';
    dialog.showModal();
  } catch {
    nextCheck=Date.now()+60000;
    if (manual) status.textContent='Update-Suche fehlgeschlagen. Prüfe deine Verbindung zu GitHub.';
  } finally {
    button.disabled=false;
    busy=false;
  }
}
button.addEventListener('click',()=>checkUpdate(true));
void checkUpdate();
setInterval(checkUpdate,interval);
document.addEventListener('visibilitychange',()=>checkUpdate());
window.addEventListener('online',()=>{
  nextCheck=0;
  void checkUpdate();
});
