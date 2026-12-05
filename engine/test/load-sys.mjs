// Load a sysroot laid out on disk into the {"/sys/...": bytes} map the engine expects.
import fs from 'node:fs';
import path from 'node:path';
export function readDirInto(files, dir, prefix) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) readDirInto(files, p, prefix + '/' + e.name);
    else if (e.isFile()) files[prefix + '/' + e.name] = new Uint8Array(fs.readFileSync(p));
  }
  return files;
}
