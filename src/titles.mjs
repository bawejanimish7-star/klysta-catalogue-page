// Tidies a Drive filename into a title. When unsure, it changes less.
export function tidy(name) {
  const raw = name.trim();
  let t = raw.replace(/\.pdf\s*$/i, '').replace(/^pdf-\s*/i, '').replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  for (let before; before !== t;) {
    before = t;
    t = t.replace(/\s*\(\d{1,2}\)$/, '').replace(/[\s-]+(final|new|cmp)$/i, '').replace(/[\s-]+$/, '');
  }
  return t || raw;
}
