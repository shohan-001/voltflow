import React from 'react';
import { Zap } from 'lucide-react';
import { BrandSchematic } from './BrandSchematic';

export function AuthFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode; }) {
  return <div className="flex min-h-dvh flex-col bg-background">

    <header className="flex min-h-16 items-center gap-3 border-b border-border bg-surface px-4 sm:px-8">

      <Zap aria-hidden="true" className="h-5 w-5 text-accent-foreground" />

      <span className="vf-wordmark">VoltFlow</span>

      <span className="border-l border-border pl-3 text-xs text-muted-foreground">Energy monitor</span>

    </header>

    <main className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20">

      <div className="vf-auth-story hidden space-y-7 lg:block">
        <p className="vf-eyebrow">Energy, understood</p>
        <p className="max-w-md font-display text-5xl font-medium leading-[1.08] tracking-[-0.055em] xl:text-6xl">See your power.<br /><span className="text-accent-foreground">Know your impact.</span></p>
        <p className="max-w-sm text-base leading-relaxed text-muted-foreground">A considered view of your outlets, live readings and energy use. Everything you need to stay in control.</p>
        <BrandSchematic />
        <div className="grid grid-cols-3 gap-4 border-t border-border pt-5 text-xs text-muted-foreground">
          <span>Live measurements</span><span>Energy insights</span><span>Shared access</span>
        </div>
      </div>

      <section className="vf-auth-form vf-panel-featured mx-auto w-full max-w-lg space-y-6 rounded-xl border border-border bg-surface p-6 sm:p-8" aria-labelledby="auth-title">

        <div className="space-y-2">
          <h1 id="auth-title" className="text-headline-lg-mobile sm:text-headline-lg">{title}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {children}

      </section>

    </main>

    <footer className="border-t border-border px-4 py-4 text-xs text-muted-foreground sm:px-8">VoltFlow · Outlet energy monitoring</footer>

  </div>;
}
