import React from 'react';
import { NavLink } from 'react-router-dom';
import {
  Activity,
  Bell,
  Cpu,
  FileText,
  Home,
  LineChart,
  Receipt,
  Settings,
  Users,
  Zap,
} from 'lucide-react';
import { cn } from '../../lib/utils';
import { useAuth } from '../../context/AuthContext';
import { usePendingOwnerRequests } from '../../hooks/usePendingOwnerRequests';
import { useAlerts } from '../../context/AlertContext';

interface SidebarProps {
  onNavigate?: () => void;
}

export function Sidebar({ onNavigate }: SidebarProps) {
  const { isAdmin } = useAuth();
  const pendingRequestsCount = usePendingOwnerRequests();
  const { unreadCount } = useAlerts();

  const navItems = [
    { to: '/', label: 'Dashboard', icon: Home },
    { to: '/history', label: 'Historical Data', icon: LineChart },
    { to: '/energy', label: 'Energy & Billing', icon: Receipt },
    {
      to: '/alerts',
      label: 'Alert Monitor',
      icon: Bell,
      badge: unreadCount > 0 ? (unreadCount > 99 ? '99+' : String(unreadCount)) : undefined,
    },
    {
      to: '/devices',
      label: 'Device Management',
      icon: Settings,
      badge: pendingRequestsCount > 0 ? String(pendingRequestsCount) : undefined,
    },
    { to: '/reports', label: 'Audit & Export', icon: FileText },
  ];

  return (
    <aside className="w-64 flex flex-col justify-between border-r border-border bg-surface h-full relative overflow-hidden select-none">
      <div className="flex flex-col z-10">
        {/* Brand Header */}
        <div className="h-16 flex items-center gap-3 px-6 border-b border-border/70">
          <div className="h-8 w-8 rounded-lg bg-primary/20 border border-primary/40 flex items-center justify-center text-primary shadow-[0_0_12px_rgba(255,102,0,0.35)]">
            <Zap className="h-4 w-4 fill-primary text-primary" />
          </div>
          <div className="flex flex-col">
            <span className="font-bold text-base tracking-tight text-foreground font-sans">
              VoltFlow
            </span>
            <span className="text-[11px] text-muted-foreground leading-none">
              Smart Energy Meter
            </span>
          </div>
        </div>

        {/* Navigation items */}
        <nav className="p-3 space-y-1.5 mt-2">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-150',
                    isActive
                      ? 'bg-gradient-to-r from-primary to-[#E65C00] text-white font-semibold shadow-[0_2px_10px_rgba(255,102,0,0.3)]'
                      : 'text-muted-foreground hover:text-foreground hover:bg-surface-elevated/70'
                  )
                }
              >
                <div className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </div>
                {item.badge && (
                  <span className="px-1.5 py-0.2 rounded-full bg-crimson-alert text-white text-[10px] font-bold shadow-sm">
                    {item.badge}
                  </span>
                )}
              </NavLink>
            );
          })}

          {isAdmin && (
            <div className="pt-3 mt-3 border-t border-border/60">
              <span className="px-3 text-[10px] uppercase font-mono font-semibold tracking-wider text-emerald-neon">
                Admin Console
              </span>
              <NavLink
                to="/admin"
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'mt-1 flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-xs font-medium transition-all duration-150',
                    isActive
                      ? 'bg-gradient-to-r from-emerald-neon/20 to-emerald-neon/10 text-emerald-neon font-semibold border border-emerald-neon/30 shadow-[0_2px_8px_rgba(0,230,118,0.2)]'
                      : 'text-emerald-neon hover:bg-emerald-neon/10'
                  )
                }
              >
                <Users className="h-4 w-4 shrink-0" />
                <span>Fleet & Outlets</span>
              </NavLink>
            </div>
          )}
        </nav>
      </div>

      {/* Grid Specs Footer Card with subtle tech backdrop */}
      <div className="p-3 m-3 z-10">
        {/* Subtle decorative mesh in background */}
        <div className="p-3.5 rounded-xl bg-surface-elevated/80 border border-border shadow-sm backdrop-blur-sm">
          <div className="flex items-center gap-2 mb-2.5">
            <span className="h-2 w-2 rounded-full bg-emerald-neon animate-pulse" />
            <span className="text-xs font-semibold tracking-tight text-foreground">
              Grid Specs (CEB)
            </span>
          </div>
          <div className="space-y-1.5 font-mono text-xs text-muted-foreground">
            <div className="flex justify-between items-center">
              <span>Nominal Voltage</span>
              <span className="text-foreground tabular-nums font-medium">230 V ±6%</span>
            </div>
            <div className="flex justify-between items-center">
              <span>Frequency</span>
              <span className="text-foreground tabular-nums font-medium">50.00 Hz</span>
            </div>
            <div className="flex justify-between items-center">
              <span>Outlet Limit</span>
              <span className="text-primary font-semibold tabular-nums">16 A / 4000 W</span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
