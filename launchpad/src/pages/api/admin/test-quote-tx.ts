import type { NextApiRequest, NextApiResponse } from 'next';
import { Keypair, SystemProgram, Transaction } from '@solana/web3.js';
import {
  MINT_SIZE, TOKEN_PROGRAM_ID, createAssociatedTokenAccountInstruction, createInitializeMint2Instruction,
  createMintToInstruction, getAssociatedTokenAddressSync, getMinimumBalanceForRentExemptMint,
} from '@solana/spl-token';
import { b64, connection, finishTx, pk } from '@/lib/server';
import { NETWORK } from '@/lib/qbtc';

// Devnet only: a stand-in for QBTC so the whole flow can be tested with fake money.
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    if (NETWORK !== 'devnet') throw new Error('Test tokens are only for devnet');
    const wallet = pk(req.body?.wallet, 'Wallet');
    const c = connection();
    const mint = Keypair.generate();
    const ata = getAssociatedTokenAddressSync(mint.publicKey, wallet);
    const tx = new Transaction().add(
      SystemProgram.createAccount({ fromPubkey: wallet, newAccountPubkey: mint.publicKey, space: MINT_SIZE, lamports: await getMinimumBalanceForRentExemptMint(c), programId: TOKEN_PROGRAM_ID }),
      createInitializeMint2Instruction(mint.publicKey, 6, wallet, null),
      createAssociatedTokenAccountInstruction(wallet, ata, wallet, mint.publicKey),
      createMintToInstruction(mint.publicKey, ata, wallet, BigInt(1_000_000_000) * BigInt(1_000_000)),
    );
    await finishTx(c, tx, wallet);
    tx.partialSign(mint);
    res.status(200).json({ tx: b64(tx), mint: mint.publicKey.toBase58() });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message : 'Couldn’t build the test token' });
  }
}
