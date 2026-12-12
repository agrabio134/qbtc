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
  form.append('pinataMetadata', JSON.stringify({ name: path }));
  const r = await fetch('https://api.pinata.cloud/pinning/pinFileToIPFS', { method: 'POST', headers: { Authorization: `Bearer ${jwt}` }, body: form });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.IpfsHash) throw new Error('Uploading to IPFS failed. Try again in a moment.');
  return `https://ipfs.io/ipfs/${j.IpfsHash}`;
}
