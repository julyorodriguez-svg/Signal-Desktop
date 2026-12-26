// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { assert } from 'chai';
import { addToPackageJson } from './package-additions.mts';
import { getFinancesVersion, getNextVersion, isNewer } from './version.mts';

describe('finances release', () => {
  it('numbers the builds of a version of Signal', () => {
    assert.equal(getNextVersion('8.39.3', []), '8.39.301');
    assert.equal(
      getNextVersion('8.39.3', ['finances-v8.39.301', 'finances-v8.39.302']),
      '8.39.303'
    );
    assert.equal(getNextVersion('8.40.0', ['finances-v8.39.301']), '8.40.1');
    assert.throws(() => getFinancesVersion('8.39.3', 100));
    assert.throws(() => getFinancesVersion('8.40.0-beta.1', 1));
  });

  it('always goes up with the version of Signal', () => {
    const signal = ['8.37.0', '8.39.3', '8.39.4', '8.40.0', '8.40.1', '9.0.0'];
    const versions = signal.flatMap(version => [
      getFinancesVersion(version, 1),
      getFinancesVersion(version, 99),
    ]);
    for (const [index, version] of versions.entries()) {
      const previous = versions[index - 1];
      if (previous != null) {
        assert.isTrue(isNewer(version, previous), `${version} > ${previous}`);
        assert.isFalse(isNewer(previous, version));
      }
    }
    assert.isFalse(isNewer('8.39.3', '8.39.3'));
  });

  it('adds what the fork needs to package.json, once', () => {
    const upstream = JSON.stringify({
      devDependencies: { zod: '1.0.0', '@a/b': '1.0.0' },
      build: {
        files: ['about.html', 'pdf.html'],
        win: { asarUnpack: ['icon.ico'] },
      },
    });
    const once = addToPackageJson(upstream);
    const { devDependencies, build } = JSON.parse(once);
    assert.deepEqual(Object.keys(devDependencies), [
      '@a/b',
      '@vladmandic/face-api',
      'zod',
    ]);
    assert.include(build.files, 'app_lock.html');
    assert.include(build.files, 'news_widget.html');
    assert.lengthOf(build.win.asarUnpack, 2);
    assert.equal(addToPackageJson(once), once);
  });
});
