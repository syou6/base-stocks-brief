import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

import { screenTokens } from '../src/screener.js';
import { generateBrief } from '../src/brief.js';
import { buildAnchorPayload, dryRunAnchor } from '../src/anchor.js';
import { normalizeToken } from '../src/store.js';

const NOW = new Date('2026-12-01T00:00:00Z');
const tok = (o = {}) => ({
  symbol: 'AAA', contract_address: '0xaaa', name: 'Alpha Corp',
  nav_price: 100, total_supply: 1000, multiplier: 1,
  nav_price_updated_at: '2026-11-30T00:00:00Z', paused_features: [], ...o,
});
const types = (flags, symbol) => flags.filter((f) => f.symbol === symbol).map((f) => f.type);

test('screenTokens flags each condition against a previous snapshot', () => {
  const prev = [
    tok(),
    tok({ symbol: 'BBB', contract_address: '0xbbb' }),
    tok({ symbol: 'CCC', contract_address: '0xccc' }),
    tok({ symbol: 'DDD', contract_address: '0xddd' }),
    tok({ symbol: 'EEE', contract_address: '0xeee' }),
  ];
  const cur = [
    tok({ nav_price: 102 }), // +2% NAV
    tok({ symbol: 'BBB', contract_address: '0xbbb', multiplier: 2 }),
    tok({ symbol: 'CCC', contract_address: '0xccc', total_supply: 1050 }), // +5%
    tok({ symbol: 'DDD', contract_address: '0xddd', paused_features: ['mint'] }),
    tok({ symbol: 'EEE', contract_address: '0xeee', nav_price_updated_at: '2026-11-20T00:00:00Z' }), // 11d stale
    tok({ symbol: 'NEW', contract_address: '0xnew' }),
  ];
  const flags = screenTokens(cur, prev, NOW);
  assert.ok(types(flags, 'AAA').includes('nav_move'));
  assert.ok(types(flags, 'BBB').includes('multiplier_change'));
  assert.ok(types(flags, 'CCC').includes('supply_change'));
  assert.ok(types(flags, 'DDD').includes('paused'));
  assert.ok(types(flags, 'EEE').includes('nav_stale'));
  assert.deepEqual(types(flags, 'NEW'), ['new_token']);
});

test('screenTokens does not flag sub-threshold moves', () => {
  const flags = screenTokens([tok({ nav_price: 101, total_supply: 1040 })], [tok()], NOW);
  assert.deepEqual(flags, []);
});

test('screenTokens returns new_token flags for every token when previous is null', () => {
  const cur = [tok(), tok({ symbol: 'BBB', contract_address: '0xbbb' })];
  const flags = screenTokens(cur, null, NOW);
  assert.equal(flags.length, 2);
  assert.ok(flags.every((f) => f.type === 'new_token'));
});

test('generateBrief includes the NAV table and brief_hash = sha256(markdown)', () => {
  const tokens = [tok(), tok({ symbol: 'NOP', contract_address: '0xnop', nav_price: null })];
  const flags = screenTokens(tokens, null, NOW);
  const { markdown, json } = generateBrief({ tokens, flags, date: '2026-12-01', generatedAt: NOW.toISOString() });
  assert.match(markdown, /published NAV reference value \(1\)/);
  assert.match(markdown, /\| Symbol \| Name \| NAV \(ref\.\)/);
  assert.match(markdown, /\| AAA \|/);
  assert.equal(json.brief_hash, createHash('sha256').update(markdown, 'utf8').digest('hex'));
});

test('buildAnchorPayload / dryRunAnchor build a 0-value Base Sepolia memo', () => {
  const hash = createHash('sha256').update('x').digest('hex');
  for (const p of [buildAnchorPayload(hash), dryRunAnchor(hash).payload]) {
    assert.equal(p.chainId, 84532);
    assert.equal(p.value, '0');
    assert.equal(Buffer.from(p.data.slice(2), 'hex').toString('utf8'), 'BRIEF:' + hash);
  }
  assert.equal(dryRunAnchor(hash).data_decoded, 'BRIEF:' + hash);
  assert.throws(() => buildAnchorPayload('not-a-hash'), TypeError);
  assert.throws(() => buildAnchorPayload('abc123'), TypeError);
});

test('normalizeToken coerces numeric strings and paused_features objects', () => {
  const t = normalizeToken({
    ticker: 'ZZZ', address: '0xzzz', name: 'Zed',
    nav_price: '12.5', total_supply: '3000', multiplier: '1.5',
    paused_features: { mint: true, burn: false, transfer: true },
  });
  assert.equal(t.symbol, 'ZZZ');
  assert.equal(t.nav_price, 12.5);
  assert.equal(t.total_supply, 3000);
  assert.equal(t.multiplier, 1.5);
  assert.deepEqual(t.paused_features, ['mint', 'transfer']);
  const empty = normalizeToken({ symbol: 'Q', nav_price: '' });
  assert.equal(empty.nav_price, null);
  assert.deepEqual(empty.paused_features, []);
});
