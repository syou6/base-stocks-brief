#!/usr/bin/env node
// CLI entry point: fetch → diff → brief → write files → save snapshot → print summary.
// Works with zero configuration. Read-only: never trades, never calls anchor.broadcast().
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { listTokens } from './api.js';
import { loadSnapshot, saveSnapshot, normalizeToken } from './store.js';
import { screenTokens } from './screener.js';
import { generateBrief } from './brief.js';
import { dryRunAnchor } from './anchor.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Today's date (YYYY-MM-DD) in Asia/Tokyo. */
function jstDate(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

async function main() {
  if (process.argv.includes('--broadcast')) {
    console.warn('Note: --broadcast is not wired into this CLI; running dry-run only.');
  }

  const now = new Date();
  const date = jstDate(now);

  console.log(`Base Stocks Brief — ${date} (JST)`);

  const raw = await listTokens({ pageSize: 100 });
  const tokens = raw.map(normalizeToken);
  console.log(`Fetched ${tokens.length} tokens from the Tokenized Stocks API`);

  const previous = await loadSnapshot();
  console.log(previous ? `Previous snapshot: ${previous.tokens.length} tokens (saved ${previous.saved_at})` : 'Previous snapshot: none (first run)');

  const flags = screenTokens(tokens, previous, now);
  const { markdown, json } = generateBrief({ tokens, flags, date, generatedAt: now.toISOString() });

  const briefsDir = resolve(ROOT, 'briefs');
  await mkdir(briefsDir, { recursive: true });
  const mdPath = resolve(briefsDir, `${date}.md`);
  const jsonPath = resolve(briefsDir, `${date}.json`);
  await writeFile(mdPath, markdown, 'utf8');
  await writeFile(jsonPath, JSON.stringify(json, null, 2) + '\n', 'utf8');

  await saveSnapshot(tokens);

  console.log('');
  console.log(`Flags: ${flags.length} total`);
  for (const [type, n] of Object.entries(json.summary.by_type)) console.log(`  ${type}: ${n}`);
  console.log(`Wrote briefs/${date}.md`);
  console.log(`Wrote briefs/${date}.json`);
  console.log(`Brief hash (sha256): ${json.brief_hash}`);

  const dry = dryRunAnchor(json.brief_hash);
  console.log('');
  console.log(dry.status);
  console.log(`  chain: ${dry.chain}`);
  console.log(`  to:    ${dry.to}`);
  console.log(`  data:  ${dry.data}`);
  console.log(`  purpose: ${dry.estimated_purpose}`);
}

main().catch((err) => {
  console.error(`Error: ${err.message}`);
  process.exit(1);
});
