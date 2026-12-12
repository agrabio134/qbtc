import type { NextApiRequest, NextApiResponse } from 'next';
import { connection } from '@/lib/server';
import { autoPlan } from '@/lib/plan';

export default async function handler(_: NextApiRequest, res: NextApiResponse) {
  try {
    res.status(200).json((await autoPlan(connection())).summary);
  } catch (e) {
    res.status(400).json({ error: e instanceof Error ? e.message || e.name : 'Couldn’t work out the settings' });
  }
}
