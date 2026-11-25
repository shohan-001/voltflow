import React, { useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Plug, Moon, Sun } from 'lucide-react';
import { ThemeProvider, useTheme } from '../../apps/web/src/context/ThemeContext';
import { Button } from '../../apps/web/src/components/ui/Button';
import { Card, CardHeader, CardTitle } from '../../apps/web/src/components/ui/Card';
import { Field } from '../../apps/web/src/components/ui/Field';
import { Input, Textarea } from '../../apps/web/src/components/ui/Input';
import { Select } from '../../apps/web/src/components/ui/Select';
import { SegmentedControl } from '../../apps/web/src/components/ui/SegmentedControl';
import { StatusChip } from '../../apps/web/src/components/ui/StatusChip';
import { StatusBadge } from '../../apps/web/src/components/ui/StatusBadge';
import { DataTable, TableHeader, TableBody, TableRow, TableHead, TableCell } from '../../apps/web/src/components/ui/DataTable';
import { Dialog } from '../../apps/web/src/components/ui/Dialog';
import { Banner } from '../../apps/web/src/components/ui/Banner';
import { Toast } from '../../apps/web/src/components/ui/Toast';
import { EmptyState } from '../../apps/web/src/components/ui/EmptyState';
import { Skeleton } from '../../apps/web/src/components/ui/Skeleton';
import { Tabs } from '../../apps/web/src/components/ui/Tabs';
import { MetricCard } from '../../apps/web/src/components/ui/MetricCard';
import '../../apps/web/src/index.css';

