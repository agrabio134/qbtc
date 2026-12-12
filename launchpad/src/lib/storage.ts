import { put } from '@vercel/blob';

export const storageReady = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.PINATA_JWT);

/** Store a public file and return its URL. Uses Vercel Blob if connected, otherwise Pinata (IPFS). */
export async function store(path: string, body: Buffer | string, contentType: string): Promise<string> {
  if (process.env.BLOB_READ_WRITE_TOKEN) {
    return (await put(path, body, { access: 'public', contentType, addRandomSuffix: false })).url;
  }
  const jwt = process.env.PINATA_JWT;
  if (!jwt) throw new Error('Image storage isn’t connected yet. The team needs to finish setup.');
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(typeof body === 'string' ? Buffer.from(body) : body)], { type: contentType }), path.split('/').pop());
  // A "/" in the name makes Pinata wrap the file in a folder, so the link would open a folder instead of the file.
  form.append('pinataMetadata', JSON.stringify({ name: path.replace(/\//g, '-') }));
  form.append('pinataOptions', JSON.stringify({ wrapWithDirectory: false }));
  const r = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', { method: 'POST', headers: { Authorization: `Bearer ${jwt}` }, body: form });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.IpfsHash) throw new Error('Uploading to IPFS failed. Try again in a moment.');
  // The team's own Pinata gateway serves fresh uploads instantly, so pump.fun, Jupiter and wallets read the name and image on first try.
  return `https://${process.env.PINATA_GATEWAY || 'ipfs.io'}/ipfs/${j.IpfsHash}`;
}

/** Fetch an IPFS link through Pinata's fast gateway. Tokens from before the folder fix get their file found inside the folder. */
const GATEWAY = process.env.PINATA_GATEWAY || 'gateway.pinata.cloud';
export const viaGateway = (u: string) => u.replace(/^https?:\/\/ipfs\.io\/ipfs\//, `https://${GATEWAY}/ipfs/`);
async function get(u: string) {
  const r = await fetch(viaGateway(u), { signal: AbortSignal.timeout(6000) });
  return r.ok ? r : null;
}
export async function readMetadata(uri: string, mint: string): Promise<Record<string, any>> {
  for (const u of [uri, `${uri.replace(/\/$/, '')}/${mint}.json`]) {
    const r = await get(u).catch(() => null);
    const j = r && (await r.json().catch(() => null));
    if (j && typeof j === 'object' && (j.name || j.image)) {
      if (j.image && !(await isImage(j.image))) {
        for (const ext of ['png', 'jpg', 'gif', 'webp']) {
          const alt = `${String(j.image).replace(/\/$/, '')}/${mint}.${ext}`;
          if (await isImage(alt)) { j.image = alt; break; }
        }
      }
      if (j.image) j.image = viaGateway(j.image);
      return j;
    }
  }
  return {};
}
async function isImage(u: string) {
  const r = await fetch(viaGateway(u), { method: 'HEAD', signal: AbortSignal.timeout(6000) }).catch(() => null);
  return !!r?.ok && /^image\//.test(r.headers.get('content-type') || '');
}
