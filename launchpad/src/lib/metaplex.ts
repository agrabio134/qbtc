import { Connection, PublicKey, SystemProgram, TransactionInstruction } from '@solana/web3.js';

/** Metaplex Token Metadata: the metadata standard pump.fun, wallets, Jupiter and DEX screeners all read. */
export const METADATA_PROGRAM = new PublicKey('metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s');

export const metadataPda = (mint: PublicKey) =>
  PublicKey.findProgramAddressSync([Buffer.from('metadata'), METADATA_PROGRAM.toBuffer(), mint.toBuffer()], METADATA_PROGRAM)[0];

const str = (s: string) => {
  const b = Buffer.from(s, 'utf8');
  const len = Buffer.alloc(4);
  len.writeUInt32LE(b.length);
  return Buffer.concat([len, b]);
};

/** CreateMetadataAccountV3 with is_mutable = false, so name, ticker, image and links can never be changed. */
export function createMetadataIx(p: { mint: PublicKey; authority: PublicKey; payer: PublicKey; name: string; symbol: string; uri: string }) {
  const data = Buffer.concat([
    Buffer.from([33]), // CreateMetadataAccountV3
    str(p.name), str(p.symbol), str(p.uri),
    Buffer.from([0, 0]), // seller fee basis points
    Buffer.from([0]), // creators: none
    Buffer.from([0]), // collection: none
    Buffer.from([0]), // uses: none
    Buffer.from([0]), // is_mutable: false
    Buffer.from([0]), // collection details: none
  ]);
  return new TransactionInstruction({
    programId: METADATA_PROGRAM,
    keys: [
      { pubkey: metadataPda(p.mint), isSigner: false, isWritable: true },
      { pubkey: p.mint, isSigner: false, isWritable: false },
      { pubkey: p.authority, isSigner: true, isWritable: false },
      { pubkey: p.payer, isSigner: true, isWritable: true },
      { pubkey: p.authority, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data,
  });
}

/** Read name, ticker and link from a Metaplex metadata account. */
export async function readMetaplex(c: Connection, mint: PublicKey) {
  const acc = await c.getAccountInfo(metadataPda(mint));
  if (!acc) return null;
  const d = acc.data;
  let o = 1 + 32 + 32;
  const next = () => {
    const n = d.readUInt32LE(o);
    const s = d.subarray(o + 4, o + 4 + n).toString('utf8').replace(/\0+$/, '').trim();
    o += 4 + n;
    return s;
  };
  return { name: next(), symbol: next(), uri: next() };
}
