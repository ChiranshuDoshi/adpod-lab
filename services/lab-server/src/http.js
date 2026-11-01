import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.mp4': 'video/mp4', '.m4s': 'video/iso.segment',
};

export function send(res, status, type, body, headers = {}) {
  res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', ...headers });
  res.end(body);
}
export const sendJson = (res, value, status = 200) => send(res, status, 'application/json', JSON.stringify(value));
export const sendXml = (res, xml) => send(res, 200, 'application/xml; charset=utf-8', xml);

export async function readJson(req, limit = 262_144) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, 'body too large');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'body is not valid JSON');
  }
}

/** Serve one file under `root`, with byte ranges because video players need them. */
export async function sendFile(req, res, root, relativePath) {
  let clean;
  try {
    clean = normalize(decodeURIComponent(relativePath));
  } catch {
    throw new HttpError(400, 'bad path');
  }
  const path = join(root, clean);
  if (clean.includes('\0') || !path.startsWith(root.endsWith(sep) ? root : root + sep)) throw new HttpError(404, 'not found');
  const info = await stat(path).catch(() => null);
  if (!info?.isFile()) throw new HttpError(404, 'not found');

  const headers = { 'content-type': TYPES[extname(path)] ?? 'application/octet-stream', 'accept-ranges': 'bytes', 'cache-control': 'no-cache' };
  const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '');
  let start = 0;
  let end = info.size - 1;
  if (range && (range[1] || range[2])) {
    if (range[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else {
      start = Math.max(0, info.size - Number(range[2]));
    }
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${info.size}` });
      res.end();
      return;
    }
    headers['content-range'] = `bytes ${start}-${end}/${info.size}`;
  }
  res.writeHead(headers['content-range'] ? 206 : 200, { ...headers, 'content-length': info.size ? end - start + 1 : 0 });
  if (req.method === 'HEAD' || !info.size) {
    res.end();
    return;
  }
  createReadStream(path, { start, end }).on('error', () => res.destroy()).pipe(res);
}
