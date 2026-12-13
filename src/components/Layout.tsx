import React, { useState } from 'react';
import {
  Activity,
  AlertOctagon,
  Bell,
  Building2,
  Cpu,
  DatabaseZap,
  EyeOff,
  FileSearch,
  FlaskConical,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  Radio,
  Settings,
  Shield,
  ShieldCheck,
  Sparkles,
  UserCog,
  X,
} from 'lucide-react';
import { useVeilops } from '../context/VeilopsContext';
import type { PageId, TimeRange } from '../types/veilops';
import { ConfirmDialog } from './ui/Modal';

interface NavItem {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

interface NavGroup {
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    title: 'Operations',
    items: [
      { id: 'overview', label: 'System Overview', icon: LayoutDashboard },
      { id: 'infrastructure', label: 'Infrastructure', icon: Cpu },
      { id: 'collectors', label: 'Collectors', icon: Radio },
    ],
  },
  {
    title: 'Intelligence & Response',
    items: [
      { id: 'ai-insights', label: 'AI Insights', icon: Sparkles },
      { id: 'incidents', label: 'Incidents', icon: AlertOctagon },
    ],
  },
  {
    title: 'Privacy & Governance',
    items: [
      { id: 'privacy', label: 'Privacy', icon: EyeOff },
      { id: 'data-protection', label: 'Data Protection', icon: DatabaseZap },
      { id: 'activity-audit', label: 'Activity Audit', icon: FileSearch },
    ],
  },
  {
    title: 'Workspace',
    items: [
      { id: 'organizations', label: 'Organizations', icon: Building2 },
      { id: 'settings', label: 'Settings', icon: Settings },
      { id: 'admin', label: 'Admin', icon: UserCog, adminOnly: true },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  overview: 'System Overview',
  infrastructure: 'Infrastructure',
  collectors: 'Collectors',
  'ai-insights': 'AI Insights',
  incidents: 'Incidents',
  privacy: 'Privacy',
  'data-protection': 'Data Protection',
  'activity-audit': 'Activity Audit',
  organizations: 'Organizations',
  settings: 'Settings',
  admin: 'Admin',
};

const TIME_RANGES: TimeRange[] = ['15m', '1h', '24h', '7d', '30d'];

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    mode,
    setMode,
    currentPage,
    navigate,
    timeRange,
    setTimeRange,
    user,
    isAuthenticated,
    organizationsState,
    activeOrgId,
    setActiveOrgId,
    notificationsState,
    setAuthModalOpen,
    signOut,
  } = useVeilops();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [confirmDemoOpen, setConfirmDemoOpen] = useState(false);

  const isAdminUser =
    !user || user.role === 'admin' || user.role === 'owner';

  const organizations = organizationsState.data ?? [];
  const activeIncidents =
    notificationsState.status === 'success' && notificationsState.data
      ? notificationsState.data
      : [];

