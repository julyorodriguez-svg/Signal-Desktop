// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// News widget (fork-only feature).
//
// A small window next to the tray icon with the latest news about the topics
// picked in the lock settings. It opens with a right click on the tray icon,
// also while the app is locked: it knows nothing about the user's messages.
//
// Feeds and images are downloaded here with a session of their own, kept in
// memory and without cookies, so that the news sites share nothing with the
// rest of the app. The page of the widget has no network access: it gets text
// and image bytes over IPC, and images are only decoded in its sandbox.

import { ipcMain, screen, session, shell } from 'electron';
import type {
  BrowserWindow,
  IpcMainInvokeEvent,
  Rectangle,
  Session,
} from 'electron';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { createLogger } from '../ts/logging/log.std.ts';
import * as Errors from '../ts/types/errors.std.ts';
import { drop } from '../ts/util/drop.std.ts';
import {
  interleave,
  parseRss,
  pickLatest,
  toWebUrl,
} from '../ts/windows/news/rss.std.ts';
import type { RssItemType } from '../ts/windows/news/rss.std.ts';
import { getWidgetPosition } from '../ts/windows/news/position.std.ts';
import { NEWS_FEEDS } from '../ts/windows/news/sources.std.ts';
import type { NewsFeedType } from '../ts/windows/news/sources.std.ts';
import {
  DEFAULT_NEWS_SETTINGS,
  isNewsTopicId,
  parseNewsSettings,
} from '../ts/windows/news/types.std.ts';
import type {
  NewsSettingsType,
  NewsStateType,
  NewsTopicIdType,
} from '../ts/windows/news/types.std.ts';

const log = createLogger('NewsWidget');

const SETTINGS_FILE_NAME = 'news-widget.json';
const CACHE_FILE_NAME = 'news-widget-cache.json';

// Two pages' worth of each topic when three are picked
const ITEMS_PER_TOPIC = 8;
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15 * 1000;
const MAX_FEED_BYTES = 5 * 1024 * 1024;
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;
const SCHEDULE_INTERVAL_MS = 60 * 1000;
// Opening the widget updates news older than this
const STALE_ON_OPEN_MS = 2 * 60 * 1000;
// A right click on the tray icon first takes the focus away from the widget,
// which closes it. That click must not open it again.
const REOPEN_GUARD_MS = 400;

