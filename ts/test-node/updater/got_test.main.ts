// Copyright 2026 Signal Messenger, LLC
// SPDX-License-Identifier: AGPL-3.0-only

import { assert } from 'chai';
import { isFinancesUpdateHost } from '../../updater/got.main.ts';

describe('updater/got', () => {
  it('only trusts public certificates for the releases of the fork', () => {
    assert.isTrue(isFinancesUpdateHost('https://github.com/a/b'));
    assert.isTrue(
      isFinancesUpdateHost('https://release-assets.githubusercontent.com/a')
    );
    assert.isFalse(isFinancesUpdateHost('https://updates2.signal.org/desktop'));
    assert.isFalse(isFinancesUpdateHost('https://github.com.example.org/a'));
    assert.isFalse(isFinancesUpdateHost('https://fakegithubusercontent.com/a'));
    assert.isFalse(isFinancesUpdateHost(undefined));
  });
});
