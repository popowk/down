import { createHash, verify } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const launcher = 'phonehub/PhoneHub.exe';
export const fileLimit = 25_000_000;

function parseRelease(data) {
  const release = JSON.parse(data);
  if (release.schema !== 1 || typeof release.version !== 'string' ||
      !/^\d+\.\d+\.\d+(?:-[a-z0-9]+(?:[.-][a-z0-9]+)*)?$/i.test(release.version) ||
      !Array.isArray(release.files)) throw new Error('Invalid PhoneHub Pages release manifest.');

  const paths = new Set();
  for (const file of release.files) {
    if (typeof file.path !== 'string' || !(file.path === launcher || /^phonehub\/sealed\/[0-9a-f]{64}\.bin$/.test(file.path) ||
        /^phonehub\/components\/[a-z0-9-]+(?:\.zip|\/(?:parts\.json|part-\d+\.bin))$/.test(file.path)) ||
        paths.has(file.path) || !Number.isSafeInteger(file.size) || file.size < 1 || file.size > fileLimit ||
        typeof file.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(file.sha256)) {
      throw new Error('Invalid PhoneHub Pages file: ' + file.path);
    }
    paths.add(file.path);
  }
  if (!paths.has(launcher) || paths.size < 2) throw new Error('The release must include the launcher and its components.');
  return release;
}


export function selectReleases(root) {
  const input = JSON.parse(readFileSync(join(root,'pages-assets.json')));
  const sealed = JSON.parse(readFileSync(join(root,'sealed-assets.json')));
  if(!Array.isArray(sealed)||sealed.some(f=>!/^phonehub\/sealed\/[a-f0-9]{64}\.bin$/.test(f.path))) throw Error('Invalid sealed asset');
  input.files = [...input.files.filter(f=>!f.path.startsWith('phonehub/sealed/')), ...sealed];
  const current = parseRelease(JSON.stringify(input));
  const envelope = JSON.parse(readFileSync(join(root,'public/phonehub/latest.json')));
  const body = Buffer.from(envelope.manifest,'base64');
  const key = Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from('Su3zkY8m4VJjPs2sSwVSCvSU6WOzyHbLnVW4Y3Bk8bk=','base64')]);
  if (!verify(null,body,{key,format:'der',type:'spki'},Buffer.from(envelope.signature,'base64'))) throw Error('Catalog signature mismatch');
  const catalog = JSON.parse(body);
  if (current.version !== catalog.main_version || !catalog.required.every(id=>catalog.components.some(c=>c.id===id))) throw Error('Incomplete catalog');
  // Extra entries in pages-assets may be a pending engine or the embedded bootstrap seed.
  const files = new Map(current.files.map(file=>[file.path,file]));
  for (const c of catalog.components) {
    if(c.id==="tools") continue;
    const base = 'phonehub/components/'+c.id+'-'+c.sha256;
    const entry = files.get(base+'.zip');
    if (entry && entry.sha256===c.sha256 && entry.size===c.size) continue;
    if (!files.has(base+'/parts.json')) throw Error('Missing component: '+c.id);
    const parts = [...files.values()].filter(f=>f.path.startsWith(base+'/part-')).sort((a,b)=>a.path.localeCompare(b.path));
    const hash = createHash('sha256');
    let size = 0;
    for (const p of parts) { hash.update(readAsset(root,p)); size+=p.size; }
    if (hash.digest('hex')!==c.sha256 || size!==c.size) throw Error('Invalid parts');
  }
  return {current,files,catalog};
}

export function readAsset(root,file) {
  const data = readFileSync(join(root,'public',file.path));
  if (data.length!==file.size || createHash('sha256').update(data).digest('hex')!==file.sha256)
    throw Error('Asset mismatch: '+file.path);
  return data;
}
