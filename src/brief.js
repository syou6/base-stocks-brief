// Brief generator: turns tokens + flags into a Markdown report and a JSON companion.
import { createHash } from 'node:crypto';

const SECTIONS = [
  { type: 'nav_move', title: 'Top NAV movers', empty: 'No NAV moves at or above the 2% threshold.' },
  { type: 'new_token', title: 'New listings', empty: 'No new listings.' },
  { type: 'multiplier_change', title: 'Corporate actions (multiplier changes)', empty: 'No multiplier changes detected.' },
  { type: 'supply_change', title: 'Notable supply changes', empty: 'No supply changes at or above the 5% threshold.' },
  { type: 'paused', title: 'Paused tokens', empty: 'No tokens with paused features.' },
];

const label = (f) => (f.name && f.name !== f.symbol ? `**${f.symbol}** (${f.name})` : `**${f.symbol}**`);

/**
 * @param {{tokens: object[], flags: object[], date: string, generatedAt?: string}} input
 * @returns {{markdown: string, json: object}}
 */
export function generateBrief({ tokens, flags, date, generatedAt = new Date().toISOString() }) {
  const byType = (type) => flags.filter((f) => f.type === type);
  const lines = [];

  lines.push(`# Base Tokenized Stocks Daily Brief — ${date}`, '');
  lines.push(`Tracking **${tokens.length}** tokenized stocks. Flags raised: **${flags.length}**.`, '');

  // Reference-value table: only a subset of tokens currently carry a published NAV.
  // Listing them makes every brief show real data even on a quiet day.
  const navPriced = tokens.filter((t) => t.nav_price !== null && t.nav_price !== undefined).sort((a, b) => b.nav_price - a.nav_price);
  lines.push(`## Tokens with a published NAV reference value (${navPriced.length})`, '');
  if (navPriced.length === 0) {
    lines.push('_No token currently carries a published NAV reference value._', '');
  } else {
    lines.push('| Symbol | Name | NAV (ref.) | Supply | Multiplier | NAV updated |', '| --- | --- | ---: | ---: | ---: | --- |');
    for (const t of navPriced) {
      lines.push(`| ${t.symbol} | ${t.name} | ${t.nav_price} | ${t.total_supply ?? 'n/a'} | ${t.multiplier ?? 'n/a'} | ${t.nav_price_updated_at ? t.nav_price_updated_at.slice(0, 10) : 'n/a'} |`);
    }
    lines.push('');
  }

  // New-listing section collapses on the first-ever snapshot to avoid listing every token.
  const newTokens = byType('new_token');
  const firstSnapshot = newTokens.length > 0 && newTokens.length === tokens.length && newTokens.every((f) => f.reason.startsWith('first snapshot'));

  for (const s of SECTIONS) {
    lines.push(`## ${s.title}`, '');
    const items = byType(s.type);
    if (s.type === 'new_token' && firstSnapshot) {
      lines.push(`First snapshot — no prior day to diff against. All ${tokens.length} tokens recorded as the baseline; tomorrow's brief will show real changes.`, '');
    } else if (items.length === 0) {
      lines.push(`_${s.empty}_`, '');
    } else {
      for (const f of items) lines.push(`- ${label(f)} — ${f.reason} _[${f.severity}]_`);
      lines.push('');
    }
  }

  const stale = byType('nav_stale');
  if (stale.length) {
    lines.push('## Stale NAV', '');
    for (const f of stale) lines.push(`- ${label(f)} — ${f.reason} _[${f.severity}]_`);
    lines.push('');
  }

  lines.push('## Methodology', '');
  lines.push(
    'Each run fetches every token from the Coinbase Tokenized Stocks API and diffs it against the previous local snapshot. ' +
      'Flags: NAV move ≥ 2%, multiplier change (corporate action), supply change ≥ 5% (or 0 → positive), any paused feature, ' +
      'NAV not updated for more than 7 days, and tokens absent from the previous snapshot. Read-only: this agent never trades.',
    '',
  );
  lines.push('## Disclaimers', '');
  lines.push('- NAV is a Chainlink reference value, not a live market price.');
  lines.push('- This is not investment advice.', '');

  const markdown = lines.join('\n');

  const counts = {};
  for (const f of flags) counts[f.type] = (counts[f.type] ?? 0) + 1;

  const json = {
    date,
    generated_at: generatedAt,
    token_count: tokens.length,
    nav_priced_token_count: tokens.filter((t) => t.nav_price !== null && t.nav_price !== undefined).length,
    flags,
    summary: {
      total_flags: flags.length,
      by_type: counts,
      nav_move: counts.nav_move ?? 0,
      new_token: counts.new_token ?? 0,
      multiplier_change: counts.multiplier_change ?? 0,
      supply_change: counts.supply_change ?? 0,
      paused: counts.paused ?? 0,
      nav_stale: counts.nav_stale ?? 0,
    },
    // sha256 of the markdown text (utf8). The markdown does not embed this hash, so it is verifiable.
    brief_hash: createHash('sha256').update(markdown, 'utf8').digest('hex'),
  };

  return { markdown, json };
}
