// Pins a Wikipedia article for a Tretstart product: prints the permalink source entry (for
// "sources" in content/<lang>/tretstart/<id>.json) and saves the plain text of that revision.
//
//   node scripts/tretstart-wiki.ts "Ouya"                 en.wikipedia, text to <os tmp>/tretstart-wiki/Ouya.txt
//   node scripts/tretstart-wiki.ts "Die Höhle der Löwen" --lang de --out /some/dir
//
// The text is what you read and quote facts from; the printed JSON goes into "sources".
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const args = process.argv.slice(2);
const flag = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args.splice(i, 2)[1] : def;
};
const lang = flag('lang', 'en');
const out = flag('out', path.join(os.tmpdir(), 'tretstart-wiki'));
const title = args.join(' ');
if (!title) {
  console.error('usage: node scripts/tretstart-wiki.ts "<article title>" [--lang en] [--out dir]');
  process.exit(2);
}

const API = `https://${lang}.wikipedia.org/w/api.php`;
const UA = { 'user-agent': 'partyslop-content-tool/1.0' };

async function query(params: Record<string, string>) {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', redirects: '1', ...params })}`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as any;
}

const rev = (
  await query({ action: 'query', prop: 'revisions', rvprop: 'ids|timestamp', titles: title })
).query.pages[0];
if (rev.missing) {
  console.error(`no article "${title}" on ${lang}.wikipedia`);
  process.exit(1);
}
const { revid, timestamp } = rev.revisions[0];
// plain text of exactly that revision (the extracts API only serves the latest one)
const parsed = await query({ action: 'parse', oldid: String(revid), prop: 'wikitext' });
const wikitext: string = parsed.parse.wikitext;
const extract = (
  await query({ action: 'query', prop: 'extracts', explaintext: '1', titles: rev.title })
).query.pages[0].extract as string;

fs.mkdirSync(out, { recursive: true });
const file = path.join(out, `${rev.title.replace(/[^\w.-]+/g, '_')}.txt`);
fs.writeFileSync(
  file,
  `${rev.title} – revision ${revid} (${timestamp})\n\n${extract}\n\n===== WIKITEXT (references, infobox) =====\n\n${wikitext}\n`,
);
const date = new Date(timestamp).toLocaleDateString('de-DE', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
console.log(
  JSON.stringify(
    {
      title: `Wikipedia${lang === 'en' ? '' : ` (${lang})`}: „${rev.title}“ (Version vom ${date})`,
      url: `https://${lang}.wikipedia.org/w/index.php?title=${encodeURIComponent(rev.title.replace(/ /g, '_'))}&oldid=${revid}`,
    },
    null,
    2,
  ),
);
console.error(`text: ${file} (${Math.round((extract.length + wikitext.length) / 1000)} kB)`);
