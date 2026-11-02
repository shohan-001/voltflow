import React from 'react';
import TechStackBento from '../components/ui/interactive-tech-stack-bento-grid-with-hover-effects';
import { Layers } from 'lucide-react';

export function TechStackPage() {
  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Layers className="h-5 w-5 text-primary" />
            System Architecture & Tech Stack
          </h1>
          <p className="text-xs text-muted-foreground font-mono mt-0.5">
            Interactive Bento Grid · Frontend, Microcontroller Ingestion & Cloud Telemetry
          </p>
        </div>
      </div>

      <TechStackBento />
    </div>
  );
}
