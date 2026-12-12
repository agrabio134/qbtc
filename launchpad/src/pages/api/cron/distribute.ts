import type { NextApiRequest, NextApiResponse } from 'next';
import { PublicKey, Transaction, sendAndConfirmTransaction } from '@solana/web3.js';
import { TOKEN_2022_PROGRAM_ID, createTransferCheckedInstruction, getAssociatedTokenAddressSync } from '@solana/spl-token';
import { CpAmm, getTokenProgram, getUnClaimLpFee } from '@meteora-ag/cp-amm-sdk';
import BN from 'bn.js';
import { connection } from '@/lib/server';
import { FEE_WALLET, claimTeamFees, distributor, finishLaunch, launcher, quoteInfo } from '@/lib/launch';
import { stockAddresses } from '@/lib/vanity';
import { deriveCustomizablePoolAddress } from '@meteora-ag/cp-amm-sdk';

export const config = { maxDuration: 300 };
const TOP_HOLDERS = 100; // paid per token per day
const PER_TX = 12;

/**
 * Daily, for tokens that chose holder rewards: claim the creator half's QBTC fees and share them among the
 * token's top holders by balance. Only wallets that already hold a QBTC account are paid, so nobody is charged rent
 * and the payout only reaches people who can receive it; pools and program accounts are skipped.
 */
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (process.env.CRON_SECRET && req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) return res.status(401).end();
  const c = connection(), amm = new CpAmm(c), q = await quoteInfo(c);
  const report: any[] = [];
  // Safety net: finish any launch whose pool or fee split didn't complete (for example, the creator closed the tab).
  try {
    const L = launcher().publicKey;
    const held = new Set((await amm.getPositionsByUser(L)).map((p) => p.positionState.pool.toBase58()));
    const all = stockAddresses().map((a) => new PublicKey(a));
    for (let i = 0; i < all.length; i += 100) {
      const infos = await c.getMultipleAccountsInfo(all.slice(i, i + 100));
      for (const [n, inf] of infos.entries()) {
        if (!inf) continue;
        const mint = all[i + n], pool = deriveCustomizablePoolAddress(mint, q.mint);
        if (held.has(pool.toBase58()) || !(await c.getAccountInfo(pool))) {
          report.push({ finish: mint.toBase58(), ...(await finishLaunch(c, mint).catch((e) => ({ error: String(e?.message || e) }))) });
        }
      }
    }
  } catch (e) {
    report.push({ sweep: String((e as Error)?.message || e) });
  }
  // Team fees go to the fee wallet every day even if nobody presses Claim all.
  report.push({ teamFees: await claimTeamFees(c).catch((e) => ({ error: String(e?.message || e) })) });
  const d = distributor();
  if (!d) return res.status(200).json({ report, skipped: 'No distributor wallet set' });
  for (const p of await amm.getPositionsByUser(d.publicKey)) {
    try {
      const pool = await amm.fetchPoolState(p.positionState.pool);
      const owed = getUnClaimLpFee(pool, p.positionState).feeTokenB;
      if (owed.lte(new BN(0))) { report.push({ pool: p.positionState.pool.toBase58(), skipped: 'no fees' }); continue; }
      const claim = await amm.claimPositionFee({
        owner: d.publicKey, position: p.position, pool: p.positionState.pool, positionNftAccount: p.positionNftAccount,
        tokenAMint: pool.tokenAMint, tokenBMint: pool.tokenBMint, tokenAVault: pool.tokenAVault, tokenBVault: pool.tokenBVault,
        tokenAProgram: getTokenProgram(pool.tokenAFlag), tokenBProgram: getTokenProgram(pool.tokenBFlag),
      });
      await sendAndConfirmTransaction(c, claim, [d], { commitment: 'confirmed' });

      // Holders of the launched token, largest first, real wallets only.
      const tokenProgram = (await c.getAccountInfo(pool.tokenAMint))?.owner || TOKEN_2022_PROGRAM_ID;
      const accs = await c.getParsedProgramAccounts(tokenProgram, { filters: [{ memcmp: { offset: 0, bytes: pool.tokenAMint.toBase58() } }] });
      const skip = new Set([d.publicKey.toBase58(), FEE_WALLET.toBase58()]);
      const holders = accs
        .map((a: any) => ({ owner: a.account.data.parsed?.info?.owner as string, amt: BigInt(a.account.data.parsed?.info?.tokenAmount?.amount || '0') }))
        .filter((h) => h.amt > BigInt(0) && h.owner && !skip.has(h.owner) && PublicKey.isOnCurve(new PublicKey(h.owner).toBytes()))
        .sort((a, b) => (b.amt > a.amt ? 1 : -1))
        .slice(0, TOP_HOLDERS);
      const atas = holders.map((h) => getAssociatedTokenAddressSync(q.mint, new PublicKey(h.owner), false, q.program));
      const exist: boolean[] = [];
      for (let i = 0; i < atas.length; i += 100) (await c.getMultipleAccountsInfo(atas.slice(i, i + 100))).forEach((x) => exist.push(!!x));
      const paid = holders.map((h, i) => ({ ...h, ata: atas[i] })).filter((_, i) => exist[i]);
      const total = paid.reduce((s, h) => s + h.amt, BigInt(0));
      if (!paid.length || total === BigInt(0)) { report.push({ pool: p.positionState.pool.toBase58(), claimed: owed.toString(), paid: 0 }); continue; }
      const pot = BigInt(owed.toString());
      const from = getAssociatedTokenAddressSync(q.mint, d.publicKey, false, q.program);
      const outs = paid.map((h) => ({ to: h.ata, amt: (pot * h.amt) / total })).filter((o) => o.amt > BigInt(0));
      for (let i = 0; i < outs.length; i += PER_TX) {
        const tx = new Transaction().add(...outs.slice(i, i + PER_TX).map((o) => createTransferCheckedInstruction(from, q.mint, o.to, d.publicKey, o.amt, q.decimals, [], q.program)));
        await sendAndConfirmTransaction(c, tx, [d], { commitment: 'confirmed' });
      }
      report.push({ pool: p.positionState.pool.toBase58(), claimed: owed.toString(), paid: outs.length });
    } catch (e) {
      report.push({ pool: p.positionState.pool.toBase58(), error: e instanceof Error ? e.message || e.name : 'failed' });
    }
  }
  res.status(200).json({ report });
}
