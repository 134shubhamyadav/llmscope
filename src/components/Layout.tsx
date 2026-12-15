import React, { useState } from 'react';
import {
  Activity,
  Cpu,
  GitCompare,
  ListTree,
  Network,
  ScrollText,
  Bell,
  IndianRupee,
  Settings,
  Menu,
  X,
  BookOpen,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ChevronRight,
  User,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTelemetry, type NavSection } from '../context/TelemetryContext';
import type { Environment, TimeRange } from '../types/telemetry';
import { formatDateTime } from '../utils/format';

const NAV_ITEMS: Array<{
  id: NavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'overview', label: 'Overview', icon: Activity },
  { id: 'reliability', label: 'Reliability & FinOps', icon: ShieldCheck },
  { id: 'models', label: 'Models', icon: Cpu },
  { id: 'compare', label: 'Compare', icon: GitCompare },
  { id: 'requests', label: 'Requests', icon: ListTree },
  { id: 'traces', label: 'Traces', icon: Network },
  { id: 'logs', label: 'Logs', icon: ScrollText },
  { id: 'alerts', label: 'Alerts', icon: Bell },
  { id: 'analytics', label: 'Analytics', icon: IndianRupee },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const TIME_RANGES: Array<{ value: TimeRange; label: string }> = [
  { value: '15m', label: '15m' },
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
];

