import {readFileSync} from 'node:fs';

const [tag, path='CHANGELOG.md']=process.argv.slice(2);
if (!/^v\d+\.\d+\.\d+$/.test(tag??'')) throw Error('Expected a release tag such as v1.6.0.');

const lines=readFileSync(path,'utf8').split(/\r?\n/);
const heading='## ['+tag+'](';
const starts=lines.flatMap((line,index)=>line.startsWith(heading)?[index]:[]);
if (starts.length!==1) throw Error('Expected exactly one CHANGELOG.md entry for '+tag+'.');
const start=starts[0];
const next=lines.findIndex((line,index)=>index>start && line.startsWith('## '));
const section=lines.slice(start+1,next<0?undefined:next).join('\n').trim();
if (!section.split('\n').some(line=>/^[-*] +\S/.test(line))) {
  throw Error('The changelog entry for '+tag+' needs a bullet describing the changes.');
}
process.stdout.write('## In dieser Version\n\n'+section+'\n');
