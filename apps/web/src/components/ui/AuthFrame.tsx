import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../brand/Logo';

export function AuthFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode; }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-6 sm:px-6 sm:py-12">
        <section aria-labelledby="auth-title" className="vf-auth-card min-w-0 space-y-6 break-words rounded-panel border border-border bg-surface p-4 sm:p-8">
          <Link to="/login" aria-label="VoltFlow sign in" className="inline-flex min-h-touch items-center rounded-control">
            <Logo variant="horizontal" size={28} />
          </Link>
          <div className="space-y-2">
            <h1 id="auth-title" className="text-headline-lg-mobile sm:text-headline-lg">{title}</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
          {children}
        </section>
      </main>
    </div>
  );
}
