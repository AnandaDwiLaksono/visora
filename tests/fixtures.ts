import assert from 'node:assert/strict';
import { once } from 'node:events';
import type { ViteDevServer } from 'vite';
import { mkdir, mkdtemp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { crc32, deflateSync } from 'node:zlib';

export async function testWorkspace() {
  const root = resolve('artifacts');
  await mkdir(root, { recursive: true });
  return mkdtemp(`${root}/visora-test-`);
}

export async function listenLoopback(server: ViteDevServer) {
  // Vite substitutes its default port for 0; the HTTP listener uses an ephemeral port.
  const http = server.httpServer!;
  const listening = once(http, 'listening');
  http.listen(0, '127.0.0.1');
  await listening;
  const address = http.address();
  assert.ok(address && typeof address === 'object');
  return `http://127.0.0.1:${address.port}`;
}

// Real RGB PNGs, with no photo or generated-person evidence. Color tags distinguish slots.
export function testPng(width: number, height: number, tag = 0) {
  const chunk = (name: string, bytes: Buffer) => {
    const data = Buffer.concat([Buffer.from(name), bytes]);
    const size = Buffer.alloc(4), crc = Buffer.alloc(4);
    size.writeUInt32BE(bytes.length); crc.writeUInt32BE(crc32(data));
    return Buffer.concat([size, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width); ihdr.writeUInt32BE(height, 4); ihdr[8] = 8; ihdr[9] = 2;
  const stride = width * 3 + 1, scanlines = Buffer.alloc(height * stride);
  for (let y = 0; y < height; y++) scanlines.fill(tag, y * stride + 1, (y + 1) * stride);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(scanlines)), chunk('IEND', Buffer.alloc(0))]);
}
