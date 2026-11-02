import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  BatteryCharging,
  Bell,
  Cpu,
  FileText,
  Gauge,
  Layers,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../context/AuthContext';

interface SidebarProps {
  onNavigate?: () => void;
}

const baseNavItems = [
  { to: '/', label: 'Live Overview', icon: Zap },
  { to: '/waveform', label: 'Waveform Scope', icon: Activity },
  { to: '/history', label: 'Historical Data', icon: TrendingUp },
  { to: '/energy', label: 'Energy & Billing', icon: BatteryCharging },
  { to: '/alerts', label: 'Alert Monitor', icon: Bell },
  { to: '/devices', label: 'Device Management', icon: Cpu },
  { to: '/reports', label: 'Audit & Export', icon: FileText },
  { to: '/stack', label: 'Tech Stack', icon: Layers },
];

export function Sidebar({ onNavigate }: SidebarProps) {
  const { isAdmin } = useAuth();

  return (
    <aside className="w-64 flex flex-col justify-between border-r border-border bg-surface h-full">
      <div className="flex flex-col">
        {/* Brand Header */}
        <div className="h-16 flex items-center gap-3 px-6 border-b border-border">
          <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-primary-hover flex items-center justify-center text-white shadow-glow">
            <Gauge className="h-5 w-5" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold text-sm tracking-tight text-foreground">
              VOLT<span className="text-primary font-mono">FLOW</span>
            </span>
            <span className="font-mono text-[10px] text-muted-foreground uppercase tracking-wider">
              230V · 50Hz · 4000W
            </span>
          </div>
        </div>

        {/* Navigation items */}
        <nav className="p-3 space-y-1">
          {baseNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-all',
                    isActive
                      ? 'bg-primary text-white shadow-sm font-semibold'
                      : 'text-muted-foreground hover:text-foreground hover:bg-surface-elevated'
                  )
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}

          {isAdmin && (
            <div className="pt-2 mt-2 border-t border-border">
              <span className="px-3 text-[10px] uppercase font-mono font-semibold tracking-wider text-emerald-neon">
                Admin Console
              </span>
              <NavLink
                to="/devices"
                onClick={onNavigate}
                className="mt-1 flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-emerald-neon hover:bg-emerald-neon/10 transition-colors"
              >
                <Users className="h-4 w-4" />
                <span>Fleet & Users</span>
              </NavLink>
            </div>
          )}
        </nav>
      </div>

      {/* Grid Specs Footer Card */}
      <div className="p-4 m-3 rounded-xl bg-surface-elevated border border-border shadow-sm">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Grid Specs (CEB)
          </span>
          <span className="h-2 w-2 rounded-full bg-emerald-neon animate-pulse" />
        </div>
        <div className="space-y-1 font-mono text-xs text-muted-foreground">
          <div className="flex justify-between">
            <span>Nominal:</span>
            <span className="text-foreground tabular-nums">230 V ±6%</span>
          </div>
          <div className="flex justify-between">
            <span>Frequency:</span>
            <span className="text-foreground tabular-nums">50.00 Hz</span>
          </div>
          <div className="flex justify-between">
            <span>Outlet Limit:</span>
            <span className="text-primary font-semibold tabular-nums">16 A / 4000 W</span>
          </div>
        </div>
      </div>
    </aside>
  );
}
