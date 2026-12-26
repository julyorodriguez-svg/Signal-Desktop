// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import type { NewsTopicIdType } from './types.std.ts';

export type NewsFeedType = Readonly<{ source: string; url: string }>;

function elPais(section: string): NewsFeedType {
  return {
    source: 'El País',
    url: `https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/${section}/portada`,
  };
}

function elMundo(section: string): NewsFeedType {
  return {
    source: 'El Mundo',
    url: `https://e00-elmundo.uecdn.es/elmundo/rss/${section}.xml`,
  };
}

function site(source: string, url: string): NewsFeedType {
  return { source, url };
}

// Public RSS feeds, all of them in Spanish
export const NEWS_FEEDS: Readonly<
  Record<NewsTopicIdType, ReadonlyArray<NewsFeedType>>
> = {
  economy: [elPais('economia'), elMundo('economia')],
  technology: [
    elPais('tecnologia'),
    site('Xataka', 'https://www.xataka.com/index.xml'),
  ],
  science: [
    elPais('ciencia'),
    site('Microsiervos', 'https://www.microsiervos.com/index.xml'),
  ],
  world: [
    elPais('internacional'),
    site('BBC Mundo', 'https://feeds.bbci.co.uk/mundo/rss.xml'),
  ],
  spain: [elPais('espana'), elMundo('espana')],
  sports: [
    site('AS', 'https://feeds.as.com/mrss-s/pages/as/site/as.com/portada'),
    site('Mundo Deportivo', 'https://www.mundodeportivo.com/rss/home.xml'),
  ],
  culture: [elPais('cultura'), elMundo('cultura')],
  health: [
    elPais('salud-y-bienestar'),
    site('Vitónica', 'https://www.vitonica.com/index.xml'),
  ],
  screen: [site('Espinof', 'https://www.espinof.com/index.xml')],
  games: [
    site('Vidaextra', 'https://www.vidaextra.com/index.xml'),
    site('3DJuegos', 'https://www.3djuegos.com/index.xml'),
  ],
  motor: [site('Motorpasión', 'https://www.motorpasion.com/index.xml')],
  travel: [
    elPais('elviajero'),
    site('Diario del Viajero', 'https://www.diariodelviajero.com/index.xml'),
  ],
  climate: [elPais('clima-y-medio-ambiente')],
  food: [
    elPais('gastronomia'),
    site('Directo al Paladar', 'https://www.directoalpaladar.com/index.xml'),
  ],
  music: [
    site('Jenesaispop', 'https://jenesaispop.com/feed/'),
    site('MondoSonoro', 'https://www.mondosonoro.com/feed/'),
  ],
};
