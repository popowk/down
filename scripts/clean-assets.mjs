import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {selectReleases,readAsset} from './releases.mjs';
const {files,catalog}=selectReleases('.');
for(const f of files.values()) readAsset('.',f);
const api=(path,...args)=>execFileSync('gh',['api','repos/popowk/down/'+path,...args],{encoding:'utf8'});
const release=tag=>JSON.parse(api('releases/tags/phonehub-'+tag)).assets;
const sha=b=>'sha256:'+createHash('sha256').update(b).digest('hex');
const expected=sha(readFileSync('public/phonehub/latest.json'));
function check(){
  const latest=release('latest').find(a=>a.name==='latest.json');
  if(latest?.digest!==expected || JSON.parse(api('git/ref/heads/main')).object.sha!==process.env.GITHUB_SHA)
    throw Error('Release changed or not active');
  return latest.created_at;
}
const time=check();
const esa=await fetch('https://down.tmd.pet/phonehub/latest.json',{signal:AbortSignal.timeout(20000),redirect:'error'});
if(!esa.ok||sha(Buffer.from(await esa.arrayBuffer()))!==expected) throw Error('ESA pending');
const assets=release('components');
const keep=new Set([...files.keys()].map(p=>p.split('/').at(-1)));
for(const c of catalog.components){
  const name=c.id+'-'+c.sha256+'.zip';
  if(!assets.some(a=>a.name===name&&a.digest==='sha256:'+c.sha256&&a.size===c.size)) throw Error('Missing '+name);
  keep.add(name);
}
for(const a of assets){
  const m=/^(?:updater-engine|runtime|workbench|agent|libraries|assets)-([a-f0-9]{64})\.zip$/.exec(a.name);
  if(!m||keep.has(a.name)||a.digest!=='sha256:'+m[1]||a.created_at>=time||!Number.isSafeInteger(a.id))continue;
  console.log('Obsolete',a.name);
  if(process.argv.includes('--apply')){check();api('releases/assets/'+a.id,'-X','DELETE');}
}
