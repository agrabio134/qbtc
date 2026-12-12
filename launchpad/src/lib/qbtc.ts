export const NETWORK = (process.env.NEXT_PUBLIC_NETWORK || 'mainnet') as 'mainnet' | 'devnet';
export const QBTC_MINT = 'GuLhPtVevAzZqAMAGGU8JpeeykNBFBnGc1Cd4ejaETCH';
export const QUOTE_MINT = process.env.NEXT_PUBLIC_QUOTE_MINT || QBTC_MINT;
export const FEE_WALLET = process.env.NEXT_PUBLIC_FEE_WALLET || 'iDZNUxAXmm96YCe23CcgdggyFsRfYzQ8ncm74ANkpsT';
export const CONFIG_KEY = process.env.NEXT_PUBLIC_POOL_CONFIG_KEY || '';
export const SUFFIX = 'QBTC';
export const MAIN_SITE = 'https://quantum-bitcoin-qbtc.vercel.app';
export const QBTC_PUMP = `https://pump.fun/coin/${QBTC_MINT}`;
export const solscan = (kind: 'account' | 'tx' | 'token', id: string) =>
  `https://solscan.io/${kind}/${id}${NETWORK === 'devnet' ? '?cluster=devnet' : ''}`;
