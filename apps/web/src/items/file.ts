// Reads the items out of a file: one item saved here, or a whole backup.
import { readItem, type Item } from '@dnd/core';

/** Throws when there are none. Characters and other things in a backup are left alone. */
export function itemsInFile(json: string): Item[] {
  const data = JSON.parse(json);
  const list: unknown[] =
    data?.format === 'dndmachine' && Array.isArray(data.items)
      ? data.items
      : Array.isArray(data?.effects) && typeof data.name === 'string'
        ? [data]
        : [];
  const items = list.filter((x) => !!x && typeof x === 'object' && 'name' in x).map(readItem);
  if (!items.length) throw new Error('No items in this file.');
  return items;
}
