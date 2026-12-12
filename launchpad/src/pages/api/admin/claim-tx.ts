import type { NextApiRequest, NextApiResponse } from 'next';
import { CpAmm, getTokenProgram } from '@meteora-ag/cp-amm-sdk';
import { b64, connection, finishTx, pk } from '@/lib/server';
import { FEE_WALLET } from '@/lib/launch';

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const wallet = pk(req.body?.wallet, 'Wallet');
    if (!wallet.equals(FEE_WALLET)) throw new Error('Connect the team’s fee wallet to claim');
    const position = pk(req.body?.position, 'Position');
    const c = connection();
    const amm = new CpAmm(c);
    const ps = await amm.fetchPositionState(position);
    const pool = await amm.fetchPoolState(ps.pool);
    const nftAccount = (await amm.getPositionsByUser(wallet)).find((p) => p.position.equals(position))?.positionNftAccount;
    if (!nftAccount) throw new Error('That position isn’t held by the fee wallet');
    const tx = await amm.claimPositionFee({
      owner: wallet, position, pool: ps.pool, positionNftAccount: nftAccount,
      tokenAMint: pool.tokenAMint, tokenBMint: pool.tokenBMint, tokenAVault: pool.tokenAVault, tokenBVault: pool.tokenBVault,
      tokenAProgram: getTokenProgram(pool.tokenAFlag), tokenBProgram: getTokenProgram(pool.tokenBFlag),
    });
    await finishTx(c, tx, wallet);
    res.status(200).json({ tx: b64(tx) });
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t build the claim' });
  }
}
