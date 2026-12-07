export const installedVersion='1.1.0';
export const defaultRepository='unfeal/Unfeal-Trade_AI';

export function newerVersion(tag, installed=installedVersion) {
  const parse=value=>/^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value)?.slice(1).map(Number);
  const candidate=parse(tag), current=parse(installed);
  if (!candidate || !current || ![...candidate,...current].every(Number.isSafeInteger)) return false;
  const different=candidate.findIndex((part,i)=>part!==current[i]);
  return different>=0 && candidate[different]>current[different];
}

export function latestUpdate(release, repo) {
  if (release.draft || release.prerelease || !newerVersion(release.tag_name)) return null;
  const url='https://github.com/'+repo+'/releases/tag/'+encodeURIComponent(release.tag_name);
  const assetUrl='https://github.com/'+repo+'/releases/download/'+encodeURIComponent(release.tag_name)+'/memecoin-desk-mobile.zip';
  const download=Array.isArray(release.assets) && release.assets.some(asset=>asset?.browser_download_url===assetUrl) ? assetUrl : null;
  const apkUrl=url.replace('/releases/tag/','/releases/download/')+'/unfeal-trading-ai.apk';
  const apk=Array.isArray(release.assets) && release.assets.some(asset=>asset?.browser_download_url===apkUrl) ? apkUrl : null;
  return {version:release.tag_name.replace(/^v/,''),url,download,apk};
}
