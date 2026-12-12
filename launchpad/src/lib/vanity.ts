import { createDecipheriv, createHash } from 'crypto';
import { Connection, Keypair } from '@solana/web3.js';
import pool from '@/data/vanity.json';
import { SUFFIX } from './qbtc';

// Each entry is base64(iv[12] | tag[16] | ciphertext[64]) of a 64-byte Solana secret key.
function key() {
  const s = process.env.VANITY_SECRET;
  if (!s) throw new Error('The QBTC address stock is locked. Set VANITY_SECRET.');
  return createHash('sha256').update(s).digest();
}

function open(entry: string): Keypair {
  const raw = Buffer.from(entry, 'base64');
  const d = createDecipheriv('aes-256-gcm', key(), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  const sk = Buffer.concat([d.update(raw.subarray(28)), d.final()]);
  return Keypair.fromSecretKey(new Uint8Array(sk));
}

export const poolSize = () => (pool as string[]).length;

/** Pick a stocked keypair whose address ends in QBTC and has never been used on chain. */
export async function pickMint(c: Connection): Promise<Keypair> {
  const all = [...(pool as string[])];
  for (let i = all.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [all[i], all[j]] = [all[j], all[i]];
  }
  for (let i = 0; i < all.length; i += 25) {
    const kps = all.slice(i, i + 25).map(open);
    const infos = await c.getMultipleAccountsInfo(kps.map((k) => k.publicKey));
    const free = kps.find((k, n) => !infos[n] && k.publicKey.toBase58().endsWith(SUFFIX));
    if (free) return free;
  }
  throw new Error('Every address ending in QBTC has been used. The team needs to add more.');
}

/** Public addresses of the whole stock, used to find every token launched here. */
export function stockAddresses(): string[] {
  return (pool as string[]).map((e) => open(e).publicKey.toBase58());
}
