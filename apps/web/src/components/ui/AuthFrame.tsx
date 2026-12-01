import React from 'react';
import { Link } from 'react-router-dom';
import { Logo } from '../brand/Logo';

export function AuthFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode; }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background text-foreground">
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8 sm:px-6 sm:py-12">
        <section aria-labelledby="auth-title" className="vf-auth-card min-w-0 space-y-5 break-words rounded-panel border border-border bg-surface p-5 sm:p-8">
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
