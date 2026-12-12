# base-stocks-brief

A **read-only** daily brief agent for tokenized stocks on Base, built for the Base Stocks Maxxing Season (Agentic Stock Finance track). It pulls every token from the Coinbase Tokenized Stocks API, diffs against the previous snapshot, and writes a Markdown + JSON brief with a sha256 hash that can be anchored on Base Sepolia.

**It contains no trading, order, swap, buy or sell functionality.** It only issues HTTP GET requests.

## Run

```sh
npm run brief      # Node >= 20, zero dependencies, zero config
npm test           # offline smoke tests (node --test), no network
```

## What the demo shows

1. Live fetch of all tokens (paginated) — no API key.
2. Diff against the previous snapshot (`data/snapshots.json`): the first run records a baseline; later runs flag changes.
3. `briefs/YYYY-MM-DD.md` and `.json` (date in JST) with sections: Top NAV movers, New listings, Corporate actions, Notable supply changes, Paused tokens.
4. The brief's sha256 hash and an on-chain anchor **dry run** showing exactly what would be sent to Base Sepolia — nothing is broadcast and no key is used.

Flag rules: NAV move ≥ 2%; multiplier change; supply change ≥ 5% (or 0 → positive); any paused feature; NAV not updated for > 7 days; token absent from the previous snapshot.

## Architecture

| File | Role |
| --- | --- |
| `src/api.js` | Tokenized Stocks API client (`listTokens`, `getMetadata`, `getTotalSupply`, `getChains`, `getNavFeeds`) |
| `src/store.js` | JSON snapshot store at `data/snapshots.json` |
| `src/screener.js` | `screenTokens(current, previous)` → flags |
| `src/brief.js` | `generateBrief(...)` → `{markdown, json}` with `brief_hash` |
| `src/anchor.js` | Base Sepolia anchor payload, dry run, disabled `broadcast()` stub |
| `src/cli.js` | Orchestrates the run |

## Data sources & disclaimers

- Data: Coinbase Tokenized Stocks API, `https://api.coinbase.com/v1/tokenized-stocks` (public, no auth). All endpoint paths were verified live on 2026-11-27: `GET /` (list, paginated via `next_page_token`), `GET /metadata/{ticker}`, `GET /total-supply/{contract_address}`, `GET /chains`, `GET /nav-feeds`.
- Only a small subset of listed tokens carries a published NAV reference value: 13 NAV-priced tokens out of 435 listed on 2026-11-27, and 13 out of 498 listed on 2026-12-12. The brief lists the NAV-priced tokens in a table every day, so quiet days still show real data.
- NAV is a Chainlink reference value, not a live market price.
- This is not investment advice.

## Anchoring

`src/anchor.js` builds a 0-value transaction on Base Sepolia (chainId 84532) whose calldata is `0x` + hex of `BRIEF:<sha256>`. The recipient is a documented placeholder (`0x…dEaD`). The only key source is the `BRIEF_ANCHOR_PRIVATE_KEY` environment variable; the code never generates, saves or prints a key. `broadcast()` is a disabled stub and the CLI never calls it.

## Remaining user steps

1. Create a public GitHub repo and push this project.
2. Record the X demo video, tagging @buildonbase.
3. Submit the official submission form.
4. Optional: fund a testnet wallet with Base Sepolia ETH, set `BRIEF_ANCHOR_PRIVATE_KEY`, and implement the signer in `broadcast()` (e.g. lazy-loaded viem), then run with `--broadcast`. As shipped, `--broadcast` is ignored by the CLI.
