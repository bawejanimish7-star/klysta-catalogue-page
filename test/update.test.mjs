// Runs the real updater against a pretend Google Drive.
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import sharp from 'sharp';
import { tidy } from '../src/titles.mjs';

const KEY = 'SECRET-KEY-VALUE', FOLDER = 'application/vnd.google-apps.folder';
let hasPoppler = true;
try { execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' }); } catch { hasPoppler = false; }

const pdf = (rgb, w = 300, h = 400) => {
  const draw = `${rgb} rg 0 0 ${w} ${h} re f`;
  const parts = ['<</Type/Catalog/Pages 2 0 R>>', '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Contents 4 0 R/Resources<<>>>>`, `<</Length ${draw.length}>>stream\n${draw}\nendstream`];
  let out = '%PDF-1.4\n'; const at = [];
  parts.forEach((p, i) => { at.push(out.length); out += `${i + 1} 0 obj${p}endobj\n`; });
  const x = out.length;
  return Buffer.from(out + `xref\n0 5\n0000000000 65535 f \n${at.map((a) => String(a).padStart(10, '0') + ' 00000 n \n').join('')}trailer<</Size 5/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`);
};

async function world() {
  const dir = mkdtempSync(join(tmpdir(), 'klysta-test-'));
  const w = { files: new Map(), downloads: [], fail: false };
  w.put = (id, name, parent, body, mimeType = 'application/pdf') => w.files.set(id, { id, name, parent, body, mimeType });
  w.folder = (id, name, parent) => w.put(id, name, parent, null, FOLDER);
  const server = createServer((req, res) => {
    const u = new URL(req.url, 'http://x'), json = (o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
    if (req.headers['x-goog-api-key'] !== KEY) return json({}, 403);
    if (w.fail) return json({ error: { errors: [{ reason: 'backendError' }] } }, 500);
    const one = u.pathname.match(/files\/(.+)$/);
    if (one) {
      const f = w.files.get(one[1]);
      if (u.searchParams.get('alt') === 'media') { w.downloads.push(f.id); return res.end(f.body); }
      return json({});
    }
    const parent = u.searchParams.get('q').match(/'(.+?)'/)[1];
    const all = [...w.files.values()].filter((f) => f.parent === parent);
    const from = Number(u.searchParams.get('pageToken') || 0), size = 2; // small pages, to test paging
    json({ files: all.slice(from, from + size).map((f) => ({ id: f.id, name: f.name, mimeType: f.mimeType, ...(f.body && { md5Checksum: createHash('md5').update(f.body).digest('hex') }) })), ...(from + size < all.length && { nextPageToken: String(from + size) }) });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  w.close = () => server.close();
  w.dir = dir;
  w.run = (extra = {}) => new Promise((resolve) => {
    w.downloads = [];
    execFile(process.execPath, ['src/update.mjs'], { env: { ...process.env, DRIVE_API_KEY: KEY, ROOT_FOLDER_ID: 'root', EXCLUDE_IDS: 'hidden1, Secret Prices.pdf', DRIVE_API_BASE: `http://127.0.0.1:${server.address().port}`, RETRY_MS: '5', DATA_DIR: join(dir, 'data'), SITE_DIR: join(dir, 'site'), ...(hasPoppler ? {} : { PDFTOPPM: 'test/sips-pdftoppm.sh' }), ...extra } },
      (err, stdout, stderr) => { const log = stdout + stderr; assert.ok(!/SECRET-KEY|hidden1|Prices/i.test(log), log); resolve({ ok: !err, log, html: existsSync(join(dir, 'site/index.html')) ? readFileSync(join(dir, 'site/index.html'), 'utf8') : '' }); });
  });
  w.titles = (html) => [...html.matchAll(/data-t="([^"]*)"/g)].map((m) => m[1]);
  w.cover = (html, id) => html.match(new RegExp(`covers/${id}-\\w+\\.webp`))?.[0];
  w.colour = async (src) => (await sharp(join(dir, 'site', src)).stats()).channels.map((c) => Math.round(c.mean / 255));
  return w;
}

test('titles are tidied without losing sizes or names', () => {
  for (const [from, to] of Object.entries({
    'pdf-Klysta-Louvers-(SELECT)14-Jan-2026-final-new.pdf': 'Klysta-Louvers-(SELECT)14-Jan-2026',
    'Flexibond Acrylic 1.5MM (1).pdf': 'Flexibond Acrylic 1.5MM', 'Klysta_Velour_8ftx2ft': 'Klysta Velour 8ftx2ft',
    'Decoven Bellagio Collection_cmp.pdf': 'Decoven Bellagio Collection', 'BACKLIT PANELS (2).pdf': 'BACKLIT PANELS',
    'New Range 18mm.PDF': 'New Range 18mm', 'Panel (5.5mm+).pdf': 'Panel (5.5mm+)', 'final.pdf': 'final',
  })) assert.equal(tidy(from), to);
});

test('add, rename, replace, move, remove, failures', async (t) => {
  const w = await world();
  t.after(w.close);
  const birch = '1HohYLOxOCnG_B4q0SoG4WcKb_uN5fiDT';
  w.folder('fNew', 'Wall_Papers', 'root');
  w.folder('fHide', '_Private', 'root');
  w.put(birch, 'Klysta Birch Plywood.pdf', 'fNew', pdf('1 0 0'));
  w.put('a1', 'Test_Sheet 8x4 final.pdf', 'fNew', pdf('1 0 0'));
  w.put('b2', 'No extension', 'root', pdf('0 0 1', 200, 1200));
  w.put('photo', 'photo.jpg', 'fNew', Buffer.from('x'), 'image/jpeg');
  w.put('under', '_draft.pdf', 'fNew', pdf('0 0 0'));
  w.put('inHidden', 'Inside.pdf', 'fHide', pdf('0 0 0'));
  w.put('hidden1', 'Some file.pdf', 'fNew', pdf('0 0 0'));
  w.put('p2', 'secret prices.pdf', 'fNew', pdf('0 0 0'));
  w.put('bad', 'Broken <b>.pdf', 'root', Buffer.from('not a pdf'));

  let r = await w.run();
  assert.ok(r.ok, r.log);
  assert.deepEqual(w.titles(r.html), ['Klysta Birch Plywood', 'Test Sheet 8x4', 'Broken &#60;b&#62;', 'No extension']);
  assert.match(r.html, /<h2>Wall Papers<\/h2>/);
  assert.match(r.html, /<h2>More catalogues<\/h2>/);
  assert.match(r.html, /class="p" aria-hidden="true">Broken/);
  assert.equal(w.downloads.length, 4);
  const first = w.cover(r.html, 'a1');
  assert.deepEqual(await w.colour(first), [1, 0, 0]);

  await w.run(); r = await w.run(); // the broken file gets three tries in all
  r = await w.run();
  assert.equal(w.downloads.length, 0, 'no changes, no downloads');
  assert.match(r.log, /Nothing changed/);
  const stamp = r.html.match(/Last updated[^<]*/)[0];

  w.files.get('a1').name = 'Better Name 6mm.pdf';
  r = await w.run();
  assert.ok(w.titles(r.html).includes('Better Name 6mm'));
  assert.equal(w.downloads.length, 0);
  assert.ok(stamp);

  w.files.get('a1').body = pdf('0 1 0');
  r = await w.run();
  assert.deepEqual(w.downloads, ['a1']);
  assert.notEqual(w.cover(r.html, 'a1'), first);
  assert.deepEqual(await w.colour(w.cover(r.html, 'a1')), [0, 1, 0]);
  assert.match(r.html, /file\/d\/a1\/view\?usp=sharing/);

  w.files.get('a1').parent = 'root';
  r = await w.run();
  assert.equal(w.downloads.length, 0);
  assert.ok(w.titles(r.html).indexOf('Better Name 6mm') > 0);

  const good = r.html, state = readFileSync(join(w.dir, 'data/state.json'), 'utf8');
  w.fail = true;
  r = await w.run();
  assert.ok(!r.ok); assert.equal(r.html, good);
  w.fail = false;

  const saved = new Map(w.files);
  w.files.clear();
  r = await w.run();
  assert.ok(!r.ok); assert.equal(r.html, good);
  w.files = new Map([['b2', saved.get('b2')]]);
  r = await w.run();
  assert.ok(!r.ok); assert.match(r.log, /3 of 4 catalogues/); assert.equal(r.html, good);
  assert.equal(readFileSync(join(w.dir, 'data/state.json'), 'utf8'), state);
  r = await w.run({ ALLOW_BIG_REMOVAL: 'true' });
  assert.ok(r.ok, r.log); assert.deepEqual(w.titles(r.html), ['No extension']);
  assert.equal(readdirSync(join(w.dir, 'data/covers')).length, 1);

  for (const f of ['data/state.json', 'site/index.html']) assert.ok(!/hidden1|Prices|SECRET-KEY/i.test(readFileSync(join(w.dir, f), 'utf8')));
});
