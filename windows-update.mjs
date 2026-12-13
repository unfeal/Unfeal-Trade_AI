import {createHash} from 'node:crypto';
import {writeFile,rename,rm} from 'node:fs/promises';
import {defaultRepository,latestUpdate} from './app-release.mjs';

export async function stageWindowsUpdate(file,request=fetch){
  const releaseResponse=await request('https://api.github.com/repos/'+defaultRepository+'/releases/latest',
    {signal:AbortSignal.timeout(12000),redirect:'error'});
  if(!releaseResponse.ok) throw Error('GitHub-Release nicht erreichbar.');
  const release=await releaseResponse.json();
  const update=latestUpdate(release,defaultRepository);
  const url=update?.url.replace('/releases/tag/','/releases/download/')+'/unfeal-trading-ai.exe';
  const asset=update&&release.assets?.find(item=>item.browser_download_url===url);
  if(!asset || !/^sha256:[a-f0-9]{64}$/.test(asset.digest) || asset.size<1024 || asset.size>100_000_000)
    throw Error('Für Windows steht noch kein geprüftes Update bereit.');
  const response=await request(url,{signal:AbortSignal.timeout(120000)});
  if(!response.ok || !response.body) throw Error('Windows-Download fehlgeschlagen.');
  const chunks=[];
  const hash=createHash('sha256');
  let size=0;
  for await(const chunk of response.body){
    size+=chunk.byteLength;
    if(size>asset.size) throw Error('Ungültige Dateigröße.');
    hash.update(chunk);
    chunks.push(chunk);
  }
  if(size!==asset.size || 'sha256:'+hash.digest('hex')!==asset.digest)
    throw Error('Prüfsumme der Windows-Datei stimmt nicht.');
  const pending=file+'.tmp';
  try{
    await writeFile(pending,Buffer.concat(chunks,size),{flag:'wx'});
    await rename(pending,file);
  }catch(error){
    await rm(pending,{force:true}).catch(()=>{});
    throw error;
  }
  return update.version;
}
