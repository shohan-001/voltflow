import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { Dialog } from '../ui/Dialog';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { APP_BUILD_COMMIT } from '../../lib/config';

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const desktop = window.matchMedia('(min-width: 768px)');
    const closeDrawer = () => { if (desktop.matches) setMobileNavOpen(false); };
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);

  return (
    <div className="flex h-dvh min-h-0 w-full flex-col overflow-hidden print:h-auto print:overflow-visible print:bg-white">
      <a href="#main-content" className="sr-only z-[70] rounded bg-surface text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:min-h-touch focus:px-4 focus:py-3">Skip to content</a>


      <Dialog open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="VoltFlow navigation" closeOnBackdropClick
        className="ml-2 mr-auto max-h-[calc(100dvh-1rem)] w-80 max-w-[calc(100%-1rem)] rounded-dialog open:flex open:flex-col [&>div:nth-child(2)]:min-h-0 [&>div:nth-child(2)]:flex-1 [&>div:nth-child(2)]:overflow-y-auto [&>div:nth-child(2)]:p-0">
        {mobileNavOpen && <Sidebar onNavigate={() => setMobileNavOpen(false)} />}
      </Dialog>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden print:h-auto print:overflow-visible">
        <div className="vf-shell-chrome vf-glass relative z-30 mx-auto mt-2 w-[calc(100%-1rem)] max-w-canvas shrink-0 sm:mt-4 sm:w-[calc(100%-3rem)] print:hidden">
          <div className="hidden md:block"><Sidebar /></div>
          <TopBar onToggleMobileNav={() => setMobileNavOpen(true)} />
        </div>
        <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 print:h-auto print:overflow-visible print:p-0">
          <div className="vf-page-stage mx-auto w-full max-w-canvas">
            <ErrorBoundary><Outlet /></ErrorBoundary>
            <footer className="mt-8 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-4 text-xs text-muted-foreground print:hidden">
              <span>VoltFlow Smart Outlet Telemetry</span>
              <span title={APP_BUILD_COMMIT} className="font-mono tabular-nums">
                Build {APP_BUILD_COMMIT === 'unknown' ? 'unknown' : APP_BUILD_COMMIT.slice(0, 7)}
              </span>
            </footer>
          </div>
        </main>
      </div>
    </div>
  );
}