// What the news sites see, instead of the name and version of the app
const USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${
  process.versions.chrome?.split('.')[0] ?? '140'
}.0.0.0 Safari/537.36`;

type StoredItemType = RssItemType &
  Readonly<{ id: string; topic: NewsTopicIdType; source: string }>;

export type NewsWidgetOptionsType = Readonly<{
  userDataPath: string;
  // Creates the window of the widget without loading its page
  createWindow: () => Promise<BrowserWindow>;
  loadWindow: (window: BrowserWindow) => Promise<void>;
  onEnabledChanged: (enabled: boolean) => void;
  quit: () => void;
}>;

function readJson(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8'));
  } catch {
    // Missing or damaged: nothing here is worth failing for
    return undefined;
  }
}

function getItemId(link: string): string {
  return createHash('sha256').update(link).digest('hex').slice(0, 16);
}

function parseStoredItem(value: unknown): StoredItemType | undefined {
  if (typeof value !== 'object' || value == null) {
    return undefined;
  }
  const { topic, source, title, link, publishedAt, imageUrl } = value as Record<
    string,
    unknown
  >;
  const url = typeof link === 'string' ? toWebUrl(link) : undefined;
  if (
    !isNewsTopicId(topic) ||
    typeof source !== 'string' ||
    typeof title !== 'string' ||
    typeof publishedAt !== 'number' ||
    url == null
  ) {
    return undefined;
  }
  return {
    id: getItemId(url),
    topic,
    source,
    title,
    link: url,
    publishedAt,
    imageUrl: typeof imageUrl === 'string' ? toWebUrl(imageUrl) : undefined,
  };
}

export class NewsWidget {
  readonly #options: NewsWidgetOptionsType;
  readonly #settingsPath: string;
  readonly #cachePath: string;

  #settings: NewsSettingsType;
  readonly #items = new Map<NewsTopicIdType, ReadonlyArray<StoredItemType>>();
  readonly #images = new Map<string, Promise<Uint8Array<ArrayBuffer> | null>>();
  #updatedAt = 0;
  #lastAttemptAt = 0;
  #failed = false;
  #refreshPromise: Promise<void> | undefined;
  #refreshAgain = false;
  #session: Session | undefined;
  #window: BrowserWindow | undefined;
  #isOpening = false;
  #closedAt = 0;

  constructor(options: NewsWidgetOptionsType) {
    this.#options = options;
    this.#settingsPath = join(options.userDataPath, SETTINGS_FILE_NAME);
    this.#cachePath = join(options.userDataPath, CACHE_FILE_NAME);
    this.#settings =
      parseNewsSettings(readJson(this.#settingsPath)) ?? DEFAULT_NEWS_SETTINGS;
    this.#loadCache();

    ipcMain.handle('news:get-state', event => {
      this.#assertSender(event);
      return this.#getState();
    });
    ipcMain.handle('news:get-image', (event, id: unknown) => {
      this.#assertSender(event);
      return this.#getImage(id);
    });
    ipcMain.handle('news:open', async (event, id: unknown) => {
      this.#assertSender(event);
      const item = this.#findItem(id);
      if (item) {
        this.#closeWindow();
        await shell.openExternal(item.link);
      }
    });
    ipcMain.handle('news:refresh', event => {
      this.#assertSender(event);
      return this.#refresh();
    });
    ipcMain.handle('news:close', event => {
      this.#assertSender(event);
      this.#closeWindow();
    });
    ipcMain.handle('news:quit', event => {
      this.#assertSender(event);
      log.info('quitting the app from the widget');
      this.#closeWindow();
      this.#options.quit();
    });

    // Checking the clock, instead of one long timer, also works after the
    // computer has been asleep.
    setInterval(() => this.#refreshIfDue(), SCHEDULE_INTERVAL_MS).unref();
    this.#refreshIfDue();
  }

  getSettings(): NewsSettingsType {
    return this.#settings;
  }

  setSettings(settings: NewsSettingsType): void {
    const previous = this.#settings;
    writeFileSync(this.#settingsPath, `${JSON.stringify(settings)}\n`);
    this.#settings = settings;
    log.info(
      `settings changed: enabled=${settings.enabled}, ` +
        `${settings.topics.length} topics, every ${settings.refreshMinutes} min`
    );

    if (!settings.enabled) {
      this.#closeWindow();
    }
    if (previous.enabled !== settings.enabled) {
      this.#options.onEnabledChanged(settings.enabled);
    }
    if (
      settings.enabled &&
      (!previous.enabled ||
        settings.topics.some(topic => !previous.topics.includes(topic)))
    ) {
      drop(this.#refresh());
    }
  }

  isWidgetWindow(window: BrowserWindow): boolean {
    return window === this.#window;
  }

  // Opens the widget next to the tray icon, or closes it if it is open
  toggle(iconBounds: Rectangle): void {
    if (this.#window) {
      this.#closeWindow();
      return;
    }
    if (
      !this.#settings.enabled ||
      this.#isOpening ||
      Date.now() - this.#closedAt < REOPEN_GUARD_MS
    ) {
      return;
    }
    drop(this.#openWindow(iconBounds));
  }

  async #openWindow(iconBounds: Rectangle): Promise<void> {
    this.#isOpening = true;
    try {
      const window = await this.#options.createWindow();
      // Registered before loading: the page talks to us as soon as it runs
      this.#window = window;
      window.on('closed', () => {
        if (this.#window === window) {
          this.#window = undefined;
          this.#closedAt = Date.now();
        }
      });

      await this.#options.loadWindow(window);
      if (this.#window !== window || window.isDestroyed()) {
        return;
      }

      const { workArea } = screen.getDisplayMatching(iconBounds);
      const [width = 0, height = 0] = window.getSize();
      const position = getWidgetPosition(iconBounds, workArea, {
        width,
        height,
      });
      window.setPosition(position.x, position.y);
      // Above the taskbar, which is itself always on top
      window.setAlwaysOnTop(true, 'pop-up-menu');
      window.show();
      window.focus();
      window.on('blur', () => this.#closeWindow());

      if (Date.now() - this.#lastAttemptAt > STALE_ON_OPEN_MS) {
        drop(this.#refresh());
      }
    } catch (error) {
      log.error('failed to open the widget', Errors.toLogFormat(error));
      this.#closeWindow();
    } finally {
      this.#isOpening = false;
    }
  }

  #closeWindow(): void {
    const window = this.#window;
    this.#window = undefined;
    if (window) {
      this.#closedAt = Date.now();
      if (!window.isDestroyed()) {
        window.destroy();
      }
    }
  }

  #assertSender(event: IpcMainInvokeEvent): void {
    const window = this.#window;
    if (
      !window ||
      window.isDestroyed() ||
      event.sender !== window.webContents
    ) {
      throw new Error('NewsWidget: request from unexpected sender');
    }
  }

  #getItems(): Array<StoredItemType> {
    return interleave(
      this.#settings.topics.map(topic => this.#items.get(topic) ?? [])
    );
  }

  #findItem(id: unknown): StoredItemType | undefined {
    return this.#getItems().find(item => item.id === id);
  }

  #getState(): NewsStateType {
    return {
      items: this.#getItems().map(item => ({
        id: item.id,
        topic: item.topic,
        title: item.title,
        source: item.source,
        publishedAt: item.publishedAt,
        hasImage: item.imageUrl != null,
      })),
      updatedAt: this.#updatedAt,
      refreshing: this.#refreshPromise != null,
      failed: this.#failed,
    };
  }

  #sendState(): void {
    const window = this.#window;
    if (window && !window.isDestroyed()) {
      window.webContents.send('news:state-changed', this.#getState());
    }
  }

  #refreshIfDue(): void {
    if (!this.#settings.enabled) {
      return;
    }
    const elapsed = Date.now() - this.#lastAttemptAt;
    // A clock set backwards must not stop the updates
    if (elapsed < 0 || elapsed >= this.#settings.refreshMinutes * 60 * 1000) {
      drop(this.#refresh());
    }
  }

  #refresh(): Promise<void> {
    if (this.#refreshPromise) {
      // The topics may have changed since it started
      this.#refreshAgain = true;
      return this.#refreshPromise;
    }
    this.#refreshPromise = (async () => {
      try {
        do {
          this.#refreshAgain = false;
          // oxlint-disable-next-line no-await-in-loop
          await this.#downloadNews(this.#settings.topics);
        } while (
          this.#refreshAgain &&
          this.#settings.topics.some(topic => !this.#items.has(topic))
        );
      } catch (error) {
        this.#failed = true;
        log.error('failed to update', Errors.toLogFormat(error));
      } finally {
        this.#refreshPromise = undefined;
        this.#sendState();
      }
    })();
    this.#sendState();
    return this.#refreshPromise;
  }

  async #downloadNews(topics: ReadonlyArray<NewsTopicIdType>): Promise<void> {
    this.#lastAttemptAt = Date.now();
    const results = await Promise.all(
      topics.map(async topic => {
        const lists = await Promise.all(
          NEWS_FEEDS[topic].map(feed => this.#downloadFeed(topic, feed))
        );
        const items = pickLatest(lists.flat(), {
          now: Date.now(),
          maxAgeMs: MAX_AGE_MS,
          limit: ITEMS_PER_TOPIC,
        });
        // Without anything new, what was there before stays
        if (items.length > 0) {
          this.#items.set(topic, items);
        }
        return items.length;
      })
    );

    this.#failed = results.every(count => count === 0);
    if (!this.#failed) {
      this.#updatedAt = Date.now();
    }
    log.info(`updated; news per topic: ${results.join(', ')}`);

    for (const topic of this.#items.keys()) {
      if (!this.#settings.topics.includes(topic)) {
        this.#items.delete(topic);
      }
    }
    const inUse = new Set(this.#getItems().map(item => item.id));
    for (const id of this.#images.keys()) {
      if (!inUse.has(id)) {
        this.#images.delete(id);
      }
    }
    this.#saveCache();
  }

  async #downloadFeed(
    topic: NewsTopicIdType,
    feed: NewsFeedType
  ): Promise<Array<StoredItemType>> {
    try {
      const bytes = await this.#download(feed.url, MAX_FEED_BYTES);
      return parseRss(new TextDecoder().decode(bytes)).map(item => ({
        ...item,
        id: getItemId(item.link),
        topic,
        source: feed.source,
      }));
    } catch (error) {
      log.warn(
        `failed to download from ${feed.source}`,
        Errors.toLogFormat(error)
      );
      return [];
    }
  }

  #getImage(id: unknown): Promise<Uint8Array<ArrayBuffer> | null> {
    const item = this.#findItem(id);
    if (!item?.imageUrl) {
      return Promise.resolve(null);
    }
    const existing = this.#images.get(item.id);
    if (existing) {
      return existing;
    }
    const promise = this.#downloadImage(item, item.imageUrl);
    this.#images.set(item.id, promise);
    return promise;
  }

  async #downloadImage(
    item: StoredItemType,
    url: string
  ): Promise<Uint8Array<ArrayBuffer> | null> {
    try {
      return await this.#download(url, MAX_IMAGE_BYTES);
    } catch (error) {
      log.warn(
        `failed to download an image from ${item.source}`,
        Errors.toLogFormat(error)
      );
      // Tried again the next time it is needed
      this.#images.delete(item.id);
      return null;
    }
  }

  #getSession(): Session {
    if (!this.#session) {
      // Without the "persist:" prefix nothing is written to disk
      this.#session = session.fromPartition('news-widget', { cache: false });
      this.#session.setUserAgent(USER_AGENT, 'es-ES,es');
      this.#session.setPermissionRequestHandler((_contents, _name, callback) =>
        callback(false)
      );
    }
    return this.#session;
  }

  async #download(
    url: string,
    maxBytes: number
  ): Promise<Uint8Array<ArrayBuffer>> {
    const response = await this.#getSession().fetch(url, {
      credentials: 'omit',
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok || !response.body) {
      throw new Error(`NewsWidget: unexpected status ${response.status}`);
    }

    const chunks = new Array<Uint8Array<ArrayBuffer>>();
    let size = 0;
    const reader = response.body.getReader();
    // oxlint-disable-next-line no-constant-condition
    while (true) {
      // oxlint-disable-next-line no-await-in-loop
      const { done, value } = await reader.read();
      if (done) {
        break;
      }
      size += value.byteLength;
      if (size > maxBytes) {
        drop(reader.cancel());
        throw new Error('NewsWidget: response is too big');
      }
      chunks.push(value);
    }

    const result = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) {
      result.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return result;
  }

  // The last news are kept on disk to have something to show without a
  // connection.
  #loadCache(): void {
    const cache = readJson(this.#cachePath);
    if (typeof cache !== 'object' || cache == null) {
      return;
    }
    const { updatedAt, items } = cache as Record<string, unknown>;
    if (typeof updatedAt !== 'number' || !Array.isArray(items)) {
      return;
    }
    this.#updatedAt = updatedAt;
    for (const value of items) {
      const item = parseStoredItem(value);
      if (item) {
        this.#items.set(item.topic, [
          ...(this.#items.get(item.topic) ?? []),
          item,
        ]);
      }
    }
  }

  #saveCache(): void {
    try {
      writeFileSync(
        this.#cachePath,
        JSON.stringify({
          updatedAt: this.#updatedAt,
          items: [...this.#items.values()].flat(),
        })
      );
    } catch (error) {
      log.warn('failed to save the news', Errors.toLogFormat(error));
    }
  }
}
