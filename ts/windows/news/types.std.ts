// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

// The topics the user can follow in the news widget. Where their news come
// from is in sources.std.ts; how they are called, in strings.std.ts.
export const NEWS_TOPIC_IDS = [
  'economy',
  'technology',
  'science',
  'world',
  'spain',
  'sports',
  'culture',
  'health',
  'screen',
  'games',
  'motor',
  'travel',
  'climate',
  'food',
  'music',
] as const;
export type NewsTopicIdType = (typeof NEWS_TOPIC_IDS)[number];

export const NEWS_MAX_TOPICS = 3;
export const NEWS_PAGE_SIZE = 4;
export const NEWS_REFRESH_MINUTES = [15, 30, 60] as const;

export type NewsSettingsType = Readonly<{
  enabled: boolean;
  // Between one and NEWS_MAX_TOPICS, without repeats
  topics: ReadonlyArray<NewsTopicIdType>;
  refreshMinutes: number;
}>;

export const DEFAULT_NEWS_SETTINGS: NewsSettingsType = {
  enabled: true,
  topics: ['economy', 'technology', 'science'],
  refreshMinutes: 15,
};

// What the widget gets to know about each piece of news. Links stay in the
// main process: the widget asks to open them by id.
export type NewsItemType = Readonly<{
  id: string;
  topic: NewsTopicIdType;
  title: string;
  source: string;
  publishedAt: number;
  hasImage: boolean;
}>;

export type NewsStateType = Readonly<{
  items: ReadonlyArray<NewsItemType>;
  // 0 when there has not been any successful update
  updatedAt: number;
  refreshing: boolean;
  // The last update could not get any news
  failed: boolean;
}>;

export type NewsApiType = Readonly<{
  getState: () => Promise<NewsStateType>;
  onStateChanged: (listener: (state: NewsStateType) => void) => void;
  getImage: (id: string) => Promise<Uint8Array<ArrayBuffer> | null>;
  open: (id: string) => Promise<void>;
  refresh: () => Promise<void>;
  close: () => Promise<void>;
  quit: () => Promise<void>;
}>;

export function isNewsTopicId(value: unknown): value is NewsTopicIdType {
  return NEWS_TOPIC_IDS.some(id => id === value);
}

export function parseNewsSettings(
  value: unknown
): NewsSettingsType | undefined {
  if (typeof value !== 'object' || value == null) {
    return undefined;
  }
  const { enabled, topics, refreshMinutes } = value as Record<string, unknown>;
  if (
    typeof enabled !== 'boolean' ||
    !Array.isArray(topics) ||
    topics.length < 1 ||
    topics.length > NEWS_MAX_TOPICS ||
    !topics.every(isNewsTopicId) ||
    new Set(topics).size !== topics.length ||
    typeof refreshMinutes !== 'number' ||
    !NEWS_REFRESH_MINUTES.some(minutes => minutes === refreshMinutes)
  ) {
    return undefined;
  }
  return { enabled, topics, refreshMinutes };
}
