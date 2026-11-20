import React, { useEffect, useRef } from 'react';
import { Zap } from 'lucide-react';
import { BrandSchematic } from './BrandSchematic';

export function AuthFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Subtle ambient micro-particles drifting upward (mimicking electrical atmospheric ionization)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    type Particle = { x: number; y: number; v: number; o: number; size: number };
    let particles: Particle[] = [];

    const createParticle = (): Particle => ({
      x: Math.random() * width,
      y: Math.random() * height,
      v: Math.random() * 0.22 + 0.05,
      o: Math.random() * 0.25 + 0.1,
      size: Math.random() > 0.85 ? 1.5 : 1,
    });

    const init = () => {
      particles = [];
      const count = Math.min(Math.floor((width * height) / 12000), 65);
      for (let i = 0; i < count; i++) {
        particles.push(createParticle());
      }
    };

    const handleResize = () => {
      if (!canvas) return;
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
      init();
    };

    window.addEventListener('resize', handleResize);
    init();

    const draw = () => {
      ctx.clearRect(0, 0, width, height);
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.y -= p.v;
        if (p.y < 0) {
          p.x = Math.random() * width;
          p.y = height + Math.random() * 20;
          p.v = Math.random() * 0.22 + 0.05;
          p.o = Math.random() * 0.25 + 0.1;
        }
        ctx.fillStyle = `rgba(241, 245, 249, ${p.o})`;
        ctx.fillRect(p.x, p.y, p.size, p.size * 1.5);
      }
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);

    return () => {
      window.removeEventListener('resize', handleResize);
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-background">
      {/* Subtle background radial vignette for deep contrast */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 [background:radial-gradient(80%_60%_at_50%_35%,rgba(255,255,255,0.035),transparent_70%)]"
      />

      {/* Animated CAD architectural grid lines */}
      <div aria-hidden="true" className="vf-accent-lines pointer-events-none absolute inset-0 overflow-hidden">
        <div className="vf-hline top-[18%]" />
        <div className="vf-hline top-[52%]" />
        <div className="vf-hline top-[84%]" />
        <div className="vf-vline left-[20%]" />
        <div className="vf-vline left-[50%]" />
        <div className="vf-vline left-[80%]" />
      </div>

      {/* Atmospheric micro-particle canvas */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 h-full w-full opacity-40 mix-blend-screen"
      />

      <header className="relative z-10 flex min-h-16 items-center gap-3 border-b border-border bg-surface/80 backdrop-blur px-4 sm:px-8">
        <Zap aria-hidden="true" className="h-5 w-5 text-accent-foreground" />
        <span className="vf-wordmark">VoltFlow</span>
        <span className="border-l border-border pl-3 text-xs text-muted-foreground">Energy monitor</span>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 py-8 sm:px-8 sm:py-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-20">
        <div className="vf-auth-story hidden max-w-lg space-y-6 lg:block">
          <p className="vf-eyebrow">Energy, understood</p>
          <p className="font-display text-5xl font-medium leading-[1.08] tracking-[-0.055em] xl:text-6xl">
            See your power.<br />
            <span className="text-accent-foreground">Know your impact.</span>
          </p>
          <p className="text-base leading-relaxed text-muted-foreground">
            A considered view of your outlets, live readings and energy use. Everything you need to stay in control.
          </p>
          <BrandSchematic />
          <div className="grid grid-cols-3 gap-4 border-t border-border pt-4 text-xs text-muted-foreground">
            <span>Live measurements</span>
            <span>Energy insights</span>
            <span>Shared access</span>
          </div>
        </div>

        <section
          className="vf-auth-form vf-auth-card-animate vf-panel-featured mx-auto w-full max-w-lg space-y-6 rounded-xl border border-border bg-surface/90 backdrop-blur p-6 sm:p-8"
          aria-labelledby="auth-title"
        >
          <div className="space-y-2">
            <h1 id="auth-title" className="text-headline-lg-mobile sm:text-headline-lg">
              {title}
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">{description}</p>
          </div>
          {children}
        </section>
      </main>

      <footer className="relative z-10 border-t border-border bg-surface/80 backdrop-blur px-4 py-4 text-xs text-muted-foreground sm:px-8">
        VoltFlow · Outlet energy monitoring
      </footer>
    </div>
  );
}
