// Screener: diffs the current token list against the previous snapshot and emits flags.
// Pure functions only — no I/O, no network.

export const NAV_MOVE_THRESHOLD_PCT = 2;
export const SUPPLY_CHANGE_THRESHOLD_PCT = 5;
export const NAV_STALE_DAYS = 7;

const DAY_MS = 86_400_000;

/** Identity key: contract address when available, else symbol. */
const keyOf = (t) => (t.contract_address || t.symbol || '').toLowerCase();

const pct = (from, to) => ((to - from) / from) * 100;
const fmtPct = (p) => `${p >= 0 ? '+' : ''}${p.toFixed(2)}%`;
const fmtNum = (n) => (n === null || n === undefined ? 'n/a' : Number(n).toLocaleString('en-US', { maximumFractionDigits: 6 }));

function flag(type, token, reason, severity) {
  return { type, symbol: token.symbol, name: token.name, reason, severity };
}

/**
 * @param {object[]} current  normalized tokens now
 * @param {object[]|{tokens:object[]}|null} previous  prior tokens (or snapshot object), or null
 * @param {Date} [now]  injectable clock for staleness checks
 * @returns {{type:string,symbol:string,name:string,reason:string,severity:string}[]}
 */
export function screenTokens(current, previous, now = new Date()) {
  const prevTokens = Array.isArray(previous) ? previous : previous?.tokens ?? null;

  // No baseline: everything is new by definition.
  if (!prevTokens) {
    return current.map((t) => flag('new_token', t, 'first snapshot — no prior day to diff against', 'info'));
  }

  const prevByKey = new Map(prevTokens.map((t) => [keyOf(t), t]));
  const flags = [];
  const navMoves = [];

  for (const t of current) {
    const p = prevByKey.get(keyOf(t));

    if (!p) {
      flags.push(flag('new_token', t, `new listing — not present in previous snapshot (NAV ${fmtNum(t.nav_price)}, supply ${fmtNum(t.total_supply)})`, 'medium'));
    } else {
      // NAV move
      if (t.nav_price !== null && p.nav_price !== null && p.nav_price > 0) {
        const change = pct(p.nav_price, t.nav_price);
        if (Math.abs(change) >= NAV_MOVE_THRESHOLD_PCT) {
          navMoves.push({
            abs: Math.abs(change),
            flag: flag('nav_move', t, `NAV ${fmtNum(p.nav_price)} → ${fmtNum(t.nav_price)} (${fmtPct(change)})`, Math.abs(change) >= 5 ? 'high' : 'medium'),
          });
        }
      }

      // Multiplier change (corporate action, e.g. split or dividend adjustment)
      if (t.multiplier !== null && p.multiplier !== null && t.multiplier !== p.multiplier) {
        flags.push(flag('multiplier_change', t, `multiplier ${fmtNum(p.multiplier)} → ${fmtNum(t.multiplier)} — possible corporate action`, 'high'));
      }

      // Supply change
      if (t.total_supply !== null && p.total_supply !== null) {
        if (p.total_supply === 0 && t.total_supply > 0) {
          flags.push(flag('supply_change', t, `supply went from 0 to ${fmtNum(t.total_supply)}`, 'medium'));
        } else if (p.total_supply > 0) {
          const change = pct(p.total_supply, t.total_supply);
          if (Math.abs(change) >= SUPPLY_CHANGE_THRESHOLD_PCT) {
            flags.push(flag('supply_change', t, `supply ${fmtNum(p.total_supply)} → ${fmtNum(t.total_supply)} (${fmtPct(change)})`, Math.abs(change) >= 20 ? 'high' : 'medium'));
          }
        }
      }
    }

    // State-based flags (independent of the previous snapshot)
    if (t.paused_features?.length) {
      flags.push(flag('paused', t, `paused features: ${t.paused_features.join(', ')}`, 'high'));
    }

    if (t.nav_price_updated_at) {
      const updated = new Date(t.nav_price_updated_at);
      if (!Number.isNaN(updated.getTime())) {
        const ageDays = (now.getTime() - updated.getTime()) / DAY_MS;
        if (ageDays > NAV_STALE_DAYS) {
          flags.push(flag('nav_stale', t, `NAV last updated ${updated.toISOString()} (${ageDays.toFixed(1)} days ago, limit ${NAV_STALE_DAYS})`, 'medium'));
        }
      }
    }
  }

  // Largest NAV moves first, placed ahead of the other flags.
  navMoves.sort((a, b) => b.abs - a.abs);
  return [...navMoves.map((m) => m.flag), ...flags];
}
