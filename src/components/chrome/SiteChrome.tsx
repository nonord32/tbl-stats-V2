'use client';
// Wraps the global TBL chrome (top strip, top nav, footer, mobile tab bar)
// and conditionally hides it on routes that should feel like their own
// product — /fantasy/* renders as a standalone fantasy app, no TBL Stats
// branding around it.
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import type { ScoreBug } from '@/lib/broadcast';
import { TopStrip } from './TopStrip';
import { TopNav } from './TopNav';
import { MobileTabBar } from './MobileTabBar';
import { GazetteFooter } from './GazetteFooter';
import { StickyMasthead } from './StickyMasthead';
import { ScrollFx } from '@/components/fx/ScrollFx';
import { fxEnabled } from '@/components/fx/rollout';

function hideChromeFor(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname === '/8-0') return true; // standalone dark game
  return pathname === '/fantasy' || pathname.startsWith('/fantasy/');
}

export function SiteChrome({ children, bug = null }: { children: ReactNode; bug?: ScoreBug | null }) {
  const pathname = usePathname();
  const hide = hideChromeFor(pathname);
  return (
    <>
      {!hide && <TopNav />}
      {!hide && <TopStrip bug={bug} />}
      {!hide && fxEnabled(pathname ?? '') && <StickyMasthead />}
      <main>{children}</main>
      {!hide && <GazetteFooter />}
      {!hide && <MobileTabBar />}
      <ScrollFx />
    </>
  );
}
