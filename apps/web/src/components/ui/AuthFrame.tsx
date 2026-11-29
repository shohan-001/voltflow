import React, { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { Footer } from '../layout/Footer';
import { Logo } from '../brand/Logo';

let authEntrancePlayed = false;

export function AuthFrame({ title, description, children }: { title: string; description: string; children: React.ReactNode; }) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!authEntrancePlayed && panel.current) {
      panel.current.classList.add('vf-auth-enter');
      authEntrancePlayed = true;
    }
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-surface text-foreground">
      <header className="mx-auto w-full max-w-lg px-4 sm:px-8">
        <Link to="/login" aria-label="VoltFlow sign in" className="inline-flex min-h-16 items-center rounded-control">
          <Logo variant="horizontal" size={28} />
        </Link>
      </header>
      <main className="mx-auto w-full max-w-lg flex-1 px-4 pb-12 pt-6 sm:px-8 sm:pt-12">
        <section ref={panel} aria-labelledby="auth-title" className="min-w-0 space-y-6 break-words">
          <div className="space-y-2">
            <h1 id="auth-title" className="text-headline-lg-mobile sm:text-headline-lg">{title}</h1>
            <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
          {children}
        </section>
      </main>
      <div className="mx-auto w-full max-w-lg px-4 sm:px-8"><Footer /></div>
    </div>
  );
}
