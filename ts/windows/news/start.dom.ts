// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// The styles of this page are in news_widget.html
/* oxlint-disable signal-desktop/enforce-class-name-has-styles */

import '../sandboxedInit.dom.ts';
import { getNewsTopicNames, NEWS_TOPIC_COLORS } from './strings.std.ts';
import { NEWS_PAGE_SIZE } from './types.std.ts';
import type { NewsApiType, NewsItemType, NewsStateType } from './types.std.ts';

declare global {
  // oxlint-disable-next-line typescript/consistent-type-definitions
  interface Window {
    News: NewsApiType;
  }
}

// These strings live here rather than in _locales so that the fork stays
// easy to rebase onto upstream.
const STRINGS = {
  en: {
    heading: 'News',
    loading: 'Loading the news…',
    empty: 'There is no news to show.',
    failed: 'The news could not be loaded. Check your connection.',
    updated: (time: string) => `Updated ${time}`,
    offline: 'No connection',
    refresh: 'Update now',
    previous: 'Previous page',
    next: 'Next page',
    page: (page: number, total: number) => `Page ${page} of ${total}`,
    quit: 'Quit',
  },
  es: {
    heading: 'Noticias',
    loading: 'Cargando las noticias…',
    empty: 'No hay noticias que mostrar.',
    failed: 'No se han podido cargar las noticias. Comprueba la conexión.',
    updated: (time: string) => `Actualizado ${time}`,
    offline: 'Sin conexión',
    refresh: 'Actualizar ahora',
    previous: 'Página anterior',
    next: 'Página siguiente',
    page: (page: number, total: number) => `Página ${page} de ${total}`,
    quit: 'Salir',
  },
};

const locale = window.SignalContext.getResolvedMessagesLocale();
const t = locale.toLowerCase().startsWith('es') ? STRINGS.es : STRINGS.en;
const topicNames = getNewsTopicNames(locale);
const relativeTime = new Intl.RelativeTimeFormat(locale, {
  numeric: 'always',
  style: 'short',
});
const DAY_MS = 24 * 60 * 60 * 1000;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing element #${id}`);
  }
  return element as T;
}

const status = byId('status');
const refreshButton = byId<HTMLButtonElement>('refresh');
const track = byId('track');
const empty = byId('empty');
const pager = byId('pager');
const dots = byId('dots');
const previousButton = byId<HTMLButtonElement>('previous');
const nextButton = byId<HTMLButtonElement>('next');
const quitButton = byId<HTMLButtonElement>('quit');

document.documentElement.lang = locale;
byId('heading').textContent = t.heading;
byId('quit-label').textContent = t.quit;
for (const [button, label] of [
  [refreshButton, t.refresh],
  [previousButton, t.previous],
  [nextButton, t.next],
] as const) {
  button.title = label;
  button.setAttribute('aria-label', label);
}

let page = 0;
let pageCount = 0;
let shownItems = '';
const thumbs = new Map<string, HTMLElement>();
const imageUrls = new Map<string, string>();

function formatAge(publishedAt: number): string {
  const minutes = Math.max(1, Math.round((Date.now() - publishedAt) / 60000));
  if (minutes < 60) {
    return relativeTime.format(-minutes, 'minute');
  }
  const hours = Math.round(minutes / 60);
  return hours < 24
    ? relativeTime.format(-hours, 'hour')
    : relativeTime.format(-Math.round(hours / 24), 'day');
}

function formatUpdatedAt(updatedAt: number): string {
  return new Date(updatedAt).toLocaleString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    ...(Date.now() - updatedAt < DAY_MS
      ? {}
      : { day: 'numeric', month: 'short' }),
  });
}

function showImage(id: string, url: string): void {
  const image = document.createElement('img');
  image.alt = '';
  // A format this browser can't read leaves the plain color of the topic
  image.addEventListener('error', () => image.remove());
  image.src = url;
  thumbs.get(id)?.replaceChildren(image);
}

async function loadImage(id: string): Promise<void> {
  // Marks it as requested
  imageUrls.set(id, '');
  try {
    const bytes = await window.News.getImage(id);
    if (bytes) {
      const url = URL.createObjectURL(new Blob([bytes]));
      imageUrls.set(id, url);
      showImage(id, url);
    }
  } catch {
    // The color of the topic stays
  }
}

// Only downloads the images of the page in view and the next one
function loadImagesNearPage(): void {
  for (const index of [page, page + 1]) {
    for (const element of track.children[index]?.children ?? []) {
      const { id, hasImage } = (element as HTMLElement).dataset;
      if (id && hasImage && !imageUrls.has(id)) {
        void loadImage(id);
      }
    }
  }
}