function Preview() {
  const { theme, toggleTheme } = useTheme();
  const [range, setRange] = useState('today');
  const [tab, setTab] = useState('readings');
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState(true);
  const cancelRef = useRef<HTMLButtonElement>(null);
  return (
    <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
      <header className="flex items-start justify-between gap-4 border-b border-border pb-6">
        <div><h1 className="text-3xl font-light tracking-tight">VoltFlow primitives</h1><p className="mt-2 text-sm text-muted-foreground">Phase 2 · Component preview with fictional sample data</p></div>
        <Button type="button" variant="secondary" size="icon" onClick={toggleTheme} aria-label="Toggle theme">{theme === 'dark' ? <Sun aria-hidden="true" className="h-5 w-5" /> : <Moon aria-hidden="true" className="h-5 w-5" />}</Button>
      </header>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle>Buttons and selection</CardTitle></CardHeader>
          <div className="flex flex-wrap gap-3">
            <Button type="button" data-contrast>Primary</Button><Button type="button" variant="secondary" data-contrast>Secondary</Button>
            <Button type="button" variant="danger" data-contrast>Switch off</Button><Button type="button" disabled data-contrast>Pending</Button>
          </div>
          <div className="mt-6"><SegmentedControl label="Preview time range" value={range} onChange={setRange} options={[{ value: 'today', label: 'Today' }, { value: 'week', label: '7 days' }, { value: 'month', label: '30 days', disabled: true }]} /></div>
          <div className="mt-6"><Button type="button" variant="outline" onClick={() => setOpen(true)}>Preview confirmation dialog</Button></div>
        </Card>
        <Card>
          <CardHeader><CardTitle>Status chips</CardTitle></CardHeader>
          <div className="flex flex-wrap gap-3">
            <StatusChip tone="success" data-contrast>Online</StatusChip><StatusChip tone="warning" data-contrast>Connecting</StatusChip><StatusChip tone="danger" data-contrast>Device offline</StatusChip><StatusChip data-contrast>No data</StatusChip><StatusChip tone="accent" data-contrast>Live</StatusChip>
          </div>
          <div className="mt-5 flex flex-wrap gap-3"><StatusBadge type="relay" status="ON" /><StatusBadge type="relay" status="OFF" /><StatusBadge type="grid" status="NORMAL" /></div>
          <p className="mt-5 text-sm leading-relaxed text-muted-foreground">Text and status marks use separate contrast colours. Real screens continue to supply their existing reported states.</p>
        </Card>
        <Card>
          <CardHeader><CardTitle>Fields</CardTitle></CardHeader>
          <div className="space-y-4">
            <Field label="Device name" hint="Use a room or outlet name.">{(props) => <Input {...props} defaultValue="Lab bench outlet" />}</Field>
            <Field label="Required field" error="Enter a name to continue.">{(props) => <Input {...props} placeholder="Device name" />}</Field>
            <Field label="Time range">{(props) => <Select {...props} defaultValue="today"><option value="today">Today</option><option value="week">This week</option></Select>}</Field>
            <Field label="Notes" hint="This field is disabled in the preview.">{(props) => <Textarea {...props} disabled defaultValue="No changes while a request is pending." />}</Field>
          </div>
        </Card>
        <div className="space-y-6">
          <Card>
            <CardHeader><CardTitle>Feedback</CardTitle></CardHeader>
            <div className="space-y-3">
              <Banner tone="warning" title="Connecting">Waiting for a connection before showing readings.</Banner>
              <Banner tone="danger" title="Request failed">Try again when the device is online.</Banner>
              {toast && <Toast tone="success" title="Preview saved" onDismiss={() => setToast(false)}>This is a sample notification.</Toast>}
            </div>
          </Card>
          <MetricCard title="Sample active power" symbol="P" value="1,200.00" unit="W" subValue="Fictional value for typography review" />
        </div>
      </div>
      <Card>
        <CardHeader><CardTitle>Data table</CardTitle></CardHeader>
        <DataTable caption="Fictional sample readings">
          <TableHeader><TableRow><TableHead>Device</TableHead><TableHead>Status</TableHead><TableHead numeric>Voltage</TableHead><TableHead numeric>Active power</TableHead></TableRow></TableHeader>
          <TableBody><TableRow><TableCell><span className="whitespace-nowrap font-code">VF-DEMO-001</span></TableCell><TableCell><StatusChip tone="success">Online</StatusChip></TableCell><TableCell numeric>230.40 V</TableCell><TableCell numeric>1,200.00 W</TableCell></TableRow>
            <TableRow><TableCell><span className="whitespace-nowrap font-code">VF-DEMO-002</span></TableCell><TableCell><StatusChip>No data</StatusChip></TableCell><TableCell numeric>—</TableCell><TableCell numeric>—</TableCell></TableRow></TableBody>
        </DataTable>
      </Card>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader><CardTitle>Tabs and loading</CardTitle></CardHeader>
          <Tabs label="Preview details" value={tab} onChange={setTab} items={[
            { value: 'readings', label: 'Readings', content: <div aria-label="Loading sample readings" role="status" className="space-y-3"><span className="sr-only">Loading sample readings</span><Skeleton className="h-5 w-2/3" /><Skeleton className="h-5 w-full" /><Skeleton className="h-5 w-5/6" /></div> },
            { value: 'unavailable', label: 'Unavailable', disabled: true, content: null },
            { value: 'notes', label: 'Notes', content: <p className="text-sm text-muted-foreground">Sample notes panel.</p> },
          ]} />
        </Card>
        <EmptyState icon={<Plug />} title="No devices yet" description="Existing screens will supply the real empty-state message and action." actionLabel="Sample action" onAction={() => setToast(true)} />
      </div>
      <Dialog open={open} onClose={() => setOpen(false)} title="Switch off outlet?" description="Preview only. No command will be sent." initialFocusRef={cancelRef}
        footer={<><Button ref={cancelRef} type="button" variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button type="button" variant="danger" onClick={() => setOpen(false)}>Switch off</Button></>}>
        <Banner tone="warning" title="Connected equipment will lose power">In the app, only a device report changes the displayed relay state.</Banner>
      </Dialog>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<ThemeProvider><Preview /></ThemeProvider>);
