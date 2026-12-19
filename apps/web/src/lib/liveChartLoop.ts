export type DrawCallback = (nowMs: number, reducedMotion: boolean) => void;

export interface RegisterChartOptions {
  /**
   * Whether this canvas participates in continuous rAF scrolling.
   * Bar charts (after initial mount draw-in) and stale/offline charts set animated=false
   * and redraw strictly on demand (data arrival, hover, resize, theme change).
   */
  animated?: boolean;
}

interface LoopEntry {
  id: string;
  callback: DrawCallback;
  animated: boolean;
  lastDrawMs: number;
}

/**
 * Single shared requestAnimationFrame coordinator for all live metric canvases.
 * - Zero React renders per animation frame.
 * - Automatically pauses when document.hidden is true (visibilitychange).
 * - Automatically switches to on-demand single redraws (no continuous scrolling)
 *   when prefers-reduced-motion: reduce is active.
 * - Staggers animated canvases round-robin (`maxDrawsPerFrame = 2` at `minFrameIntervalMs = 50ms`
 *   ~20 fps per chart) so 9 charts never bunch into a single heavy main-thread frame even under
 *   4x CPU throttling.
 */
export class SharedChartAnimationLoop {
  private entries = new Map<string, LoopEntry>();
  private order: string[] = [];
  private cursor = 0;
  private rafId: number | null = null;
  private isPausedByVisibility = false;
  private reducedMotion = false;
  private minFrameIntervalMs: number;
  private maxDrawsPerFrame: number;
  private mediaQuery: MediaQueryList | null = null;
  private initialized = false;

  constructor(minFrameIntervalMs = 50, maxDrawsPerFrame = 2) {
    this.minFrameIntervalMs = minFrameIntervalMs;
    this.maxDrawsPerFrame = Math.max(1, maxDrawsPerFrame);
  }

  private hasAnimatedEntries(): boolean {
    for (const entry of this.entries.values()) {
      if (entry.animated) return true;
    }
    return false;
  }

  private handleVisibilityChange = () => {
    this.isPausedByVisibility = typeof document !== 'undefined' && document.hidden;
    if (this.isPausedByVisibility) {
      this.stopRaf();
    } else {
      this.drawAllNow();
      this.scheduleIfNeeded();
    }
  };

  private handleMotionChange = () => {
    this.reducedMotion = Boolean(this.mediaQuery?.matches);
    if (this.reducedMotion) {
      this.stopRaf();
      this.drawAllNow();
    } else {
      this.scheduleIfNeeded();
    }
  };

  private ensureListeners(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    if (typeof document !== 'undefined') {
      this.isPausedByVisibility = Boolean(document.hidden);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }

    if (typeof window.matchMedia === 'function') {
      this.mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
      this.reducedMotion = Boolean(this.mediaQuery.matches);
      this.mediaQuery.addEventListener('change', this.handleMotionChange);
    }
  }

  private teardownListenersIfEmpty(): void {
    if (!this.initialized || this.entries.size > 0) return;
    this.initialized = false;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.mediaQuery) {
      this.mediaQuery.removeEventListener('change', this.handleMotionChange);
      this.mediaQuery = null;
    }
  }

  isReducedMotion(): boolean {
    this.ensureListeners();
    return this.reducedMotion;
  }

  setMinFrameIntervalMs(ms: number): void {
    this.minFrameIntervalMs = Math.max(0, ms);
  }

  setMaxDrawsPerFrame(count: number): void {
    this.maxDrawsPerFrame = Math.max(1, count);
  }

  register(
    id: string,
    callback: DrawCallback,
    options: RegisterChartOptions = {}
  ): () => void {
    this.ensureListeners();
    const animated = options.animated ?? true;
    const now = Date.now();
    const existed = this.entries.has(id);
    this.entries.set(id, { id, callback, animated, lastDrawMs: now });
    if (!existed) {
      this.order.push(id);
    }

    // Immediate initial draw so first paint is never blank
    if (!this.isPausedByVisibility) {
      callback(now, this.reducedMotion);
    }

    if (animated) {
      this.scheduleIfNeeded();
    }

    return () => {
      this.entries.delete(id);
      const idx = this.order.indexOf(id);
      if (idx !== -1) {
        this.order.splice(idx, 1);
        if (this.cursor >= this.order.length) {
          this.cursor = 0;
        }
      }
      if (this.entries.size === 0 || !this.hasAnimatedEntries()) {
        this.stopRaf();
      }
      if (this.entries.size === 0) {
        this.teardownListenersIfEmpty();
      }
    };
  }

  setAnimated(id: string, animated: boolean): void {
    const entry = this.entries.get(id);
    if (!entry || entry.animated === animated) return;
    entry.animated = animated;
    if (animated) {
      this.scheduleIfNeeded();
    } else if (!this.hasAnimatedEntries()) {
      this.stopRaf();
    }
  }

  /**
   * Triggers a single synchronous redraw across all registered canvases
   * (used on visibility resume, reduced-motion change, or theme switch).
   */
  drawAllNow(): void {
    if (this.isPausedByVisibility || this.entries.size === 0) return;
    const now = Date.now();
    this.entries.forEach((entry) => {
      entry.lastDrawMs = now;
      entry.callback(now, this.reducedMotion);
    });
  }

  drawOneNow(id: string): void {
    if (this.isPausedByVisibility) return;
    const entry = this.entries.get(id);
    if (entry) {
      const now = Date.now();
      entry.lastDrawMs = now;
      entry.callback(now, this.reducedMotion);
    }
  }

  private stopRaf(): void {
    if (this.rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(this.rafId);
    }
    this.rafId = null;
  }

  private scheduleIfNeeded(): void {
    if (
      this.rafId !== null ||
      this.entries.size === 0 ||
      this.isPausedByVisibility ||
      this.reducedMotion ||
      !this.hasAnimatedEntries() ||
      typeof requestAnimationFrame !== 'function'
    ) {
      return;
    }
    this.rafId = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.rafId = null;
    if (
      this.entries.size === 0 ||
      this.isPausedByVisibility ||
      this.reducedMotion ||
      !this.hasAnimatedEntries()
    ) {
      return;
    }

    const now = Date.now();
    const total = this.order.length;
    let drawn = 0;

    // Stagger round-robin: draw up to maxDrawsPerFrame due animated canvases per rAF tick
    for (let scanned = 0; scanned < total && drawn < this.maxDrawsPerFrame; scanned++) {
      const idx = (this.cursor + scanned) % total;
      const entry = this.entries.get(this.order[idx]);
      if (!entry || !entry.animated) continue;
      if (now - entry.lastDrawMs >= this.minFrameIntervalMs) {
        entry.lastDrawMs = now;
        entry.callback(now, false);
        drawn++;
        this.cursor = (idx + 1) % total;
      }
    }

    this.scheduleIfNeeded();
  };

  getRegisteredCount(): number {
    return this.entries.size;
  }

  get activeCount(): number {
    return this.entries.size;
  }

  get isRunning(): boolean {
    return this.rafId !== null;
  }
}

export const sharedChartLoop = new SharedChartAnimationLoop(50, 2);
