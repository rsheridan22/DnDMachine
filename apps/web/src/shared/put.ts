const lastHtml = new WeakMap<HTMLElement, string>();
/** Replace a part of the page, keeping the focus, the text cursor and opened sections. */
export function put(el: HTMLElement, html: string): void {
  if (el.dataset.html === String(html.length) && lastHtml.get(el) === html) return;
  lastHtml.set(el, html);
  el.dataset.html = String(html.length);
  const active = document.activeElement as HTMLInputElement | null;
  const id = active && el.contains(active) ? active.id : '';
  const text =
    id && active && 'selectionStart' in active ? [active.selectionStart, active.selectionEnd] : null;
  const open = new Map(
    [...el.querySelectorAll<HTMLDetailsElement>('details[data-d]')].map((d) => [d.dataset.d!, d.open]),
  );
  el.innerHTML = html;
  for (const d of el.querySelectorAll<HTMLDetailsElement>('details[data-d]'))
    d.open = open.get(d.dataset.d!) ?? d.open;
  if (!id) return;
  const again = document.getElementById(id) as HTMLInputElement | null;
  again?.focus({ preventScroll: true });
  if (text && text[0] !== null) again?.setSelectionRange(text[0]!, text[1] ?? null);
}
