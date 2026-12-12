// Base Sepolia (testnet) anchor module.
//
// Purpose: commit a brief's sha256 hash on-chain as transaction calldata so the brief is
// timestamped and tamper-evident. The calldata is a plain memo — no contract call, so no
// ABI encoding or external library is needed: data = 0x + utf8-hex('BRIEF:' + hash).
//
// SAFETY: this module never generates, stores, or logs a private key. A key is read ONLY
// from the BRIEF_ANCHOR_PRIVATE_KEY environment variable, and only to check that one is
// set. The CLI never calls broadcast(); the default flow is a dry run.

export const CHAIN = 'base-sepolia';
export const CHAIN_ID = 84532;

/**
 * Placeholder memo recipient. 0x...dEaD is a well-known burn address with no known key
 * holder; a 0-value self-describing memo sent there is harmless. Replace with your own
 * address (e.g. the funded wallet itself) before a real broadcast.
 */
export const MEMO_RECIPIENT = '0x000000000000000000000000000000000000dEaD';

export const KEY_ENV_VAR = 'BRIEF_ANCHOR_PRIVATE_KEY';

/** Build the (unsigned) transaction payload for a brief hash. */
export function buildAnchorPayload(briefHash) {
  if (!/^[0-9a-f]{64}$/i.test(String(briefHash))) {
    throw new TypeError('buildAnchorPayload: briefHash must be a 64-char hex sha256 string');
  }
  return {
    chain: CHAIN,
    chainId: CHAIN_ID,
    to: MEMO_RECIPIENT,
    data: '0x' + Buffer.from(`BRIEF:${briefHash}`, 'utf8').toString('hex'),
    value: '0',
  };
}

/** Describe what WOULD be broadcast. Touches no key and no network. */
export function dryRunAnchor(briefHash) {
  const payload = buildAnchorPayload(briefHash);
  return {
    status: 'DRY RUN — nothing broadcast, no key used',
    chain: `${payload.chain} (chainId ${payload.chainId})`,
    to: payload.to,
    value: `${payload.value} wei`,
    data: payload.data,
    data_decoded: `BRIEF:${briefHash}`,
    estimated_purpose: 'Timestamp the daily brief hash on Base Sepolia as a 0-value memo transaction, so anyone can verify the brief was not altered after publication.',
    payload,
  };
}

/**
 * Broadcast stub — intentionally NOT implemented and never called by the CLI.
 * Signing needs keccak256 + secp256k1 + RLP, which are deliberately left out of this
 * zero-dependency build. Wire in viem (lazy-loaded) here if you choose to go on-chain.
 */
export async function broadcast(payload, { enabled = false } = {}) {
  const hasKey = Boolean(process.env[KEY_ENV_VAR]); // presence check only; value is never read into logs
  if (!enabled || !hasKey) {
    throw new Error('Broadcast disabled: set BRIEF_ANCHOR_PRIVATE_KEY and run with --broadcast after funding the wallet with Base Sepolia ETH');
  }
  void payload;
  throw new Error('Broadcast not implemented in this zero-dependency build; add a signer (e.g. viem) in src/anchor.js');
}
