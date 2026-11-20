import React from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { AppShell } from '../../apps/web/src/components/layout/AppShell';
import { ThemeProvider } from '../../apps/web/src/context/ThemeContext';
import { Button } from '../../apps/web/src/components/ui/Button';
import { Card, CardHeader, CardTitle } from '../../apps/web/src/components/ui/Card';
import { Select } from '../../apps/web/src/components/ui/Select';
import { Field } from '../../apps/web/src/components/ui/Field';
import { ShellPreviewProvider, usePreviewControls } from './shell-preview-state';
import '../../apps/web/src/index.css';

function Placeholder() {
  const { pathname } = useLocation();
  const controls = usePreviewControls();
  const client = useQueryClient();
  const names: Record<string, string> = { '/': 'Dashboard', '/history': 'History', '/energy': 'Energy', '/alerts': 'Alerts', '/devices': 'Devices', '/reports': 'Reports' };
  return <div className="space-y-6">
    <div><p className="mb-2 text-xs text-muted-foreground">Phase 3 · Fictional preview data</p><h1 className="text-3xl font-light tracking-tight">{names[pathname] || 'Preview'}</h1><p className="mt-3 max-w-xl text-sm leading-relaxed text-muted-foreground">Page layouts follow in Phase 4. This preview exercises the real shell components with isolated sample data.</p></div>
    <Card className="max-w-xl"><CardHeader><CardTitle>Preview state</CardTitle></CardHeader>
      <Field label="Preview connection">{props => <Select {...props} value={controls.status} onChange={event => controls.setStatus(event.target.value)}>
        <option value="LIVE">Live</option><option value="CONNECTING">Connecting</option><option value="RECONNECTING">Reconnecting</option><option value="DEVICE_OFFLINE">Device offline</option><option value="NO_DATA">No data</option><option value="DISCONNECTED">Disconnected</option>
      </Select>}</Field>
      <div className="mt-4 flex flex-wrap gap-3"><Button type="button" variant="outline" onClick={() => window.dispatchEvent(new Event('vf-preview-reading'))}>Update sample reading</Button><Button type="button" variant="outline" onClick={() => { controls.addAlert(); client.invalidateQueries({ queryKey: ['alert-events'] }); }}>Add sample alert</Button><Button type="button" variant="outline" onClick={() => controls.setAdmin(!controls.admin)}>Preview {controls.admin ? 'member' : 'admin'}</Button></div>
      <p className="mt-4 text-xs text-muted-foreground">Scenario: <span data-preview-scenario>{controls.scenario}</span></p>
      {controls.signedOut && <p role="status" className="mt-3 text-sm">Preview sign-out received.</p>}
    </Card>
  </div>;
}

const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
createRoot(document.getElementById('root')!).render(<QueryClientProvider client={client}><ThemeProvider><ShellPreviewProvider><MemoryRouter><Routes><Route element={<AppShell />}><Route path="*" element={<Placeholder />} /></Route></Routes></MemoryRouter></ShellPreviewProvider></ThemeProvider></QueryClientProvider>);
