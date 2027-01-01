// Some libraries ship editable files rather than an npm package. Install only
// the pinned sources, including their license notices. Never run upstream scripts.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const root = join(import.meta.dirname, '.components');
const manifest = JSON.parse(await readFile(join(import.meta.dirname, 'components.lock.json'), 'utf8'));
const check = process.argv.includes('--check');
const digest = data => createHash('sha256').update(data).digest('hex');

async function load([name, { url, sha256 }]) {
  if (!/^[\w-]+(?:\/[\w-]+)*(?:\.tsx|\.md)?$/.test(name) ||
      !/^https:\/\/raw\.githubusercontent\.com\/[\w-]+\/[\w-]+\/[0-9a-f]{40}\//.test(url)) {
    throw new Error('Invalid source in components.lock.json: ' + name);
  }
  const file = join(root, name);
  try {
    if (digest(await readFile(file)) !== sha256) {
      throw new Error('Local component changed. Back up or move it before reinstalling: ' + name);
    }
    return;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (check) throw new Error('Missing ' + name + '. Run npm run components first.');
  }
  const response = await fetch(url, { signal: AbortSignal.timeout(45000), redirect: 'error' });
  if (!response.ok) throw new Error(name + ' returned HTTP ' + response.status);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (digest(bytes) !== sha256) throw new Error('Unexpected contents for ' + name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, bytes, { flag: 'wx' });
}

const entries = Object.entries(manifest);
await Promise.all(entries.map(load));
console.log('Verified ' + entries.length + ' pinned component, support and license files.');
