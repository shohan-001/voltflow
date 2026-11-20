import React, { useEffect, useId, useRef, useState } from 'react';

export function TelemetryChart({ points, label = 'Active power', unit = 'W' }: { points: { timestamp: number; value: number; }[]; label?: string; unit?: string; }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const [width, setWidth] = useState(600);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(entries => setWidth(Math.max(220, entries[0].contentRect.width)));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  const data = points.filter(point => Number.isFinite(point.timestamp) && Number.isFinite(point.value));
  const min = Math.min(0, ...data.map(point => point.value));
  const max = Math.max(1, ...data.map(point => point.value));
  const start = data[0]?.timestamp ?? 0;
  const end = data[data.length - 1]?.timestamp ?? 1;
  const left = 52, right = width - 12, top = 16, bottom = 148;
  const path = data.map((point, index) => `${index ? 'L' : 'M'}${left + (point.timestamp - start) / Math.max(1, end - start) * (right - left)},${bottom - (point.value - min) / (max - min) * (bottom - top)}`).join(' ');
  const time = (timestamp: number) => new Date(timestamp * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  return <div ref={ref} className="min-w-0">

    <svg
      viewBox={`0 0 ${width} 184`}
      className="block h-[184px] w-full overflow-visible tabular-nums"
      role="img"
      aria-labelledby={`${id}-title ${id}-desc`}>

      <title id={`${id}-title`}>{label} ({unit})</title>

      <desc id={`${id}-desc`}>{data.length >= 2 ? `${data.length} reported measurements from ${time(start)} to ${time(end)}.` : 'Waiting for at least two reported measurements.'}</desc>
      {[0, 0.5, 1].map(fraction => <g key={fraction}>

        <line
          x1={left}
          x2={right}
          y1={bottom - fraction * (bottom - top)}
          y2={bottom - fraction * (bottom - top)}
          className="stroke-border"
          strokeDasharray="3 4" />

        <text x={left - 8} y={bottom - fraction * (bottom - top) + 4} textAnchor="end" className="fill-muted-foreground text-xs">{(min + fraction * (max - min)).toFixed(0)}</text>

      </g>)}

      <text x={left} y={12} className="fill-muted-foreground text-xs">{unit}</text>
      {data.length >= 2 && <>

        <path d={path} fill="none" className="stroke-accent" strokeWidth="1.5" strokeLinejoin="round" />

        <text x={left} y={176} className="fill-muted-foreground text-xs">{time(start)}</text>

        <text x={right} y={176} textAnchor="end" className="fill-muted-foreground text-xs">{time(end)}</text>

      </>}
      {data.length < 2 && <text x={(left + right) / 2} y={86} textAnchor="middle" className="fill-muted-foreground text-xs">Waiting for readings</text>}

    </svg>

  </div>;
}
