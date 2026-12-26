// Small private JSON files: Vercel Blob when deployed, the .data folder on your own computer.
import { mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { del, get, list, put } from '@vercel/blob';

const deployed = Boolean(process.env.VERCEL);
const file = name => new URL(`../.data/${name.replaceAll('/', '_')}`, import.meta.url);

export async function read(name) {
  if (!deployed) return readFile(file(name), 'utf8').then(JSON.parse, () => null);
  const found = await get(name, { access: 'private', useCache: false });
  return found?.stream ? JSON.parse(await new Response(found.stream).text()) : null;
}
export async function write(name, data, overwrite = true) {
  const text = JSON.stringify(data);
  if (deployed) return void await put(name, text, { access: 'private', contentType: 'application/json', addRandomSuffix: false, allowOverwrite: overwrite });
  await mkdir(new URL('../.data/', import.meta.url), { recursive: true });
  await writeFile(file(name), text, { flag: overwrite ? 'w' : 'wx' });
}
export async function remove(name) {
  if (deployed) await del(name); else await rm(file(name), { force: true });
}
export async function names(folder) {
  if (deployed) return (await list({ prefix: `${folder}/`, limit: 1000 })).blobs.map(b => b.pathname);
  return (await readdir(new URL('../.data/', import.meta.url)).catch(() => [])).filter(n => n.startsWith(`${folder}_`)).map(n => n.replace('_', '/'));
}
