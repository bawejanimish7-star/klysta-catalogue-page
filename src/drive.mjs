// Reads the link-shared folder through the Google Drive API.
// Error messages here never include web addresses, file names or the key, because the logs are public.
import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const FOLDER = 'application/vnd.google-apps.folder';
const PDF = 'application/pdf';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function drive({ key, base = 'https://www.googleapis.com', retryMs = 2000 }) {
  const call = async (path, timeout) => {
    for (let attempt = 1; ; attempt++) {
      let status = 'no connection', reason = '';
      try {
        const res = await fetch(base + path, { headers: { 'X-Goog-Api-Key': key }, signal: AbortSignal.timeout(timeout) });
        if (res.ok) return res;
        status = res.status;
        reason = (await res.json().catch(() => null))?.error?.errors?.[0]?.reason ?? '';
        reason = /^\w{1,40}$/.test(reason) ? ` ${reason}` : '';
      } catch { /* network trouble: try again */ }
      const temporary = typeof status === 'string' || status === 429 || status >= 500 || /rateLimit/i.test(reason);
      if (!temporary || attempt === 4) throw new Error(`Google Drive did not answer properly (${status}${reason})`);
      await sleep(retryMs * 2 ** (attempt - 1));
    }
  };

  const children = async (id) => {
    const found = [];
    let page = '';
    do {
      const q = new URLSearchParams({
        q: `'${id}' in parents and trashed = false`, pageSize: '1000',
        fields: 'nextPageToken,files(id,name,mimeType,md5Checksum)',
        supportsAllDrives: 'true', includeItemsFromAllDrives: 'true',
      });
      if (page) q.set('pageToken', page);
      const body = await (await call(`/drive/v3/files?${q}`, 60_000)).json();
      if (!Array.isArray(body.files)) throw new Error('Google Drive sent an incomplete list');
      found.push(...body.files);
      page = body.nextPageToken;
    } while (page);
    return found;
  };

  return {
    // Every PDF under the root, with the folder it sits in. Skips names starting with "_" and excluded entries.
    async listPdfs(root, isExcluded) {
      const pdfs = [], visited = new Set([root]);
      const walk = async (folder) => {
        for (const f of await children(folder.id)) {
          if (f.name.trim().startsWith('_') || isExcluded(f)) continue;
          if (f.mimeType === FOLDER && !visited.has(f.id)) {
            visited.add(f.id);
            await walk(f);
          } else if (f.mimeType === PDF) {
            pdfs.push({ id: f.id, name: f.name, md5: f.md5Checksum ?? '', folderId: folder.id, folderName: folder.name });
          }
        }
      };
      await walk({ id: root, name: '' });
      return [...new Map(pdfs.map((p) => [p.id, p])).values()];
    },

    async download(id, md5, file) {
      const res = await call(`/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, 15 * 60_000);
      const hash = createHash('md5');
      await pipeline(Readable.fromWeb(res.body), new Transform({ transform(c, _, done) { hash.update(c); done(null, c); } }), createWriteStream(file));
      if (md5 && hash.digest('hex') !== md5) throw new Error('the download was incomplete');
    },

    // Google's own picture of page 1, used only if ours cannot be made.
    async thumbnail(id) {
      const { thumbnailLink } = await (await call(`/drive/v3/files/${id}?fields=thumbnailLink&supportsAllDrives=true`, 30_000)).json();
      if (!thumbnailLink) return null;
      const res = await fetch(thumbnailLink.replace(/=s\d+$/, '=s1000'), { signal: AbortSignal.timeout(30_000) });
      return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
    },
  };
}
