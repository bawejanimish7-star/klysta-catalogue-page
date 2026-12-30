// Turns a list of sections and catalogues into the finished web page.
import { readFileSync } from 'node:fs';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (id) => `https://drive.google.com/file/d/${id}/view?usp=sharing`;
const wa = (text) => 'https://wa.me/?text=' + encodeURIComponent(text);

const BARS = [[0, 5], [46.3, 6.3], [93.2, 8.1], [140.7, 10.2], [189, 13], [238.4, 16.5], [289.1, 21], [341.5, 26.6], [396.1, 33.8], [453.4, 43], [514.2, 54.6]];
const bars = BARS.map(([x, w]) => `<rect x="${x}" width="${w}" height="400"/>`).join('');

const item = (c, section) => {
  const t = esc(c.title), url = link(c.id);
  const cover = c.cover
    ? `<img src="${esc(c.cover.src)}" width="${c.cover.width}" height="${c.cover.height}" loading="lazy" decoding="async" alt="">`
    : `<span class="p" aria-hidden="true">${t}</span>`;
  return `<li data-s="${esc((c.title + ' ' + section).toLowerCase())}"><a class="c" href="${url}" target="_blank" rel="noopener" aria-label="Open ${t}">${cover}</a><label><input type="checkbox" autocomplete="off" data-t="${t}"><span>${t}</span></label><div class="a"><a class="t" href="${url}" target="_blank" rel="noopener" aria-label="Open ${t}">Open</a><a class="t r" href="${esc(wa(c.title + ' catalogue:\n' + url))}" target="_blank" rel="noopener" aria-label="Send ${t} on WhatsApp">WhatsApp</a></div></li>`;
};

// sections: [{ id, title, items: [{ id, title, cover: { src, width, height } | null }] }]
export function renderPage({ sections, updated, siteUrl }) {
  const shown = sections.filter((s) => s.items.length);
  const when = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true }).format(updated);
  const title = 'Klysta product catalogues';
  const desc = 'Plywood, MDF, laminates, acrylic, louvers, veneer, stone and alabaster. Open any catalogue or send it on WhatsApp.';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="${desc}">
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${desc}">
<meta property="og:url" content="${esc(siteUrl)}">
<meta property="og:image" content="${esc(siteUrl)}share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;700&display=swap">
<style>
${read('page.css')}</style>
</head>
<body>
<div class="in grid" id="top"><img src="logo.jpg?v=2" width="564" height="342" alt="Klysta"><p><b>Rajkamal Plywood India Pvt. Ltd.</b><br>Plywood, boards, laminates and decorative panels</p></div>
<header><div class="in">
<svg viewBox="0 0 569 400" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>
<h1>Product<br>catalogues</h1>
</div></header>
<nav class="in grid" id="nav" aria-label="Product groups">${shown.map((s) => `<a href="#${esc(s.id)}"><span>${esc(s.title)}</span><b>${s.items.length}</b></a>`).join('')}</nav>
<div id="find"><div class="in"><input id="q" type="search" placeholder="Search louvers, HDHMR, acrylic" aria-label="Search catalogues" autocomplete="off"></div></div>
<main class="in"><div id="list">
${shown.map((s) => `<section id="${esc(s.id)}"><h2>${esc(s.title)}</h2><ul>\n${s.items.map((c) => item(c, s.title)).join('\n')}\n</ul></section>`).join('\n')}
</div><p id="none" hidden>No catalogue matches that search. Try a shorter word, such as ply, stone or acrylic.</p></main>
<footer class="in"><p>Last updated ${when} (India time)</p></footer>
<div id="bar" hidden><div class="in"><b id="n" aria-live="polite"></b><button id="clear">Clear</button><button id="copy">Copy links</button><a id="send" target="_blank" rel="noopener">Send on WhatsApp</a></div></div>
<script>
${read('page.js')}</script>
</body>
</html>
`;
}
