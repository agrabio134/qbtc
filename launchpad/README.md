# QBTC Launch

A Solana token launchpad with no bonding curve. Each token opens straight into a Meteora DAMM v2 pool against QBTC,
with all liquidity locked forever, and gets a contract address ending in `QBTC`. UI started from Meteora's fun-launch.

## How it works
- `/create-pool`: anyone launches a token. The server hands out an unused address from the encrypted stock in
  `src/data/vanity.json`, signs with it, and the creator approves one transaction in their wallet.
- `/admin`: the team creates the launchpad settings (QBTC pairing, 1% fee taken in QBTC, liquidity locked at graduation)
  and claims fees. Every action is signed in the team's own wallet.
- Trading on token pages goes through Jupiter, so people can pay with SOL.

## Environment
See `.env.example`. `VANITY_SECRET` unlocks the address stock and must stay secret.

## Adding QBTC addresses
Generate keys whose address ends in QBTC (for example `solana-keygen grind --ends-with QBTC:100`), convert each secret
key to hex, one per line, then run `VANITY_SECRET=... node scripts/pack-vanity.mjs keys.txt` and redeploy.
