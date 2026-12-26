// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// A small reader for the RSS feeds in sources.std.ts. It only looks for the
// few fields the news widget shows. What it returns is untrusted text, never
// markup: it must not be used as HTML.

export type RssItemType = Readonly<{
  title: string;
  link: string;
  publishedAt: number;
  imageUrl: string | undefined;
}>;

const MAX_ITEMS = 100;
const MAX_TITLE_LENGTH = 300;

const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  iexcl: '¡',
  iquest: '¿',
  laquo: '«',
  raquo: '»',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  euro: '€',
  ordf: 'ª',
  ordm: 'º',
  deg: '°',
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  uuml: 'ü',
  ntilde: 'ñ',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
};

function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z]{2,8}));/g,
    (match, decimal?: string, hex?: string, name?: string) => {
      if (name != null) {
        return Object.hasOwn(NAMED_ENTITIES, name)
          ? (NAMED_ENTITIES[name] ?? match)
          : match;
      }
      const code =
        decimal != null ? parseInt(decimal, 10) : parseInt(hex ?? '', 16);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
    }
  );
}

// The content of the first <tag> in the item. Text in CDATA is literal; the
// rest has its entities decoded.
function readTag(xml: string, tag: string): string | undefined {
  const open = new RegExp(`<${tag}(?:\\s[^<>]*)?>`).exec(xml);
  if (!open) {
    return undefined;
  }
  const start = open.index + open[0].length;
  const end = xml.indexOf(`</${tag}>`, start);
  if (end === -1) {
    return undefined;
  }
  const content = xml.slice(start, end).trim();
  if (content.startsWith('<![CDATA[')) {
    const close = content.indexOf(']]>');
    return content.slice(9, close === -1 ? undefined : close).trim();
  }
  return decodeEntities(content);
}

function readAttribute(tag: string, name: string): string | undefined {
  const match = new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`).exec(
    tag
  );
  const value = match?.[1] ?? match?.[2];
  return value == null ? undefined : decodeEntities(value);
}

export function toWebUrl(value: string | undefined): string | undefined {
  if (value == null) {
    return undefined;
  }
  try {
    const url = new URL(value.trim());
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
    }
    if (url.protocol !== 'https:' || url.username || url.password) {
      return undefined;
    }
    return url.href;
  } catch {
    return undefined;
  }
}

function isImageTag(tag: string): boolean {
  const type = readAttribute(tag, 'type');
  const medium = readAttribute(tag, 'medium');
  if (type != null) {
    return type.startsWith('image/');
  }
  return medium == null || medium === 'image';
}

// Prefers the images the feed declares, thumbnails first, over those in the
// text of the article.
function findImage(xml: string): string | undefined {
  for (const name of ['media:thumbnail', 'media:content', 'enclosure']) {
    for (const [tag] of xml.matchAll(new RegExp(`<${name}\\s[^<>]*>`, 'g'))) {
      const url = isImageTag(tag)
        ? toWebUrl(readAttribute(tag, 'url'))
        : undefined;
      if (url) {
        return url;
      }
    }
  }

  // Some feeds escape the markup of the article instead of using CDATA
  const content = xml.includes('&lt;img') ? decodeEntities(xml) : xml;
  for (const [tag] of content.matchAll(/<img\s[^<>]*>/g)) {
    const src = readAttribute(tag, 'src');
    // Leaves out the pixels that count visits
    if (src != null && /\.(?:jpe?g|png|webp|avif)(?:\?|$)/i.test(src)) {
      const url = toWebUrl(src);
      if (url) {
        return url;
      }
    }
  }
  return undefined;
}

function cleanTitle(title: string): string {
  // Titles in CDATA may still carry entities, and a few carry markup
  return decodeEntities(title)
    .replace(/<\/?[a-zA-Z][^<>]*>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE_LENGTH);
}

export function parseRss(xml: string): Array<RssItemType> {
  const result = new Array<RssItemType>();
  let position = 0;
  while (result.length < MAX_ITEMS) {
    const start = xml.indexOf('<item', position);
    if (start === -1) {
      break;
    }
    const end = xml.indexOf('</item>', start);
    if (end === -1) {
      break;
    }
    position = end + 7;

    const item = xml.slice(start, end);
    const title = cleanTitle(readTag(item, 'title') ?? '');
    const link = toWebUrl(readTag(item, 'link'));
    const publishedAt = Date.parse(readTag(item, 'pubDate') ?? '');
    if (title && link && Number.isFinite(publishedAt)) {
      result.push({ title, link, publishedAt, imageUrl: findImage(item) });
    }
  }
  return result;
}

// The most recent items of several feeds, without repeats
export function pickLatest<T extends RssItemType>(
  items: ReadonlyArray<T>,
  { now, maxAgeMs, limit }: { now: number; maxAgeMs: number; limit: number }
): Array<T> {
  const seen = new Set<string>();
  return items
    .filter(
      item =>
        item.publishedAt <= now + 60 * 60 * 1000 &&
        item.publishedAt >= now - maxAgeMs
    )
    .toSorted((a, b) => b.publishedAt - a.publishedAt)
    .filter(item => {
      const title = item.title.toLowerCase();
      if (seen.has(item.link) || seen.has(title)) {
        return false;
      }
      seen.add(item.link);
      seen.add(title);
      return true;
    })
    .slice(0, limit);
}

// Takes one item from each list in turn, so every page mixes the topics
export function interleave<T>(
  lists: ReadonlyArray<ReadonlyArray<T>>
): Array<T> {
  const result = new Array<T>();
  const longest = Math.max(0, ...lists.map(list => list.length));
  for (let i = 0; i < longest; i += 1) {
    for (const list of lists) {
      const item = list[i];
      if (item !== undefined) {
        result.push(item);
      }
    }
  }
  return result;
}
