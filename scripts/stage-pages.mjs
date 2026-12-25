import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileLimit, launcher, readAsset, selectReleases } from './releases.mjs';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const source = join(root, 'public');
const output = join(root, 'dist');
const componentRoot = join(source, 'phonehub', 'components');
const archiveRoot = join(source, 'phonehub', 'versions');
const packageLimit = 1_024_000_000;
const { current, files } = selectReleases(root);

if (dirname(output) !== root) throw new Error('Invalid Pages output directory.');
rmSync(output, { recursive: true, force: true });
cpSync(source, output, {
  recursive: true,
  filter: (path) => path !== join(source,'phonehub','sealed') && path !== componentRoot && path !== archiveRoot && path !== join(source, launcher)
});
for (const file of files.values()) {
  const target = join(output, file.path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, readAsset(root, file));
}

let count = 0;
let bytes = 0;
for (const entry of readdirSync(output, { recursive: true, withFileTypes: true })) {
  if (entry.isDirectory()) continue;
  const size = statSync(join(entry.parentPath, entry.name)).size;
  if (size > fileLimit) throw new Error('ESA file size limit exceeded: ' + entry.name);
  count++;
  bytes += size;
}
if (count > 2_000 || bytes > packageLimit) throw new Error('ESA Pages package limit exceeded.');
const versions = [current.version].filter(Boolean).join(', ');
console.log(`Staged PhoneHub ${versions}: ${count} files, ${bytes} bytes.`);
