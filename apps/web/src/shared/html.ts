/** Make text safe to put in HTML, attributes included. */
export const esc = (s: unknown): string =>
  String(s ?? '').replace(/[&<>"']/g, (x) => `&#${x.charCodeAt(0)};`);

/** Rules text: one paragraph for each line, and a table for lines with " | " in them. */
export function rulesHtml(text: string): string {
  let html = '';
  let rows: string[][] = [];
  const flush = () => {
    const [head, ...body] = rows;
    const row = (cells: string[], tag: string) =>
      `<tr>${cells.map((x) => `<${tag}>${esc(x)}</${tag}>`).join('')}</tr>`;
    if (head)
      html += `<div class="scroll"><table>${row(head, 'th')}${body.map((r) => row(r, 'td')).join('')}</table></div>`;
    rows = [];
  };
  for (const line of text.split('\n')) {
    if (line.includes(' | ')) rows.push(line.split(' | '));
    else {
      flush();
      if (line.trim()) html += `<p>${esc(line)}</p>`;
    }
  }
  flush();
  return html;
}