function createItem(item: NewsItemType): HTMLElement {
  const element = document.createElement('button');
  element.type = 'button';
  element.className = 'item';
  element.title = item.title;
  element.dataset.id = item.id;
  if (item.hasImage) {
    element.dataset.hasImage = 'true';
  }
  element.style.setProperty('--topic', NEWS_TOPIC_COLORS[item.topic]);

  const thumb = document.createElement('span');
  thumb.className = 'thumb';
  thumbs.set(item.id, thumb);

  const topic = document.createElement('span');
  topic.className = 'topic';
  topic.textContent = topicNames[item.topic];
  const meta = document.createElement('span');
  meta.className = 'meta';
  meta.append(topic, ` · ${item.source} · ${formatAge(item.publishedAt)}`);
  const title = document.createElement('span');
  title.className = 'title';
  title.textContent = item.title;
  const text = document.createElement('span');
  text.className = 'text';
  text.append(meta, title);

  element.append(thumb, text);
  element.addEventListener('click', () => {
    void window.News.open(item.id);
  });
  return element;
}

function goToPage(next: number): void {
  page = Math.max(0, Math.min(next, pageCount - 1));
  track.style.transform = `translateX(${-100 * page}%)`;
  // Keeps the keyboard out of the pages that are not in view
  [...track.children].forEach((element, index) => {
    element.toggleAttribute('inert', index !== page);
  });
  [...dots.children].forEach((element, index) => {
    element.setAttribute('aria-current', String(index === page));
  });
  previousButton.disabled = page === 0;
  nextButton.disabled = page >= pageCount - 1;
  loadImagesNearPage();
}

function renderItems(items: ReadonlyArray<NewsItemType>): void {
  thumbs.clear();
  pageCount = Math.ceil(items.length / NEWS_PAGE_SIZE);
  track.replaceChildren();
  dots.replaceChildren();
  for (let index = 0; index < pageCount; index += 1) {
    const element = document.createElement('div');
    element.className = 'page';
    element.append(
      ...items
        .slice(index * NEWS_PAGE_SIZE, (index + 1) * NEWS_PAGE_SIZE)
        .map(createItem)
    );
    track.append(element);

    const dot = document.createElement('button');
    dot.type = 'button';
    dot.setAttribute('aria-label', t.page(index + 1, pageCount));
    dot.addEventListener('click', () => goToPage(index));
    dots.append(dot);
  }
  for (const [id, url] of imageUrls) {
    if (url && thumbs.has(id)) {
      showImage(id, url);
    }
  }
  goToPage(page);
}

function render(state: NewsStateType): void {
  // Redrawing only when the news change keeps the focus where it was
  const newItems = JSON.stringify(state.items);
  if (newItems !== shownItems) {
    shownItems = newItems;
    renderItems(state.items);
  }

  const isEmpty = state.items.length === 0;
  empty.hidden = !isEmpty;
  pager.hidden = isEmpty;
  if (state.refreshing) {
    empty.textContent = t.loading;
  } else {
    empty.textContent = state.failed ? t.failed : t.empty;
  }

  if (state.failed && !state.refreshing) {
    status.textContent = t.offline;
  } else {
    status.textContent =
      state.updatedAt > 0 ? t.updated(formatUpdatedAt(state.updatedAt)) : '';
  }
  refreshButton.classList.toggle('refreshing', state.refreshing);
  refreshButton.disabled = state.refreshing;
}

previousButton.addEventListener('click', () => goToPage(page - 1));
nextButton.addEventListener('click', () => goToPage(page + 1));
refreshButton.addEventListener('click', () => {
  void window.News.refresh();
});
quitButton.addEventListener('click', () => {
  void window.News.quit();
});

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    void window.News.close();
  } else if (event.key === 'ArrowLeft') {
    goToPage(page - 1);
  } else if (event.key === 'ArrowRight') {
    goToPage(page + 1);
  }
});

// One page per turn of the wheel, however many events it sends
let wheelBlockedUntil = 0;
document.addEventListener(
  'wheel',
  event => {
    const delta =
      Math.abs(event.deltaX) > Math.abs(event.deltaY)
        ? event.deltaX
        : event.deltaY;
    if (Math.abs(delta) < 10 || Date.now() < wheelBlockedUntil) {
      return;
    }
    wheelBlockedUntil = Date.now() + 250;
    goToPage(page + Math.sign(delta));
  },
  { passive: true }
);

async function init(): Promise<void> {
  window.News.onStateChanged(render);
  render(await window.News.getState());
}

void init();
