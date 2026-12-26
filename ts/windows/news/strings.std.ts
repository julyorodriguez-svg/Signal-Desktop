// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import type { NewsTopicIdType } from './types.std.ts';

type ByTopicType = Readonly<Record<NewsTopicIdType, string>>;

// Shared by the widget and the lock settings
const TOPIC_NAMES: Readonly<{ en: ByTopicType; es: ByTopicType }> = {
  en: {
    economy: 'Economy',
    technology: 'Technology',
    science: 'Science',
    world: 'World',
    spain: 'Spain',
    sports: 'Sports',
    culture: 'Culture',
    health: 'Health',
    screen: 'Film & TV',
    games: 'Video games',
    motor: 'Motoring',
    travel: 'Travel',
    climate: 'Climate',
    food: 'Food',
    music: 'Music',
  },
  es: {
    economy: 'Economía',
    technology: 'Tecnología',
    science: 'Ciencia',
    world: 'Internacional',
    spain: 'España',
    sports: 'Deportes',
    culture: 'Cultura',
    health: 'Salud',
    screen: 'Cine y series',
    games: 'Videojuegos',
    motor: 'Motor',
    travel: 'Viajes',
    climate: 'Clima',
    food: 'Gastronomía',
    music: 'Música',
  },
};

export function getNewsTopicNames(locale: string): ByTopicType {
  return locale.toLowerCase().startsWith('es')
    ? TOPIC_NAMES.es
    : TOPIC_NAMES.en;
}

// Middle tones, readable as dots on light and dark backgrounds
export const NEWS_TOPIC_COLORS: ByTopicType = {
  economy: '#1d9e75',
  technology: '#378add',
  science: '#ba7517',
  world: '#7f77dd',
  spain: '#e24b4a',
  sports: '#639922',
  culture: '#d4537e',
  health: '#2aa7b8',
  screen: '#9a63d6',
  games: '#4f6fe0',
  motor: '#8a8f98',
  travel: '#d8842a',
  climate: '#3f9e4d',
  food: '#d85a30',
  music: '#c04fb0',
};
