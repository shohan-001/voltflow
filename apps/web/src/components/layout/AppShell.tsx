import React, { useEffect, useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Sidebar } from './Sidebar';
import { AppFooter } from './Footer';
import { TopBar } from './TopBar';
import { Dialog } from '../ui/Dialog';
import { ErrorBoundary } from '../ui/ErrorBoundary';

export function AppShell() {
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const closeDrawer = () => { if (desktop.matches) setMobileNavOpen(false); };
    desktop.addEventListener('change', closeDrawer);
    return () => desktop.removeEventListener('change', closeDrawer);
  }, []);

  return (
    <div className="flex h-dvh min-h-0 w-full flex-col overflow-hidden print:h-auto print:overflow-visible print:bg-white">
      <a href="#main-content" className="sr-only z-[70] rounded bg-surface text-foreground focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:min-h-touch focus:px-4 focus:py-3">Skip to content</a>

      <Dialog open={mobileNavOpen} onClose={() => setMobileNavOpen(false)} title="VoltFlow navigation" closeOnBackdropClick
        className="vf-navigation-drawer m-0 mr-auto h-dvh max-h-dvh w-72 max-w-[85vw] rounded-none border-y-0 border-l-0 max-sm:my-0 max-sm:ml-0 max-sm:mr-auto max-sm:h-dvh max-sm:max-h-dvh max-sm:w-72 max-sm:max-w-[85vw] max-sm:rounded-none open:flex open:flex-col [&>div:nth-child(2)]:flex [&>div:nth-child(2)]:min-h-0 [&>div:nth-child(2)]:flex-1 [&>div:nth-child(2)]:overflow-y-auto [&>div:nth-child(2)]:p-0">
        {mobileNavOpen && <Sidebar onNavigate={() => setMobileNavOpen(false)} />}
      </Dialog>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden print:h-auto print:overflow-visible">
        <div className="hidden w-52 shrink-0 border-r border-border lg:block print:hidden"><Sidebar /></div>
        <div className="flex min-w-0 flex-1 flex-col">
          <div data-scrolled={scrolled} className="vf-app-header sticky top-0 z-30 mx-2 mt-2 shrink-0 rounded-panel border border-border bg-surface lg:mx-0 lg:mt-0 lg:rounded-none lg:border-x-0 lg:border-t-0 print:hidden">
            <TopBar onToggleMobileNav={() => setMobileNavOpen(true)} />
          </div>
          <main onScroll={event => setScrolled(event.currentTarget.scrollTop > 0)} id="main-content" tabIndex={-1} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 sm:p-6 lg:p-8 print:h-auto print:overflow-visible print:p-0">
            <div className="vf-page-stage mx-auto w-full max-w-canvas flex-1">
              <ErrorBoundary><Outlet /></ErrorBoundary>
            </div>
            <div className="mx-auto w-full max-w-canvas print:hidden"><AppFooter /></div>
          </main>
        </div>
      </div>
    </div>
  );
}
