import { useUnifiedWalletContext, useWallet } from '@jup-ag/wallet-adapter';
import Link from 'next/link';
import { useMemo } from 'react';
import { Button, buttonVariants } from './ui/button';
import { shortenAddress, cn } from '@/lib/utils';
import { QbtcMark } from './QbtcMark';
import { MAIN_SITE, NETWORK } from '@/lib/qbtc';

export const Header = () => {
  const { setShowModal } = useUnifiedWalletContext();
  const { disconnect, publicKey } = useWallet();
  const address = useMemo(() => publicKey?.toBase58(), [publicKey]);

  return (
    <header className="sticky top-0 z-30 w-full border-b border-neutral-850 bg-black/90 backdrop-blur-md">
      {NETWORK === 'devnet' && (
        <div className="bg-amber-400 px-3 py-1 text-center text-xs font-semibold text-black">
          Test network. Tokens and QBTC here are fake and have no value.
        </div>
      )}
      <div className="flex h-14 w-full items-center justify-between gap-2 px-3 md:h-16 md:px-5">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/60">
          <QbtcMark size={26} />
          <span className="font-display truncate whitespace-nowrap text-base md:text-lg">QBTC Launch</span>
        </Link>
        <nav className="flex items-center gap-1.5 md:gap-3">
          <a href={MAIN_SITE} className="hidden px-2 py-2 text-sm text-neutral-300 hover:text-primary lg:block">Quantum Bitcoin</a>
          <Link href="/create-pool" className={cn(buttonVariants({ variant: 'outline' }), 'rounded-md')}>
            <span className="iconify ph--rocket-launch-bold h-4 w-4" />
            <span className="hidden sm:inline">Launch a token</span>
            <span className="sm:hidden">Launch</span>
          </Link>
          {address ? (
            <Button variant="secondary" className="rounded-md" onClick={() => disconnect()}>
              <span className="iconify ph--wallet-bold h-4 w-4" />
              <span className="font-plex">{shortenAddress(address)}</span>
            </Button>
          ) : (
            <Button className="rounded-md" onClick={() => setShowModal(true)}>
              <span className="hidden md:block">Connect wallet</span>
              <span className="block md:hidden">Connect</span>
            </Button>
          )}
        </nav>
      </div>
    </header>
  );
};

export default Header;
