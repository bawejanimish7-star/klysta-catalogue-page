// Brings the page in step with Google Drive. Run by .github/workflows/update.yml.
// Logs are public: print counts and IDs of listed catalogues only, never excluded items or secrets.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { drive } from './drive.mjs';
import { makeCover } from './images.mjs';
import { renderPage } from './page.mjs';
import { tidy } from './titles.mjs';

const run = promisify(execFile);
const env = process.env;
const DATA = env.DATA_DIR || 'data', SITE = env.SITE_DIR || 'site';
const MAX_TRIES = 3; // a PDF that cannot be turned into a cover is not downloaded again and again
const HEARTBEAT_DAYS = 40; // GitHub pauses schedules after 60 quiet days
const hashOf = (s) => createHash('sha256').update(s).digest('hex');

function arrange(pdfs, config) {
  const sectionOfFolder = new Map(config.folders.map((f) => [f.hash, f.section]));
  const seeds = new Map(config.catalogues.map((c, i) => [c.id, { ...c, order: i }]));
  const sections = config.sections.map((s) => ({ ...s, items: [] }));
  const byId = new Map(sections.map((s) => [s.id, s]));
  const extra = (title) => {
    const base = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'section';
    const id = 'x-' + base;
    if (!byId.has(id)) { const s = { id, title, items: [] }; byId.set(id, s); sections.push(s); }
    return byId.get(id);
  };
  const loose = [];
  for (const p of pdfs) {
    const seed = seeds.get(p.id), folder = hashOf(p.folderId);
    const item = { id: p.id, md5: p.md5, title: seed?.driveName === p.name ? seed.title : tidy(p.name), order: seed?.order ?? Infinity };
    const mapped = seed?.section && seed.folderHash === folder ? seed.section : sectionOfFolder.get(folder);
    if (mapped) byId.get(mapped).items.push(item);
    else if (!p.folderName) loose.push(item);
    else extra(tidy(p.folderName)).items.push(item);
  }
  if (loose.length) sections.push({ id: 'more', title: 'More catalogues', items: loose });
  for (const s of sections) s.items.sort((a, b) => (a.order === b.order ? 0 : a.order - b.order) || a.title.localeCompare(b.title, 'en', { numeric: true }));
  return sections.filter((s) => s.items.length);
}

async function coverFor(item, api, tmp) {
  const pdf = join(tmp, item.id + '.pdf'), png = join(tmp, item.id);
  const file = `${item.id}-${hashOf(item.md5).slice(0, 8)}.webp`;
  try {
    let picture;
    try {
      await api.download(item.id, item.md5, pdf);
      await run(env.PDFTOPPM || 'pdftoppm', ['-f', '1', '-l', '1', '-singlefile', '-cropbox', '-scale-to', '1400', '-png', pdf, png], { timeout: 5 * 60_000 });
      picture = png + '.png';
    } catch (e) {
      console.log(`  ${item.id}: could not make a cover from the PDF (${e.message.startsWith('Google') || e.message.startsWith('the download') ? e.message : 'page 1 would not render'})`);
      picture = await api.thumbnail(item.id).catch(() => null);
      if (!picture) return null;
      console.log(`  ${item.id}: used Google's own picture instead`);
    }
    const { width, height } = await makeCover(picture, join(DATA, 'covers', file));
    return { file, width, height };
  } catch {
    return null;
  } finally {
    rmSync(pdf, { force: true });
    rmSync(png + '.png', { force: true });
  }
}

