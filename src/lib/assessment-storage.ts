import { promises as fs, createReadStream } from 'fs';
import path from 'path';

/**
 * Private media storage for onboarding artifacts (signed PDFs, recordings, audio clips).
 * Files live on disk under ASSESSMENT_STORAGE_DIR (mount a persistent volume there in production).
 * Keys are relative POSIX paths; nothing here is ever served without an authenticated API route.
 */
const ROOT = path.resolve(process.env.ASSESSMENT_STORAGE_DIR || path.join(process.cwd(), '.assessment-storage'));

function resolveKey(key: string): string {
  if (!key || key.includes('\0')) throw new Error('Invalid storage key');
  const full = path.resolve(ROOT, key);
  if (full !== ROOT && !full.startsWith(ROOT + path.sep)) throw new Error('Invalid storage key');
  return full;
}

export async function putObject(key: string, data: Buffer | Uint8Array): Promise<void> {
  const full = resolveKey(key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.writeFile(full, data);
}

export async function appendObject(key: string, data: Buffer | Uint8Array): Promise<void> {
  const full = resolveKey(key);
  await fs.mkdir(path.dirname(full), { recursive: true });
  await fs.appendFile(full, data);
}

export async function getObject(key: string): Promise<Buffer> {
  return fs.readFile(resolveKey(key));
}

export async function objectExists(key: string): Promise<boolean> {
  try {
    await fs.access(resolveKey(key));
    return true;
  } catch {
    return false;
  }
}

export async function objectSize(key: string): Promise<number> {
  return (await fs.stat(resolveKey(key))).size;
}

export async function listObjects(prefix: string): Promise<string[]> {
  const dir = resolveKey(prefix);
  try {
    const names = await fs.readdir(dir);
    return names.sort();
  } catch {
    return [];
  }
}

export async function deletePrefix(prefix: string): Promise<void> {
  await fs.rm(resolveKey(prefix), { recursive: true, force: true });
}

export async function deleteObject(key: string): Promise<void> {
  await fs.rm(resolveKey(key), { force: true });
}

/** Concatenate chunk files (sorted by numeric name) into a single object, then remove the chunk dir. */
export async function concatChunks(chunkDirKey: string, targetKey: string): Promise<number> {
  const dir = resolveKey(chunkDirKey);
  const names = (await fs.readdir(dir)).filter((n) => /^\d+\.chunk$/.test(n)).sort((a, b) => parseInt(a) - parseInt(b));
  const target = resolveKey(targetKey);
  await fs.mkdir(path.dirname(target), { recursive: true });
  const handle = await fs.open(target, 'w');
  let total = 0;
  try {
    for (const name of names) {
      const buf = await fs.readFile(path.join(dir, name));
      await handle.write(buf);
      total += buf.length;
    }
  } finally {
    await handle.close();
  }
  await fs.rm(dir, { recursive: true, force: true });
  return total;
}

/** Build a Response streaming an object, with HTTP Range support (needed for video seeking). */
export async function streamObject(key: string, mimeType: string, rangeHeader: string | null, downloadName?: string): Promise<Response> {
  let size: number;
  try {
    size = await objectSize(key);
  } catch {
    return new Response('Not found', { status: 404 });
  }
  const full = resolveKey(key);
  const headers: Record<string, string> = {
    'Content-Type': mimeType,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'private, no-store',
  };
  if (downloadName) headers['Content-Disposition'] = `attachment; filename="${downloadName.replace(/[^\w.\- ]/g, '_')}"`;

  let start = 0;
  let end = size - 1;
  let status = 200;
  if (rangeHeader) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (m) {
      if (m[1] !== '') start = parseInt(m[1], 10);
      if (m[2] !== '') end = parseInt(m[2], 10);
      if (m[1] === '' && m[2] !== '') {
        start = Math.max(0, size - parseInt(m[2], 10));
        end = size - 1;
      }
      if (start > end || start >= size) {
        return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
      }
      end = Math.min(end, size - 1);
      status = 206;
      headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
    }
  }
  headers['Content-Length'] = String(end - start + 1);
  const nodeStream = createReadStream(full, { start, end });
  const body = new ReadableStream({
    start(controller) {
      nodeStream.on('data', (chunk) => controller.enqueue(new Uint8Array(chunk as Buffer)));
      nodeStream.on('end', () => controller.close());
      nodeStream.on('error', (err) => controller.error(err));
    },
    cancel() {
      nodeStream.destroy();
    },
  });
  return new Response(body, { status, headers });
}
