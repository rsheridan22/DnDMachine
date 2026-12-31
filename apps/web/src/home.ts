import { CL } from '@dnd/core/engine';
import { download } from './shared/download.ts';
import { library, savedText } from './shared/host.ts';
import { esc } from './shared/html.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const className = (k: string) => (CL as Record<string, { n: string }>)[k]?.n ?? '';

async function show(): Promise<void> {
  const l = (await library.list('characters')).sort((a, b) => b.t - a.t);
  $('where').textContent = savedText() === 'Saved to your account' ? 'your account' : 'this browser only';
  $('list').innerHTML = `<div class="chips">${l
    .map(
      (c) =>
        `<a class="btn" href="./characters/index.html?id=${esc(c.id)}"><b>${esc(c.name || 'Unnamed')}</b><small>${esc([c.sp, className(c.cls), c.lvl, c.c2 && `/ ${className(c.c2)} ${c.l2}`].filter(Boolean).join(' '))}</small></a>`,
    )
    .join(
      '',
    )}<a class="btn" href="./characters/index.html${l.length ? '?new=1' : ''}"><b>New character</b><small>Step by step</small></a></div>`;
}
$('save').onclick = async () =>
  download(
    `dndmachine-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(await library.exportAll()),
    'application/json',
  );
$('load').onchange = async (e) => {
  const file = (e.target as HTMLInputElement).files?.[0];
  if (!file) return;
  try {
    const { added, skipped } = await library.importFile(await file.text());
    const n = Object.values(added).reduce((a, x) => a + x.length, 0);
    $('msg').textContent = `${n} added.${skipped ? ` ${skipped} could not be read.` : ''}`;
    await show();
  } catch {
    $('msg').textContent = 'That file is not a backup or a character from this app.';
  }
};
show().catch(
  () => ($('list').textContent = 'This browser is blocking storage, so nothing can be saved here.'),
);