  const handleNavClick = (page: PageId) => {
    navigate(page);
    setMobileMenuOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0A0F18] border-r border-slate-800/80">
      {/* Brand Lockup */}
      <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
        <button
          type="button"
          onClick={() => handleNavClick('overview')}
          className="flex items-center gap-2.5 text-left"
        >
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-cyan-500/30 bg-cyan-500/10 text-cyan-400">
            <Shield className="h-4 w-4" />
          </div>
          <span className="text-base font-bold tracking-tight text-slate-100 whitespace-nowrap">
            VEILOPS
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-slate-100 lg:hidden"
          aria-label="Close navigation menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 py-5" aria-label="Primary navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.title}>
            <div className="mb-2 px-3 text-xs font-medium text-slate-500">
              {group.title}
            </div>
            <div className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = item.icon;
                const active = currentPage === item.id;
                const restricted = item.adminOnly && !isAdminUser;

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                      active
                        ? 'bg-cyan-500/12 text-cyan-300 border border-cyan-500/25'
                        : 'border border-transparent text-slate-400 hover:bg-slate-800/60 hover:text-slate-100'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-cyan-400' : 'text-slate-500'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {restricted && (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-slate-600" />
                    )}
                    {item.id === 'incidents' &&
                      activeIncidents.length > 0 && (
                        <span className="font-mono text-xs font-semibold text-rose-400 tabular-nums">
                          {activeIncidents.length}
                        </span>
                      )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Bottom Mode & Account Summary */}
      <div className="border-t border-slate-800/80 p-3 space-y-2.5">
        <div className="rounded-lg border border-slate-800 bg-[#0D131F] p-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Data Source</span>
            <span
              className={`font-medium ${
                mode === 'demo' ? 'text-amber-300' : 'text-emerald-400'
              }`}
            >
              {mode === 'demo' ? 'Demo Mode' : 'Production API'}
            </span>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-1 rounded-md bg-[#070B12] p-0.5 border border-slate-800/80">
            <button
              type="button"
              onClick={() => setMode('production')}
              className={`rounded px-2 py-1 text-xs font-medium transition whitespace-nowrap ${
                mode === 'production'
                  ? 'bg-slate-800 text-slate-100'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Production
            </button>
            <button
              type="button"
              onClick={() => {
                if (mode !== 'demo') setConfirmDemoOpen(true);
              }}
              className={`rounded px-2 py-1 text-xs font-medium transition whitespace-nowrap ${
                mode === 'demo'
                  ? 'bg-amber-500/20 text-amber-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Demo
            </button>
          </div>
        </div>

        {user ? (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-[#0D131F] px-3 py-2">
            <div className="min-w-0">
              <div className="truncate text-xs font-medium text-slate-200">
                {user.displayName}
              </div>
              <div className="truncate text-[11px] text-slate-500">
                {user.email} · {user.role}
              </div>
            </div>
            {mode === 'production' && (
              <button
                type="button"
                onClick={signOut}
                title="Sign out"
                aria-label="Sign out"
                className="rounded-md p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-rose-300"
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setAuthModalOpen(true)}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-3 py-2 text-xs font-medium text-cyan-300 transition hover:bg-cyan-500/20"
          >
            <LogIn className="h-3.5 w-3.5" />
            Sign In to Workspace
          </button>
        )}
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#070B12] text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-[260px] shrink-0 lg:block">
        <div className="sticky top-0 h-screen">{renderSidebarContent()}</div>
      </aside>

      {/* Mobile Sidebar Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full w-[270px]">
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Demo Mode Isolation Banner */}
        {mode === 'demo' && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/30 bg-amber-500/12 px-4 py-2 text-xs text-amber-200 sm:px-6">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <strong>Demo Mode Active:</strong> Displaying isolated demonstration data. Production telemetry is hidden and no actions are sent to the backend.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMode('production')}
              className="rounded-md border border-amber-400/40 bg-amber-500/20 px-2.5 py-1 text-xs font-medium text-amber-100 transition hover:bg-amber-500/30 whitespace-nowrap shrink-0"
            >
              Return to Production
            </button>
          </div>
        )}

        {/* Top Header Bar */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-4 border-b border-slate-800/80 bg-[#0A0F18]/95 px-4 backdrop-blur-sm sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="rounded-lg border border-slate-800 p-2 text-slate-300 hover:bg-slate-800 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-4 w-4" />
            </button>

            <div className="flex items-center gap-2 text-sm truncate">
              <span className="hidden text-slate-500 sm:inline">VEILOPS</span>
              <span className="hidden text-slate-600 sm:inline">/</span>
              <h1 className="truncate font-semibold text-slate-100">
                {PAGE_TITLES[currentPage]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            {/* Organization Selector */}
            <div className="hidden md:flex items-center">
              <select
                aria-label="Select organization"
                value={activeOrgId || ''}
                onChange={(e) => setActiveOrgId(e.target.value || null)}
                className="max-w-[200px] truncate rounded-lg border border-slate-800 bg-[#0D131F] px-3 py-1.5 text-xs font-medium text-slate-200 focus:border-cyan-500 focus:outline-none"
              >
                {organizations.length === 0 ? (
                  <option value="">No organization selected</option>
                ) : (
                  organizations.map((org) => (
                    <option key={org.id} value={org.id}>
                      {org.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* Time Range Filter */}
            <div className="hidden sm:flex items-center rounded-lg border border-slate-800 bg-[#0D131F] p-0.5">
              {TIME_RANGES.map((range) => (
                <button
                  key={range}
                  type="button"
                  onClick={() => setTimeRange(range)}
                  className={`rounded-md px-2 py-1 font-mono text-xs transition whitespace-nowrap ${
                    timeRange === range
                      ? 'bg-slate-800 text-cyan-300'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {range}
                </button>
              ))}
            </div>

            {/* Notifications Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationsOpen((v) => !v)}
                aria-label="Notifications"
                className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-[#0D131F] text-slate-300 transition hover:border-slate-700 hover:text-slate-100"
              >
                <Bell className="h-4 w-4" />
                {activeIncidents.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 font-mono text-[10px] font-semibold text-white tabular-nums">
                    {activeIncidents.length}
                  </span>
                )}
              </button>

              {notificationsOpen && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setNotificationsOpen(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 z-40 mt-2 w-80 rounded-xl border border-slate-800 bg-[#0D131F] p-4 shadow-2xl">
                    <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                      <span className="text-xs font-semibold text-slate-200">
                        Active Alert Notifications
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {mode === 'demo' ? 'Demo' : 'Live API'}
                      </span>
                    </div>

                    <div className="mt-3 space-y-2.5 max-h-72 overflow-y-auto">
                      {activeIncidents.length === 0 ? (
                        <div className="py-6 text-center">
                          <ShieldCheck className="mx-auto mb-2 h-6 w-6 text-slate-600" />
                          <p className="text-xs font-medium text-slate-300">
                            No active notifications
                          </p>
                          <p className="mt-0.5 text-[11px] text-slate-500">
                            {notificationsState.status === 'error'
                              ? 'Unable to load notifications from backend.'
                              : notificationsState.status === 'unauthorized'
                                ? 'Sign in to receive incident notifications.'
                                : 'No open or acknowledged incidents reported.'}
                          </p>
                        </div>
                      ) : (
                        activeIncidents.slice(0, 5).map((inc) => (
                          <button
                            key={inc.id}
                            type="button"
                            onClick={() => {
                              setNotificationsOpen(false);
                              navigate('incidents');
                            }}
                            className="w-full rounded-lg border border-slate-800 bg-[#070B12] p-2.5 text-left transition hover:border-slate-700"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-[11px] text-rose-400 uppercase">
                                {inc.severity}
                              </span>
                              <span className="font-mono text-[11px] text-slate-500">
                                {inc.id}
                              </span>
                            </div>
                            <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-200">
                              {inc.title}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>

            {!isAuthenticated && mode === 'production' && (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-500 px-3 py-1.5 text-xs font-semibold text-slate-950 transition hover:bg-cyan-400 whitespace-nowrap shrink-0"
              >
                <Activity className="h-3.5 w-3.5" />
                Sign In
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>

      {/* Confirmation dialog before entering Demo Mode */}
      <ConfirmDialog
        open={confirmDemoOpen}
        onClose={() => setConfirmDemoOpen(false)}
        onConfirm={() => {
          setMode('demo');
          setConfirmDemoOpen(false);
        }}
        title="Switch to Demo Mode?"
        message="Demo Mode displays simulated monitoring telemetry, collectors, and incidents for evaluation purposes only. Production API data will be hidden, and no actions will be transmitted to https://veilops.onrender.com."
        confirmLabel="Enable Demo Mode"
      />
    </div>
  );
}
