// Usage: VANITY_SECRET=... node scripts/pack-vanity.mjs keys.txt
// keys.txt: one 64-byte Solana secret key per line, as hex. Appends new ones to src/data/vanity.json, encrypted.
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { createCipheriv, createHash, randomBytes } from 'crypto';
import { Keypair } from '@solana/web3.js';
const secret = process.env.VANITY_SECRET;
if (!secret) throw new Error('Set VANITY_SECRET');
const key = createHash('sha256').update(secret).digest();
const out = 'src/data/vanity.json';
const pool = existsSync(out) ? JSON.parse(readFileSync(out, 'utf8')) : [];
let added = 0, bad = 0;
for (const line of readFileSync(process.argv[2], 'utf8').split('\n').map((s) => s.trim()).filter(Boolean)) {
  const kp = Keypair.fromSecretKey(Uint8Array.from(Buffer.from(line, 'hex')));
  if (!kp.publicKey.toBase58().endsWith('QBTC')) { bad++; continue; }
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  const ct = Buffer.concat([c.update(Buffer.from(kp.secretKey)), c.final()]);
  pool.push(Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64'));
  added++;
}
writeFileSync(out, JSON.stringify(pool));
console.log(`added ${added}, rejected ${bad}, stock ${pool.length}`);
