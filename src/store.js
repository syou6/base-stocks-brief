// Snapshot store: a single local JSON file holding the most recent token state.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const SNAPSHOT_PATH = resolve(ROOT, 'data', 'snapshots.json');

/** Coerce a numeric-ish API value (number or string) to a number, or null. */
function num(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** paused_features may be an array, an object of flags, or absent. Always return string[]. */
function pausedList(v) {
  if (Array.isArray(v)) return v.map(String);
  if (v && typeof v === 'object') return Object.entries(v).filter(([, on]) => on).map(([k]) => k);
  return [];
}

/** Reduce a raw API token to the fields we track. Tolerates a few common field aliases. */
export function normalizeToken(t) {
  return {
    symbol: t.symbol ?? t.ticker ?? '',
    contract_address: t.contract_address ?? t.address ?? '',
    name: t.name ?? '',
    nav_price: num(t.nav_price ?? t.navPrice),
    total_supply: num(t.total_supply ?? t.totalSupply),
    multiplier: num(t.multiplier),
    nav_price_updated_at: t.nav_price_updated_at ?? t.navPriceUpdatedAt ?? null,
    paused_features: pausedList(t.paused_features ?? t.pausedFeatures),
  };
}

/** Load the stored snapshot ({saved_at, tokens}) or null if none exists. */
export async function loadSnapshot(path = SNAPSHOT_PATH) {
  try {
    return JSON.parse(await readFile(path, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw new Error(`Could not read snapshot ${path}: ${err.message}`);
  }
}

/**
 * Persist the current tokens as the new snapshot.
 * Returns the PREVIOUS snapshot ({saved_at, tokens}) or null if this is the first.
 */
export async function saveSnapshot(tokens, path = SNAPSHOT_PATH) {
  const previous = await loadSnapshot(path);
  const snapshot = {
    saved_at: new Date().toISOString(),
    tokens: tokens.map(normalizeToken),
  };
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, JSON.stringify(snapshot, null, 2) + '\n', 'utf8');
  return previous;
}
