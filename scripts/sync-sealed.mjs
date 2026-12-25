import {execFileSync} from 'node:child_process';
import {verify, createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,rmSync} from 'node:fs';
import {selectReleases} from './releases.mjs';

const base='https://data.tmd.pet/phonehub-sealed/';
const pin=Buffer.from('YlhzwQx22gUvBBKMqD6zDwX4iNtXBdRJblIkV5zG7Gw=','base64');
const key=Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),pin]);
const digest=data=>createHash('sha256').update(data).digest('hex');
async function get(name,max){
  const bytes=execFileSync('curl',['-fsS','--proto','=https','--retry','4','--retry-all-errors',
    '--max-time','45','--connect-timeout','8','--max-filesize',String(max),'-H','Cache-Control: no-cache',base+name+(name==='index.json'?'?t='+Date.now():'')],
    {maxBuffer:max+1024});
  if(!bytes.length||bytes.length>max)throw Error('Invalid mirror response');
  return bytes;
}
const index=JSON.parse(await get('index.json',8192));
const data=Buffer.from(index.manifest,'base64');
if(!verify(null,data,{key,type:'spki',format:'der'},Buffer.from(index.signature,'base64')))throw Error('Invalid publication signature');
const {schema,items,verified}=JSON.parse(data);
if(schema!==1||typeof verified!=='boolean'||!Array.isArray(items)||items.length<1||items.length>2)throw Error('Invalid publication');
const {current}=selectReleases('.');
const channels=new Set(), keep=new Map();
const hex=/^[a-f0-9]{64}$/;
for(const item of items){
  const {channel,version,hash,digest:sha256,size}=item;
  if(!['beta','stable'].includes(channel)||channels.has(channel)||!/^\d+\.\d+\.\d+([.-][a-z0-9.-]+)?$/i.test(version)||
     !hex.test(hash)||!hex.test(sha256)||!Number.isSafeInteger(size)||size<29||size>16777244)throw Error('Invalid core descriptor');
  channels.add(channel);
  const path='phonehub/sealed/'+hash+'.bin';
  keep.set(path,{path,size,sha256});
}
const active=items.find(x=>x.channel==='beta')||items[0];
if(current.version!==active.version)throw Error('Awaiting matching signed core');
if(process.argv.includes('--verified')&&!verified)throw Error('Awaiting ESA verification');
mkdirSync('public/phonehub/sealed',{recursive:true});
for(const {path,sha256,size} of keep.values()){
  const dest='public/'+path;
  if(existsSync(dest)&&digest(readFileSync(dest))===sha256)continue;
  const bytes=await get(path.split('/').at(-1),size);
  if(bytes.length!==size||digest(bytes)!==sha256||bytes.readUInt32LE(0)===0x04034b50)throw Error('Invalid sealed payload');
  writeFileSync(dest+'.tmp',bytes);
  renameSync(dest+'.tmp',dest);
}
// Keep the previous encrypted files until the origin has verified ESA, including decryption.
for(const file of current.files.filter(f=>f.path.startsWith('phonehub/sealed/'))){
  if(keep.has(file.path))continue;
  if(verified)rmSync('public/'+file.path,{force:true});
  else keep.set(file.path,file);
}
writeFileSync('sealed-assets.json',JSON.stringify([...keep.values()],null,2)+'\n');
console.log('Signed mirror checked',active.version,verified?'verified':'awaiting ESA verification');
