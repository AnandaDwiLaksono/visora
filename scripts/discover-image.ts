import { mkdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';

const base = 'http://127.0.0.1:20128/v1';
// Bypass system proxy for loopback-only discovery. No authorization or model in POST.
const probe = (path: string, post = false) => {
  try {
    const raw = execFileSync('curl', ['--noproxy', '*', '--max-time', '12', '-sS', '-w', '\n%{http_code}', ...(post ? ['-H', 'Content-Type: application/json', '-d', '{}'] : []), base + path], { encoding: 'utf8', maxBuffer: 4_000_000, stdio: ['ignore', 'pipe', 'pipe'] });
    const last = raw.lastIndexOf('\n');
    return { status: Number(raw.slice(last + 1)), text: raw.slice(0, last) };
  } catch (error) {
    if ((error as { status?: number }).status === 28) return { status: null, text: '', error: 'timeout' };
    throw error;
  }
};
const listSchema = z.object({ data: z.array(z.object({ id: z.string() })) });
const readIds = (result: ReturnType<typeof probe>) => result.status === 200 ? listSchema.parse(JSON.parse(result.text)).data.map(x => x.id) : [];
const catalog = probe('/models');
const ids = readIds(catalog);
const imageCatalog = probe('/models/image');
const imageIds = readIds(imageCatalog);
const modelInfo = ['cx/gpt-6.2-sol', ...new Set(imageIds)].map(id => {
  const response = probe(`/models/info?id=${encodeURIComponent(id)}`);
  if (response.status !== 200) return { id, httpStatus: response.status, error: response.error };
  const metadata = z.object({ kind: z.string(), owned_by: z.string(), endpoint: z.string(), params: z.array(z.string()).optional(), capabilities: z.array(z.string()).optional() }).parse(JSON.parse(response.text));
  return { id, httpStatus: response.status, ...metadata };
});
const routes = ['generations', 'edits'].map(name => {
  const path = `/images/${name}`;
  const get = probe(path), post = probe(path, true);
  return { path, get: get.status, getError: get.error, postWithoutModelOrCredentials: post.status, postError: post.error };
});
const evidence = { date: new Date().toISOString(), base, catalog: { httpStatus: catalog.status, error: catalog.error, listed: catalog.status === 200 ? ids.length : null }, imageCatalog: { httpStatus: imageCatalog.status, error: imageCatalog.error, listed: imageCatalog.status === 200 ? imageIds.length : null, unique: imageCatalog.status === 200 ? new Set(imageIds).size : null }, modelInfo, routes, upstreamGeneration: 'NOT_RUN: discovery only', upstreamEditing: 'NOT_RUN: discovery only', sentImage: false };
const folder = 'artifacts/visora-mvp31';
await mkdir(folder, { recursive: true });
await writeFile(`${folder}/9router-image-discovery.json`, JSON.stringify(evidence, null, 2));
console.log(evidence);
