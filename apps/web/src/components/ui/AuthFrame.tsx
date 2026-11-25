import React from 'react';
import { Zap } from 'lucide-react';

export function AuthFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode; }) {
  return <div className="flex min-h-dvh flex-col">

    <header className="vf-glass mx-auto mt-4 flex min-h-16 w-[calc(100%-2rem)] max-w-6xl items-center gap-3 px-6">

      <Zap aria-hidden="true" className="h-5 w-5 text-accent-foreground" />

      <span className="vf-wordmark">VoltFlow</span>

      <span className="border-l border-border pl-3 text-xs text-muted-foreground">Energy monitor</span>

    </header>

    <main className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-8 sm:py-12">
      <section className="vf-auth-form vf-panel-featured mx-auto w-full max-w-lg space-y-6 rounded-panel border border-border bg-surface p-6 sm:p-8" aria-labelledby="auth-title">

        <div className="space-y-2">
          <h1 id="auth-title" className="text-headline-lg-mobile sm:text-headline-lg">{title}</h1>
          <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
        </div>
        {children}

      </section>

    </main>

    <footer className="px-4 py-4 text-center text-xs text-muted-foreground sm:px-8">VoltFlow · Outlet energy monitoring</footer>

  </div>;
}
