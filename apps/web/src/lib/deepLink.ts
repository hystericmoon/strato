/** The `/?item=<uuid>` deep link that opens one reference's detail. */
export type ItemParam = { kind: 'none' } | { kind: 'invalid' } | { kind: 'id'; id: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseItemParam(search: string): ItemParam {
  const raw = new URLSearchParams(search).get('item');
  if (raw === null) return { kind: 'none' };
  return UUID.test(raw) ? { kind: 'id', id: raw.toLowerCase() } : { kind: 'invalid' };
}

/** The same address without `item`, as a path relative to the origin, for history.replaceState. */
export function stripItemParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('item');
  return `${url.pathname}${url.search}${url.hash}`;
}
