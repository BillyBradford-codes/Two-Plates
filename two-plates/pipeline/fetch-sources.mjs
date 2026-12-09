#!/usr/bin/env node
// Downloads every source dataset into pipeline/.cache and checks its SHA-256 pin.
// Usage: node pipeline/fetch-sources.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { SOURCES, CACHE, sha256File } from './lib/sources.mjs';

fs.mkdirSync(CACHE, { recursive: true });

function extractFromTar(buf, wanted) {
  let off = 0;
  while (off + 512 <= buf.length) {
    const name = buf.slice(off, off + 100).toString('utf8').replace(/\0.*$/, '');
    if (!name) break;
    const size = parseInt(buf.slice(off + 124, off + 136).toString('utf8').replace(/\0.*$/, '').trim() || '0', 8);
    const prefix = buf.slice(off + 345, off + 500).toString('utf8').replace(/\0.*$/, '');
    const full = prefix ? `${prefix}/${name}` : name;
    if (full === wanted) return buf.slice(off + 512, off + 512 + size);
    off += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error(`${wanted} not found in tarball`);
}

const tgzCache = new Map();
for (const [key, s] of Object.entries(SOURCES)) {
  const dest = path.join(CACHE, s.file);
  if (fs.existsSync(dest) && sha256File(dest) === s.sha256) { console.log(`ok      ${s.file}`); continue; }
  const [url, inner] = s.url.split('#');
  console.log(`fetch   ${s.file} <- ${url}`);
  let body;
  if (inner) {
    if (!tgzCache.has(url)) {
      const res = await fetch(url);
      if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
      tgzCache.set(url, zlib.gunzipSync(Buffer.from(await res.arrayBuffer())));
    }
    body = extractFromTar(tgzCache.get(url), inner);
  } else {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    body = Buffer.from(await res.arrayBuffer());
  }
  fs.writeFileSync(dest, body);
  const h = sha256File(dest);
  if (h !== s.sha256) {
    console.error(`SHA-256 mismatch for ${key}: got ${h} expected ${s.sha256}. The upstream file changed; review it before updating the pin.`);
    process.exitCode = 1;
  } else console.log(`ok      ${s.file}`);
}
