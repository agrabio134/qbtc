import { createHmac, timingSafeEqual, verify } from 'crypto';
import type { NextApiRequest, NextApiResponse } from 'next';
import bs58 from 'bs58';

/** Wallets allowed into the settings page. Server-only: the list is never sent to the browser. */
function adminWallets(): Set<string> {
  const raw = process.env.ADMIN_WALLETS || (process.env.TEAM_WALLETS || '').split(',').map((e) => e.split(':')[0]).join(',');
  return new Set(raw.split(',').map((s) => s.trim()).filter(Boolean));
}
const key = () => createHmac('sha256', `qbtc-admin:${process.env.VANITY_SECRET || ''}`).digest();
const mac = (v: string) => createHmac('sha256', key()).update(v).digest('base64url');

export const signInMessage = (ts: number) => `Sign in to QBTC Launch settings.\nThis is not a transaction and costs nothing.\n${ts}`;

/** Check a wallet's signed sign-in message. Returns an error message, or null when it's an admin wallet. */
export function checkSignIn(wallet: string, ts: number, signature: string): string | null {
  if (!(Math.abs(Date.now() - ts) < 5 * 60_000)) return 'Sign-in expired. Try again.';
  let ok = false;
  try {
    const pub = bs58.decode(wallet);
    ok = verify(null, Buffer.from(signInMessage(ts)), { key: { kty: 'OKP', crv: 'Ed25519', x: Buffer.from(pub).toString('base64url') }, format: 'jwk' }, bs58.decode(signature));
  } catch { ok = false; }
  if (!ok) return 'That signature didn’t check out. Try again.';
  if (!adminWallets().has(wallet)) return 'This wallet doesn’t have access to settings.';
  return null;
}

export function setSession(res: NextApiResponse, wallet: string) {
  const exp = Date.now() + 12 * 3600_000;
  const v = `${wallet}.${exp}`;
  res.setHeader('Set-Cookie', `qadmin=${v}.${mac(v)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${12 * 3600}`);
}

/** The signed-in admin wallet, or null. Re-checks the allow list, so removing a wallet locks it out at once. */
export function adminFrom(req: NextApiRequest): string | null {
  const c = req.cookies?.qadmin;
  if (!c) return null;
  const [wallet, exp, sig] = c.split('.');
  const v = `${wallet}.${exp}`;
  const want = Buffer.from(mac(v)), got = Buffer.from(sig || '');
  if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
  if (!(Number(exp) > Date.now()) || !adminWallets().has(wallet)) return null;
  return wallet;
}

export function requireAdmin(req: NextApiRequest, res: NextApiResponse): string | null {
  const w = adminFrom(req);
  if (!w) res.status(401).json({ error: 'Sign in with an admin wallet' });
  return w;
}
