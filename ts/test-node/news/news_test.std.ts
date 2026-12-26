// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { assert } from 'chai';
import { getWidgetPosition } from '../../windows/news/position.std.ts';
import {
  interleave,
  parseRss,
  pickLatest,
} from '../../windows/news/rss.std.ts';
import { NEWS_FEEDS } from '../../windows/news/sources.std.ts';
import {
  DEFAULT_NEWS_SETTINGS,
  NEWS_TOPIC_IDS,
  parseNewsSettings,
} from '../../windows/news/types.std.ts';

const DATE = 'Sat, 26 Dec 2026 12:00:00 +0100';

function item(content: string): string {
  return `<rss><channel><title>Feed</title><item>${content}</item></channel></rss>`;
}

describe('news widget', () => {
  describe('parseRss', () => {
    it('reads titles, links and dates, with or without CDATA', () => {
      const xml =
        item(
          `<title><![CDATA[Uno & <em>dos</em>]]></title><link>http://a.example/1</link><pubDate>${DATE}</pubDate>`
        ) +
        item(
          `<title>Tres &#8216;y&#8217; &amp; cuatro</title><link><![CDATA[https://a.example/2?a=1&b=2]]></link><pubDate>${DATE}</pubDate>`
        );
      assert.deepEqual(parseRss(xml), [
        {
          title: 'Uno & dos',
          link: 'https://a.example/1',
          publishedAt: Date.parse(DATE),
          imageUrl: undefined,
        },
        {
          title: 'Tres ‘y’ & cuatro',
          link: 'https://a.example/2?a=1&b=2',
          publishedAt: Date.parse(DATE),
          imageUrl: undefined,
        },
      ]);
    });

    it('leaves out items without a date or with a link that is not web', () => {
      assert.isEmpty(
        parseRss(
          item('<title>A</title><link>https://a.example/</link>') +
            item(
              `<title>B</title><link>javascript:alert(1)</link><pubDate>${DATE}</pubDate>`
            ) +
            item(
              `<title>C</title><link>file:///c:/a.exe</link><pubDate>${DATE}</pubDate>`
            )
        )
      );
    });

    it('finds the image, but not videos nor tracking pixels', () => {
      const base = `<title>A</title><link>https://a.example/</link><pubDate>${DATE}</pubDate>`;
      const getImage = (extra: string) =>
        parseRss(item(base + extra))[0]?.imageUrl;

      assert.strictEqual(
        getImage(
          '<media:content url="https://a.example/big.jpg" medium="image" /><media:thumbnail url="https://a.example/small.jpg"/>'
        ),
        'https://a.example/small.jpg'
      );
      assert.strictEqual(
        getImage(
          '<enclosure type="video/mp4" url="https://a.example/a.mp4"/><description><![CDATA[<img src="http://count.example/m?cid=1"/><img src="https://a.example/b.jpeg">]]></description>'
        ),
        'https://a.example/b.jpeg'
      );
      assert.isUndefined(
        getImage('<description><![CDATA[<img src="x.png">]]></description>')
      );
    });

    it('survives malformed input', () => {
      assert.isEmpty(parseRss(''));
      assert.isEmpty(parseRss('<html>nope</html>'));
      assert.isEmpty(parseRss('<item><title>unfinished'));
    });
  });

  it('picks the latest news without repeats', () => {
    const news = (link: string, title: string, publishedAt: number) => ({
      link,
      title,
      publishedAt,
      imageUrl: undefined,
    });
    const now = 1e12;
    const result = pickLatest(
      [
        news('1', 'old', now - 5000),
        news('2', 'new', now - 10),
        news('3', 'NEW', now - 20),
        news('4', 'middle', now - 100),
        news('5', 'future', now + 1e9),
        news('6', 'also', now - 200),
      ],
      { now, maxAgeMs: 1000, limit: 2 }
    );
    assert.deepEqual(
      result.map(({ link }) => link),
      ['2', '4']
    );
  });

  it('interleaves lists of different lengths', () => {
    assert.deepEqual(interleave([[1, 4, 6], [2], [3, 5]]), [1, 2, 3, 4, 5, 6]);
    assert.deepEqual(interleave([]), []);
  });

  it('only accepts valid settings', () => {
    assert.deepEqual(
      parseNewsSettings(DEFAULT_NEWS_SETTINGS),
      DEFAULT_NEWS_SETTINGS
    );
    for (const change of [
      { topics: [] },
      { topics: ['economy', 'economy'] },
      { topics: ['economy', 'science', 'food', 'music'] },
      { topics: ['nope'] },
      { refreshMinutes: 0 },
      { enabled: 'yes' },
    ]) {
      assert.isUndefined(
        parseNewsSettings({ ...DEFAULT_NEWS_SETTINGS, ...change })
      );
    }
  });

  it('has https feeds for its fifteen topics', () => {
    assert.lengthOf(NEWS_TOPIC_IDS, 15);
    for (const topic of NEWS_TOPIC_IDS) {
      assert.isNotEmpty(NEWS_FEEDS[topic]);
      for (const { url } of NEWS_FEEDS[topic]) {
        assert.match(url, /^https:/);
      }
    }
  });

  it('goes next to the tray icon without leaving the screen', () => {
    const size = { width: 340, height: 388 };
    const icon = { width: 24, height: 40 };
    // Taskbar at the bottom, at the top, and hidden at the bottom
    assert.deepEqual(
      getWidgetPosition(
        { x: 1800, y: 1040, ...icon },
        { x: 0, y: 0, width: 1920, height: 1040 },
        size
      ),
      { x: 1572, y: 644 }
    );
    assert.deepEqual(
      getWidgetPosition(
        { x: 1500, y: 0, ...icon },
        { x: 0, y: 40, width: 1920, height: 1040 },
        size
      ),
      { x: 1342, y: 48 }
    );
    assert.deepEqual(
      getWidgetPosition(
        { x: -100, y: 1040, ...icon },
        { x: -1920, y: 0, width: 1920, height: 1080 },
        size
      ),
      { x: -348, y: 644 }
    );
  });
});
