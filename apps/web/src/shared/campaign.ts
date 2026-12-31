// The campaign a tool was opened from: "?campaign=" in the address. What is made there goes into the campaign, and the
// menu leads back to it.
import type { Campaign } from '@dnd/core';
import { beforeLeaving, library } from './host.ts';

const id = new URLSearchParams(location.search).get('campaign') ?? '';
/** Null when there is none, or when it is gone. */
export const campaign: Promise<Campaign | null> = id
  ? library
      .list('campaigns')
      .then((l) => l.find((c) => c.id === id) ?? null)
      .catch(() => null)
  : Promise.resolve(null);

/** Keep the campaign when going to another tool. */
export const withCampaign = (href: string, to = id): string =>
  to ? `${href}${href.includes('?') ? '&' : '?'}campaign=${encodeURIComponent(to)}` : href;

let turn: Promise<unknown> = Promise.resolve();
/** Settles when all changes so far are saved. */
export const changing = (): Promise<unknown> => turn;
beforeLeaving(changing);
/** Read it again, change it and save it, one change after another, so that none is lost. */
export function changeCampaign(
  which: string,
  change: (c: Campaign) => Campaign,
): Promise<Campaign | undefined> {
  const mine = turn.then(async () => {
    const c = (await library.list('campaigns')).find((x) => x.id === which);
    if (!c) return undefined;
    const next = change(c);
    if (next !== c) await library.save('campaigns', next);
    return next;
  });
  turn = mine.catch(() => {});
  return mine;
}

/** Put something new into the campaign this page was opened from. Gives the campaign's name, or '' without one. */
export async function joinCampaign(
  kind: 'characters' | 'encounters' | 'maps' | 'items',
  what: string,
): Promise<string> {
  if (!id) return '';
  try {
    const c = await changeCampaign(id, (x) =>
      x[kind].includes(what) ? x : { ...x, [kind]: [...x[kind], what] },
    );
    return c?.name ?? '';
  } catch {
    return '';
  }
}

/** The menu keeps the campaign on the way to the other tools. */
export function menuFor(to: string): void {
  for (const a of document.querySelectorAll<HTMLAnchorElement>('#main-menu a')) {
    const at = /^\.\.\/(characters|maps|encounters|items|homebrew)\/index\.html/.exec(
      a.getAttribute('href')!,
    );
    if (at) a.href = withCampaign(at[0], to);
  }
}
void campaign.then((c) => {
  if (!c) return;
  menuFor(c.id);
  const a = document.querySelector<HTMLAnchorElement>('#main-menu a[href*="campaigns/"]')!;
  a.href = `../campaigns/index.html?id=${encodeURIComponent(c.id)}`;
  a.textContent = `‹ ${c.name}`;
  a.className = 'back';
});