async function main() {
  for (const name of ['DRIVE_API_KEY', 'ROOT_FOLDER_ID']) if (!env[name]?.trim()) throw new Error(`The GitHub secret ${name} is missing`);
  const config = JSON.parse(readFileSync('config.json', 'utf8'));
  const stateFile = join(DATA, 'state.json');
  const old = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { catalogues: {} };
  mkdirSync(join(DATA, 'covers'), { recursive: true });

  // EXCLUDE_IDS may hold file IDs or exact file names, separated by commas or new lines.
  const excluded = new Set((env.EXCLUDE_IDS || '').split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean));
  const isExcluded = (f) => excluded.has(f.id.toLowerCase()) || excluded.has(f.name.trim().toLowerCase());

  const api = drive({ key: env.DRIVE_API_KEY.trim(), base: env.DRIVE_API_BASE || undefined, retryMs: Number(env.RETRY_MS) || undefined });
  const pdfs = await api.listPdfs(env.ROOT_FOLDER_ID.trim(), isExcluded);
  if (!pdfs.length) throw new Error('Google Drive returned no catalogues. The live page was left as it is');
  const now = new Set(pdfs.map((p) => p.id)), before = Object.keys(old.catalogues);
  const gone = before.filter((id) => !now.has(id));
  if (gone.length > before.length / 2 && env.ALLOW_BIG_REMOVAL !== 'true') {
    throw new Error(`${gone.length} of ${before.length} catalogues have vanished from Drive. The live page was left as it is. If you meant this, run the workflow by hand and tick "Allow a big removal"`);
  }

  const sections = arrange(pdfs, config), items = sections.flatMap((s) => s.items);
  const catalogues = {}, todo = [];
  for (const item of items) {
    const known = old.catalogues[item.id];
    const same = known?.md5 === item.md5 && (!known.cover || existsSync(join(DATA, 'covers', known.cover.file)));
    if (same) catalogues[item.id] = { ...known };
    if (!same || (!known.cover && known.tries < MAX_TRIES)) todo.push(item);
  }
  console.log(`${items.length} catalogues in Drive. PDFs to download: ${todo.length}`);
  if (todo.length) {
    const tmp = mkdtempSync(join(tmpdir(), 'covers-'));
    const queue = [...todo];
    await Promise.all([1, 2, 3].map(async () => {
      for (let item; (item = queue.shift());) {
        const tries = (catalogues[item.id]?.tries ?? 0) + 1;
        const cover = await coverFor(item, api, tmp);
        catalogues[item.id] = cover ? { md5: item.md5, cover } : { md5: item.md5, cover: null, tries };
      }
    }));
    rmSync(tmp, { recursive: true, force: true });
  }

  const page = (updated) => renderPage({
    updated, siteUrl: (env.SITE_URL || 'http://localhost').replace(/\/+$/, '') + '/',
    sections: sections.map((s) => ({ ...s, items: s.items.map((i) => {
      const c = catalogues[i.id].cover;
      return { ...i, cover: c && { src: `covers/${c.file}`, width: c.width, height: c.height } };
    }) })),
  });
  const fingerprint = hashOf(page(new Date(0)));
  const changed = fingerprint !== old.fingerprint;
  const updated = changed || !old.updated ? new Date() : new Date(old.updated);

  const keep = new Set(Object.values(catalogues).map((c) => c.cover?.file).filter(Boolean));
  for (const f of readdirSync(join(DATA, 'covers'))) if (f.endsWith('.webp') && !keep.has(f)) rmSync(join(DATA, 'covers', f));
  const sorted = Object.fromEntries(Object.entries(catalogues).sort(([a], [b]) => (a < b ? -1 : 1)));
  const quietDays = (Date.now() - Date.parse(old.checked ?? 0)) / 86_400_000;
  const checked = changed || quietDays > HEARTBEAT_DAYS ? new Date().toISOString() : old.checked;
  writeFileSync(stateFile, JSON.stringify({ fingerprint, updated: updated.toISOString(), checked, catalogues: sorted }, null, 1) + '\n');

  rmSync(SITE, { recursive: true, force: true });
  mkdirSync(SITE, { recursive: true });
  writeFileSync(join(SITE, 'index.html'), page(updated));
  cpSync(join(DATA, 'covers'), join(SITE, 'covers'), { recursive: true });
  for (const f of ['logo.jpg', 'share.png']) cpSync(join('src', f), join(SITE, f));

  const plain = items.filter((i) => !catalogues[i.id].cover).length;
  const summary = `${items.length} catalogues on the page, ${todo.length} PDFs downloaded, ${gone.length} removed, ${plain} with a plain cover. ${changed ? 'The page changed.' : 'Nothing changed.'}`;
  console.log(summary);
  if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `changed=${changed}\n`);
  if (env.GITHUB_STEP_SUMMARY) appendFileSync(env.GITHUB_STEP_SUMMARY, summary + '\n');
}

main().catch((e) => { console.error(`::error::${e.message}`); process.exit(1); });
