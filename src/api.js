// Read-only client for the Coinbase Tokenized Stocks API (no key, no auth).
// Only HTTP GET is ever issued from this module.

export const BASE_URL = 'https://api.coinbase.com/v1/tokenized-stocks';

/** Error carrying the HTTP status (0 for network failures). */
export class ApiError extends Error {
  constructor(message, { status = 0, url = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.url = url;
  }
}

/** GET a path (relative to BASE_URL) and return parsed JSON. */
async function get(path, params = {}) {
  const url = new URL(BASE_URL + path);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }

  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new ApiError(`Tokenized Stocks API unreachable (${url.origin}): ${err.cause?.code ?? err.message}`, {
      url: url.href,
    });
  }

  if (!res.ok) {
    let detail = '';
    try {
      detail = (await res.text()).slice(0, 200);
    } catch {
      /* ignore body read errors */
    }
    throw new ApiError(`Tokenized Stocks API returned HTTP ${res.status} ${res.statusText} for ${url.pathname}${detail ? ` — ${detail}` : ''}`, {
      status: res.status,
      url: url.href,
    });
  }

  try {
    return await res.json();
  } catch {
    throw new ApiError(`Tokenized Stocks API returned invalid JSON for ${url.pathname}`, { status: res.status, url: url.href });
  }
}

/**
 * List every tokenized stock, following page_token pagination until exhausted.
 * The list lives in the `tokens` field of each response page.
 */
export async function listTokens({ pageSize = 100 } = {}) {
  const all = [];
  const seenTokens = new Set();
  let pageToken;
  do {
    const page = await get('', { page_size: pageSize, page_token: pageToken });
    if (!Array.isArray(page?.tokens)) {
      throw new ApiError('Unexpected response shape from /: missing "tokens" array', { url: `${BASE_URL}/` });
    }
    all.push(...page.tokens);
    pageToken = page.next_page_token || page.page_token || undefined;
    // Guard against a server that keeps returning the same cursor.
    if (pageToken) {
      if (seenTokens.has(pageToken)) break;
      seenTokens.add(pageToken);
    }
  } while (pageToken);
  return all;
}

/** Metadata for a single ticker, e.g. getMetadata('AAPLc'). */
export function getMetadata(ticker) {
  if (!ticker) throw new TypeError('getMetadata: ticker is required');
  return get(`/metadata/${encodeURIComponent(ticker)}`);
}

/** Total supply for a token contract address. */
export function getTotalSupply(contractAddress) {
  if (!contractAddress) throw new TypeError('getTotalSupply: contractAddress is required');
  return get(`/total-supply/${encodeURIComponent(contractAddress)}`);
}

/** Supported chains. */
export function getChains() {
  return get('/chains');
}

/** Chainlink NAV feed registry. */
export function getNavFeeds() {
  return get('/nav-feeds');
}
