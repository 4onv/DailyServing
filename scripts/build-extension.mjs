import { cp, mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = path.join(root, 'releases', 'chrome');
await readFile(path.join(root, 'www', 'index.html'));
await mkdir(out, { recursive: true });
for (const folder of ['www', 'extension']) {
  await cp(path.join(root, folder), out, { recursive: true });
}
const manifest = JSON.parse(await readFile(path.join(out, 'manifest.json')));
for (const entry of [manifest.side_panel.default_path, manifest.background.service_worker, ...Object.values(manifest.icons)]) {
  await readFile(path.join(out, entry));
}
console.log('Chrome unpacked side panel: ' + out);
