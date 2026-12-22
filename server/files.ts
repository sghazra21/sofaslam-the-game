import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, resolve, sep } from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

/** Serves files from one folder and nothing outside it. */
export function serveFiles(folder: string) {
  const root = resolve(folder);
  return async (req: IncomingMessage, res: ServerResponse) => {
    const fail = (status: number) => res.writeHead(status, { 'content-type': 'text/plain' }).end(String(status));
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    let path: string;
    try {
      path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    } catch {
      return fail(400);
    }
    if (path === '/') path = '/index.html';
    if (path === '/phone') path = '/phone.html';
    const file = resolve(root, `.${path}`);
    const type = TYPES[extname(file)];
    if (path.includes('\0') || !file.startsWith(root + sep) || !type) return fail(404);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) return fail(404);
    res.writeHead(200, {
      'content-type': type,
      'content-length': info.size,
      'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
      'x-content-type-options': 'nosniff',
      'x-frame-options': 'DENY',
      'referrer-policy': 'no-referrer',
    });
    if (req.method === 'HEAD') return res.end();
    createReadStream(file).on('error', () => res.destroy()).pipe(res);
  };
}
