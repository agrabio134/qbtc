import { Keypair, Transaction } from '@solana/web3.js';

/** Ask the wallet to sign a server-built transaction, then send it through our RPC. */
export async function signAndSend(txB64: string, signTransaction: (t: Transaction) => Promise<Transaction>, extra: Keypair[] = []) {
  const tx = Transaction.from(Buffer.from(txB64, 'base64'));
  if (extra.length) tx.partialSign(...extra);
  const signed = await signTransaction(tx);
  const r = await fetch('/api/send-transaction', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ signedTransaction: signed.serialize().toString('base64') }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error || 'Sending failed');
  return j.signature as string;
}

export async function post<T = any>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
  return j;
}

/** One wallet prompt for several transactions, then send them in order, each confirmed before the next. */
export async function signAllAndSend(
  txsB64: string[],
  signAll: (t: Transaction[]) => Promise<Transaction[]>,
  extra: Keypair[][],
  onSent?: (i: number, sig: string) => void,
) {
  const txs = txsB64.map((b, i) => {
    const t = Transaction.from(Buffer.from(b, 'base64'));
    if (extra[i]?.length) t.partialSign(...extra[i]);
    return t;
  });
  const signed = await signAll(txs);
  const sigs: string[] = [];
  for (let i = 0; i < signed.length; i++) {
    const r = await fetch('/api/send-transaction', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signedTransaction: signed[i].serialize().toString('base64') }),
    });
    const j = await r.json();
    if (!r.ok) throw Object.assign(new Error(j.error || 'Sending failed'), { step: i });
    sigs.push(j.signature);
    onSent?.(i, j.signature);
  }
  return sigs;
}
