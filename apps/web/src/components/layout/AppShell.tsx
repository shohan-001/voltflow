import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { Dialog } from '../ui/Dialog';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { IS_PREVIEW_MODE } from '../../lib/config';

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
    <div className="flex h-dvh min-h-0 w-full overflow-hidden bg-background print:h-auto print:overflow-visible print:bg-white">
      <a href="#main-content" className="sr-only z-[70] rounded bg-surface text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:px-4 focus:py-3">Skip to content</a>
      <div className="hidden h-full shrink-0 md:block print:hidden"><Sidebar /></div>

      <Dialog open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="VoltFlow navigation" closeOnBackdropClick
        className="m-0 h-dvh max-h-dvh w-80 max-w-[calc(100%-2rem)] rounded-none border-y-0 border-l-0 open:flex open:flex-col [&>div:nth-child(2)]:min-h-0 [&>div:nth-child(2)]:flex-1 [&>div:nth-child(2)]:overflow-y-auto [&>div:nth-child(2)]:p-0">
        {mobileNavOpen && <Sidebar onNavigate={() => setMobileNavOpen(false)} />}
      </Dialog>

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden print:h-auto print:overflow-visible">
        {IS_PREVIEW_MODE && (
          <div role="status" className="shrink-0 border-b border-amber-500/30 bg-amber-500/10 px-4 py-1.5 text-center font-mono text-xs text-amber-300 print:hidden">
            Preview mode: sample data, not a real meter
          </div>
        )}
        <div className="print:hidden"><TopBar onToggleMobileNav={() => setMobileNavOpen(true)} /></div>
        <main id="main-content" tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8 print:h-auto print:overflow-visible print:p-0">
          <div className="vf-page-stage mx-auto w-full max-w-canvas">
            <ErrorBoundary><Outlet /></ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  );
}
