/** Shown on every token page in place of a bonding curve. */
export function LockedPanel({ className = '' }: { className?: string }) {
  const rows = [
    ['No bonding curve', 'Trades on a real Meteora pool from the first second.'],
    ['Liquidity locked forever', 'Locked when the pool opened. Nobody can pull it.'],
    ['Mint authority revoked', 'No more tokens can ever be created.'],
    ['Paired with QBTC', 'Every buy adds QBTC to the pool.'],
  ];
  return (
    <div className={`rounded-lg border border-emerald/40 bg-emerald/5 p-3 ${className}`}>
      <div className="mb-2 flex items-center gap-2 text-sm font-semibold text-emerald">
        <span className="iconify ph--lock-key-bold h-4 w-4" /> Locked at launch
      </div>
      <ul className="space-y-1.5 text-xs">
        {rows.map(([t, d]) => (
          <li key={t}><span className="text-neutral-100">{t}.</span> <span className="text-neutral-400">{d}</span></li>
        ))}
      </ul>
    </div>
  );
}
