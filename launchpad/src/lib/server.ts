import { Connection, PublicKey, Transaction } from '@solana/web3.js';
import { NETWORK } from './qbtc';

export const RPC_URL =
  process.env.RPC_URL || (NETWORK === 'devnet' ? 'https://api.devnet.solana.com' : 'https://api.mainnet-beta.solana.com');
export const connection = () => new Connection(RPC_URL, 'confirmed');

export function pk(v: unknown, name: string): PublicKey {
  try { return new PublicKey(String(v)); } catch { throw new Error(`${name} isn't a valid Solana address`); }
}
export async function finishTx(c: Connection, tx: Transaction, payer: PublicKey) {
  const { blockhash } = await c.getLatestBlockhash();
  tx.feePayer = payer;
  tx.recentBlockhash = blockhash;
  return tx;
}
export const b64 = (tx: Transaction) => tx.serialize({ requireAllSignatures: false, verifySignatures: false }).toString('base64');