function LLMScopeMark() {
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect x="2" y="2" width="20" height="20" rx="5" fill="#151C2C" stroke="#8B5CF6" strokeWidth="1.5" />
      <path
        d="M6.5 14.5L9.5 10.5L12.5 13L16 8.5L18 11"
        stroke="#F97316"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="10.5" r="1.3" fill="#8B5CF6" />
      <circle cx="16" cy="8.5" r="1.3" fill="#38BDF8" />
    </svg>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    activeSection,
    setActiveSection,
    timeRange,
    setTimeRange,
    environmentFilter,
    setEnvironmentFilter,
    settings,
    overview,
    alertEvents,
    simulateIncident,
    resolveIncident,
    resetDemoData,
    liveStreamEnabled,
    setLiveStreamEnabled,
    setDocsOpen,
    toasts,
    dismissToast,
  } = useTelemetry();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const firingAlerts = alertEvents.filter((a) => a.status === 'firing');
  const incidentActive = overview?.incidentActive || false;

  const handleIncidentToggle = async () => {
    setBusyAction('incident');
    try {
      if (incidentActive) {
        await resolveIncident();
      } else {
        await simulateIncident();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const handleReset = async () => {
    setBusyAction('reset');
    try {
      await resetDemoData();
    } finally {
      setBusyAction(null);
    }
  };

  const currentNavLabel = NAV_ITEMS.find((n) => n.id === activeSection)?.label || 'Overview';

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#111827] border-r border-[#263247] w-60 shrink-0">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-[#263247]">
        <button
          onClick={() => {
            setActiveSection('overview');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#8B5CF6] rounded"
        >
          <LLMScopeMark />
          <div className="leading-tight">
            <div className="text-[15px] font-bold tracking-tight text-white whitespace-nowrap">
              LLMScope
            </div>
            <div className="text-[11px] text-slate-400 whitespace-nowrap">
              Monitor · Compare · Diagnose
            </div>
          </div>
        </button>
        <button
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden p-1.5 text-slate-400 hover:text-white rounded"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Primary">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          const alertCount = item.id === 'alerts' ? firingAlerts.length : 0;

          return (
            <button
              key={item.id}
              onClick={() => {
                setActiveSection(item.id);
                setMobileMenuOpen(false);
              }}
              className={`w-full flex items-center justify-between px-3 py-2 text-[13px] font-medium rounded-md transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#1B2435] text-white'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-[#151C2C]'
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[#8B5CF6]' : 'text-slate-500'
                  }`}
                />
                <span>{item.label}</span>
              </span>
              {alertCount > 0 && (
                <span className="font-mono tabular-nums text-xs font-semibold text-[#EF4444]">
                  {alertCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Sidebar Bottom: Workspace, Status, Profile, Docs */}
      <div className="p-3 border-t border-[#263247] space-y-3 text-xs">
        <div className="px-2 space-y-1">
          <div className="text-slate-300 font-medium truncate">{settings.workspaceName}</div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Monitoring</span>
            <span
              className={`font-medium ${
                incidentActive
                  ? 'text-[#EF4444]'
                  : settings.demoMode
                    ? 'text-[#F97316]'
                    : 'text-[#22C55E]'
              }`}
            >
              {incidentActive
                ? 'Incident Active'
                : settings.demoMode
                  ? 'Demo Simulated'
                  : 'Live Telemetry'}
            </span>
          </div>
        </div>

        <button
          onClick={() => {
            setDocsOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full flex items-center justify-between px-2.5 py-2 text-slate-300 hover:text-white bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors"
        >
          <span className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Stack & Docs</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
        </button>

        <div className="flex items-center gap-2.5 px-2 pt-1">
          <div className="w-7 h-7 rounded-md bg-[#1B2435] border border-[#263247] flex items-center justify-center text-slate-300 shrink-0">
            <User className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-200 truncate">Platform Engineer</div>
            <div className="text-[11px] text-slate-500 truncate">Grafana Track 4</div>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#0B0F19] text-[#E2E8F0]">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer Sidebar */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="relative z-10 flex">{SidebarContent}</div>
          <button
            className="flex-1 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close sidebar overlay"
          />
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Top Navigation Bar */}
        <header className="sticky top-0 z-20 h-14 bg-[#111827] border-b border-[#263247] px-4 lg:px-6 flex items-center justify-between gap-4">
          {/* Left Zone: Mobile toggle + Breadcrumb / Workspace */}
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-1 text-slate-400 hover:text-white rounded-md hover:bg-[#1B2435]"
              aria-label="Open menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-slate-400 truncate max-w-[140px]">
                {settings.workspaceName}
              </span>
              <span className="hidden sm:inline text-slate-600">/</span>
              <h1 className="font-semibold text-white whitespace-nowrap truncate">
                {currentNavLabel}
              </h1>
              {settings.demoMode && (
                <span className="hidden md:inline text-xs font-mono font-medium text-[#F97316] pl-2 border-l border-[#263247] whitespace-nowrap">
                  DEMO MODE
                </span>
              )}
            </div>
          </div>

          {/* Right Zone: Environment, Time Range, Incident Controls, Notifications, Settings */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Environment selector */}
            <select
              aria-label="Filter environment"
              value={environmentFilter}
              onChange={(e) => setEnvironmentFilter(e.target.value as Environment | 'all')}
              className="hidden xl:block h-8 px-2.5 text-xs bg-[#151C2C] text-slate-200 border border-[#263247] rounded-md focus:outline-none focus:border-[#8B5CF6]"
            >
              <option value="all">All Envs</option>
              <option value="production">Production</option>
              <option value="staging">Staging</option>
              <option value="development">Development</option>
            </select>

            {/* Time Range segmented control */}
            <div className="hidden md:flex items-center p-0.5 bg-[#0B0F19] border border-[#263247] rounded-md">
              {TIME_RANGES.map((tr) => (
                <button
                  key={tr.value}
                  onClick={() => setTimeRange(tr.value)}
                  className={`px-2.5 py-1 text-xs font-mono tabular-nums rounded transition-colors whitespace-nowrap ${
                    timeRange === tr.value
                      ? 'bg-[#1B2435] text-white font-medium'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {tr.label}
                </button>
              ))}
            </div>

            {/* Live Telemetry Stream Toggle */}
            <button
              onClick={() => setLiveStreamEnabled(!liveStreamEnabled)}
              title={liveStreamEnabled ? 'Pause real-time telemetry stream' : 'Resume real-time telemetry stream'}
              className={`h-8 px-2.5 inline-flex items-center gap-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                liveStreamEnabled
                  ? 'bg-[#0F241A] border-[#22C55E]/40 text-[#22C55E] hover:bg-[#132E21]'
                  : 'bg-[#151C2C] border-[#263247] text-slate-400 hover:text-white hover:bg-[#1B2435]'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${liveStreamEnabled ? 'animate-pulse' : ''}`} />
              <span className="hidden sm:inline">{liveStreamEnabled ? 'Live' : 'Paused'}</span>
            </button>

            {/* Incident / Resolve CTA */}
            <button
              onClick={handleIncidentToggle}
              disabled={busyAction !== null}
              className={`h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                incidentActive
                  ? 'bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0F19]'
                  : 'bg-[#F97316] hover:bg-[#EA580C] text-[#0B0F19]'
              } disabled:opacity-60`}
            >
              {incidentActive ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Resolve Incident</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>Simulate Incident</span>
                </>
              )}
            </button>

            <button
              onClick={handleReset}
              disabled={busyAction !== null}
              title="Reset Demo Data"
              className="hidden sm:inline-flex h-8 px-2.5 items-center gap-1.5 text-xs font-medium text-slate-300 hover:text-white bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span className="hidden xl:inline">Reset Demo</span>
            </button>

            {/* Notifications popover */}
            <div className="relative">
              <button
                onClick={() => setNotifOpen((v) => !v)}
                className="relative h-8 w-8 inline-flex items-center justify-center text-slate-300 hover:text-white bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors"
                aria-label="In-app alert notifications"
              >
                <Bell className="w-4 h-4" />
                {firingAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-mono font-bold bg-[#EF4444] text-white rounded">
                    {firingAlerts.length}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="absolute right-0 mt-2 w-80 bg-[#151C2C] border border-[#263247] rounded-lg shadow-xl z-40">
                  <div className="px-4 py-3 border-b border-[#263247] flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      In-App Alerts ({firingAlerts.length} firing)
                    </span>
                    <button
                      onClick={() => {
                        setNotifOpen(false);
                        setActiveSection('alerts');
                      }}
                      className="text-xs text-[#8B5CF6] hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-[#263247]">
                    {alertEvents.length === 0 ? (
                      <div className="p-4 text-xs text-slate-400">No alert events recorded.</div>
                    ) : (
                      alertEvents.slice(0, 6).map((ev) => (
                        <div key={ev.id} className="p-3 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-100 truncate">
                              {ev.ruleName}
                            </span>
                            <span
                              className={`font-mono text-[11px] uppercase ${
                                ev.status === 'firing' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                              }`}
                            >
                              {ev.status}
                            </span>
                          </div>
                          <p className="text-slate-400 leading-snug">{ev.message}</p>
                          <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                            {formatDateTime(ev.triggeredAt)}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Settings shortcut */}
            <button
              onClick={() => setActiveSection('settings')}
              className="h-8 w-8 inline-flex items-center justify-center text-slate-300 hover:text-white bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors"
              aria-label="Open Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Content */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1600px] w-full mx-auto">
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          >
            {children}
          </motion.div>
        </main>
      </div>

      {/* Live Toast Feed */}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none">
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto bg-[#1B2435] border border-[#263247] rounded-md p-3.5 shadow-xl flex items-start justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <div
                  className={`text-xs font-semibold ${
                    t.tone === 'error'
                      ? 'text-[#EF4444]'
                      : t.tone === 'success'
                        ? 'text-[#22C55E]'
                        : t.tone === 'warning'
                          ? 'text-[#FACC15]'
                          : 'text-[#38BDF8]'
                  }`}
                >
                  {t.title}
                </div>
                {t.description && (
                  <p className="text-xs text-slate-300 leading-snug">{t.description}</p>
                )}
              </div>
              <button
                onClick={() => dismissToast(t.id)}
                className="text-slate-400 hover:text-white shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
