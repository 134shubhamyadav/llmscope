import React, { useEffect, useRef, useState } from 'react';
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
  ChevronRight,
  ShieldCheck,
  Terminal,
  Search,
  Play,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTelemetry, type NavSection } from '../context/TelemetryContext';
import type { TimeRange } from '../types/telemetry';
import { formatDateTime } from '../utils/format';
import {
  AnimatedHeaderTitle,
  Button,
  FAST_TRANSITION,
  Kbd,
  NAV_SECTION_ORDER,
  RouteTransitionBar,
  SegmentedControl,
  SPRING_INDICATOR,
} from './ui';
import { CommandPalette } from './CommandPalette';

interface NavGroup {
  label: string;
  items: Array<{
    id: NavSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Monitor',
    items: [
      { id: 'overview', label: 'Overview', icon: Activity },
      { id: 'playground', label: 'Playground', icon: Terminal },
      { id: 'compare', label: 'Compare', icon: GitCompare },
    ],
  },
  {
    label: 'Telemetry',
    items: [
      { id: 'requests', label: 'Requests', icon: ListTree },
      { id: 'traces', label: 'Traces', icon: Network },
      { id: 'logs', label: 'Logs', icon: ScrollText },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'reliability', label: 'Reliability & RCA', icon: ShieldCheck },
      { id: 'alerts', label: 'Alerts', icon: Bell },
      { id: 'analytics', label: 'FinOps', icon: IndianRupee },
    ],
  },
  {
    label: 'Platform',
    items: [
      { id: 'models', label: 'Providers & Models', icon: Cpu },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const FLAT_NAV = NAV_GROUPS.flatMap((g) => g.items);

const TIME_RANGE_OPTIONS: Array<{ value: TimeRange; label: string }> = [
  { value: '15m', label: '15m' },
  { value: '1h', label: '1h' },
  { value: '6h', label: '6h' },
  { value: '24h', label: '24h' },
  { value: '7d', label: '7d' },
];

function LLMScopeMark() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="20"
        height="20"
        rx="5.5"
        fill="#171A24"
        stroke="#7C6FF7"
        strokeWidth="1.5"
      />
      <path
        d="M6.5 14.5L9.5 10.5L12.5 13L16 8.5L18 11"
        stroke="#F3F4F8"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="9.5" cy="10.5" r="1.4" fill="#7C6FF7" />
      <circle cx="16" cy="8.5" r="1.4" fill="#38BDF8" />
    </svg>
  );
}

export function Layout({ children }: { children: React.ReactNode }) {
  const {
    activeSection,
    setActiveSection,
    timeRange,
    setTimeRange,
    settings,
    overview,
    alertEvents,
    simulateIncident,
    resetIncident,
    setDocsModalOpen,
    toasts,
    dismissToast,
  } = useTelemetry();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const firingAlerts = alertEvents.filter((a) => a.status === 'firing');
  const incidentActive = overview?.incidentActive || false;
  const dataState = overview?.dataState || (settings.demoMode ? 'demo' : 'unconfigured');

  // Global Cmd+K / Ctrl+K shortcut for Command Palette
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Close notifications popover on outside click or Escape
  useEffect(() => {
    if (!notifOpen) return;
    const onPointer = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      window.removeEventListener('keydown', onKey);
    };
  }, [notifOpen]);

  const handleIncidentToggle = async () => {
    setBusyAction('incident');
    try {
      if (incidentActive) {
        await resetIncident();
      } else {
        await simulateIncident();
      }
    } finally {
      setBusyAction(null);
    }
  };

  const currentNavLabel = FLAT_NAV.find((n) => n.id === activeSection)?.label || 'Overview';
  const prevNavIndexRef = useRef<number>(NAV_SECTION_ORDER.indexOf(activeSection));
  const currentNavIndex = NAV_SECTION_ORDER.indexOf(activeSection);
  const navDirection: 1 | -1 = currentNavIndex >= prevNavIndexRef.current ? 1 : -1;

  useEffect(() => {
    prevNavIndexRef.current = currentNavIndex;
  }, [currentNavIndex]);

  const modeMeta =
    dataState === 'live'
      ? { label: 'Live', color: 'text-[#22C55E]' }
      : dataState === 'demo'
        ? { label: 'Demo', color: 'text-[#F59E0B]' }
        : { label: 'Unconfigured', color: 'text-[#EF4444]' };

  const renderSidebar = (isMobile = false) => (
    <div className="flex flex-col h-full bg-[#0C0E14] border-r border-white/[0.075] w-60 shrink-0">
      {/* Brand header */}
      <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.075] shrink-0">
        <button
          type="button"
          onClick={() => {
            setActiveSection('overview');
            setMobileMenuOpen(false);
          }}
          className="flex items-center gap-2.5 text-left rounded-[6px]"
        >
          <LLMScopeMark />
          <span className="text-[15px] font-bold tracking-[-0.02em] text-[#F3F4F8] whitespace-nowrap">
            LLMScope
          </span>
        </button>
        {isMobile && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            className="p-2 text-[#9BA3B5] hover:text-[#F3F4F8] rounded-[6px]"
            aria-label="Close navigation"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Quick Command Trigger */}
      <div className="px-3 pt-3 pb-1">
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setCommandOpen(true);
          }}
          className="w-full h-8 px-2.5 flex items-center justify-between gap-2 text-xs text-[#9BA3B5] hover:text-[#F3F4F8] bg-[#11131B] hover:bg-[#171A24] border border-white/[0.08] rounded-[7px] transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 text-[#687185] shrink-0" />
            <span className="truncate">Quick jump…</span>
          </span>
          <Kbd>⌘K</Kbd>
        </button>
      </div>

      {/* Grouped Primary Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-3 space-y-4" aria-label="Primary">
        {NAV_GROUPS.map((group) => (
          <div key={group.label} className="space-y-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-medium text-[#687185]">
              {group.label}
            </div>
            {group.items.map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              const alertCount = item.id === 'alerts' ? firingAlerts.length : 0;

              return (
                <button
                  key={item.id}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    setActiveSection(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`relative w-full flex items-center justify-between px-2.5 py-2 text-[13px] font-medium rounded-[7px] transition-colors whitespace-nowrap ${
                    active ? 'text-[#F3F4F8]' : 'text-[#9BA3B5] hover:text-[#E6E9F2] hover:bg-white/[0.03]'
                  }`}
                >
                  {active && !isMobile && (
                    <motion.span
                      layoutId="sidebar-active-item"
                      transition={SPRING_INDICATOR}
                      className="absolute inset-0 bg-[#171A24] border border-white/[0.08] rounded-[7px] -z-0"
                    />
                  )}
                  {active && isMobile && (
                    <span className="absolute inset-0 bg-[#171A24] border border-white/[0.08] rounded-[7px] -z-0" />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 min-w-0">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[#7C6FF7]' : 'text-[#687185]'
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {alertCount > 0 && (
                    <span className="relative z-10 font-mono tabular-nums text-[11px] font-semibold text-[#EF4444]">
                      {alertCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Quiet Workspace Footer */}
      <div className="p-3 border-t border-white/[0.075] space-y-2.5 text-xs shrink-0">
        <div className="px-2 flex items-center justify-between gap-2 text-[11px]">
          <span className="text-[#9BA3B5] truncate">{settings.workspaceName}</span>
          <span className={`font-mono font-medium shrink-0 ${incidentActive ? 'text-[#EF4444]' : modeMeta.color}`}>
            {incidentActive ? 'Incident' : modeMeta.label}
          </span>
        </div>

        <button
          type="button"
          onClick={() => {
            setDocsModalOpen(true);
            setMobileMenuOpen(false);
          }}
          className="w-full h-8 px-2.5 flex items-center justify-between text-[#C4CBD9] hover:text-[#F3F4F8] bg-[#11131B] hover:bg-[#171A24] border border-white/[0.08] rounded-[7px] transition-colors"
        >
          <span className="flex items-center gap-2">
            <BookOpen className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Architecture &amp; Docs</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-[#687185]" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen flex bg-[#090A0F] text-[#F3F4F8]">
      {/* Subtle static ambient radial vignette (disabled automatically in lite GPU tier) */}
      <div
        aria-hidden="true"
        className="ambient-canvas-layer pointer-events-none fixed inset-0 z-0 bg-[radial-gradient(ellipse_75%_50%_at_55%_0%,rgba(124,111,247,0.045),transparent_70%)]"
      />

      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:flex lg:fixed lg:inset-y-0 lg:left-0 lg:z-30">
        {renderSidebar(false)}
      </aside>

      {/* Mobile Animated Navigation Drawer */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex" role="dialog" aria-modal="true">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={() => setMobileMenuOpen(false)}
              className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            />
            <motion.div
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-10 flex h-full"
            >
              {renderSidebar(true)}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Main Column */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 lg:pl-60">
        {/* Clean, Restrained Top Header */}
        <header className="adaptive-glass sticky top-0 z-20 h-14 bg-[#0C0E14]/90 backdrop-blur-md border-b border-white/[0.075] px-4 lg:px-6 flex items-center justify-between gap-4">
          <RouteTransitionBar routeKey={activeSection} />
          {/* Left: Breadcrumb + Mode Metadata */}
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-9 w-9 -ml-1 inline-flex items-center justify-center text-[#9BA3B5] hover:text-[#F3F4F8] rounded-[7px] hover:bg-white/[0.05] transition-colors"
              aria-label="Open navigation menu"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden sm:inline text-[#687185] truncate max-w-[140px]">
                {settings.workspaceName}
              </span>
              <span className="hidden sm:inline text-[#687185]/60" aria-hidden="true">
                /
              </span>
              <AnimatedHeaderTitle title={currentNavLabel} direction={navDirection} />
              <span className="hidden md:inline text-[#687185]/60" aria-hidden="true">
                ·
              </span>
              <span className={`hidden md:inline text-xs font-mono whitespace-nowrap ${modeMeta.color}`}>
                {modeMeta.label}
              </span>
            </div>
          </div>

          {/* Right: Time Window + Alerts + 1 Contextual Primary Action */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="hidden md:block">
              <SegmentedControl
                layoutId="header-time-range"
                size="xs"
                value={timeRange}
                onChange={setTimeRange}
                options={TIME_RANGE_OPTIONS}
              />
            </div>

            {/* Mobile Command Palette Trigger */}
            <Button
              variant="secondary"
              size="sm"
              iconOnly
              onClick={() => setCommandOpen(true)}
              aria-label="Open command palette"
              className="lg:hidden"
            >
              <Search className="w-3.5 h-3.5" />
            </Button>

            {/* Alerts Popover */}
            <div className="relative" ref={notifRef}>
              <Button
                variant="secondary"
                size="sm"
                iconOnly
                onClick={() => setNotifOpen((v) => !v)}
                aria-label="Alert notifications"
                aria-expanded={notifOpen}
                className="relative"
              >
                <Bell className="w-3.5 h-3.5" />
                {firingAlerts.length > 0 && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 flex items-center justify-center text-[10px] font-mono font-bold bg-[#EF4444] text-white rounded-[4px]">
                    {firingAlerts.length}
                  </span>
                )}
              </Button>

              <AnimatePresence>
                {notifOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 4, scale: 0.98 }}
                    transition={FAST_TRANSITION}
                    className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] bg-[#11131B] border border-white/[0.11] rounded-[10px] shadow-[0_16px_36px_-8px_rgba(0,0,0,0.8)] z-40 overflow-hidden"
                  >
                    <div className="px-4 py-3 bg-[#0D0F16] border-b border-white/[0.08] flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#F3F4F8]">
                        Alerts ({firingAlerts.length} firing)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setNotifOpen(false);
                          setActiveSection('alerts');
                        }}
                        className="text-xs text-[#7C6FF7] hover:underline font-medium"
                      >
                        Manage
                      </button>
                    </div>
                    <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.06]">
                      {alertEvents.length === 0 ? (
                        <div className="p-5 text-center text-xs text-[#9BA3B5]">
                          No alert events recorded.
                        </div>
                      ) : (
                        alertEvents.slice(0, 6).map((ev) => (
                          <div key={ev.id} className="p-3.5 text-xs space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-medium text-[#F3F4F8] truncate">
                                {ev.ruleName}
                              </span>
                              <span
                                className={`font-mono text-[11px] uppercase shrink-0 ${
                                  ev.status === 'firing' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                                }`}
                              >
                                {ev.status}
                              </span>
                            </div>
                            <p className="text-[#9BA3B5] leading-snug">{ev.message}</p>
                            <div className="text-[11px] text-[#687185] font-mono tabular-nums">
                              {formatDateTime(ev.triggeredAt)}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Single Contextual Primary CTA */}
            {incidentActive ? (
              <Button
                variant="success"
                size="sm"
                loading={busyAction === 'incident'}
                onClick={handleIncidentToggle}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Resolve Incident</span>
              </Button>
            ) : settings.demoMode ? (
              <Button
                variant="warning"
                size="sm"
                loading={busyAction === 'incident'}
                onClick={handleIncidentToggle}
              >
                <AlertTriangle className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Simulate Incident</span>
                <span className="sm:hidden">Simulate</span>
              </Button>
            ) : (
              <Button
                variant="primary"
                size="sm"
                onClick={() => setActiveSection('playground')}
              >
                <Play className="w-3.5 h-3.5" />
                <span>Playground</span>
              </Button>
            )}
          </div>
        </header>

        {/* Main Content Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-7 max-w-[1520px] w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Command Palette */}
      <CommandPalette open={commandOpen} onClose={() => setCommandOpen(false)} />

      {/* Crisp Toast Notifications */}
      <div
        aria-live="polite"
        className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 w-80 max-w-[calc(100vw-2rem)] pointer-events-none"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.id}
              initial={{ opacity: 0, y: 10, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.98 }}
              transition={FAST_TRANSITION}
              className="pointer-events-auto bg-[#171A24] border border-white/[0.11] rounded-[9px] p-3.5 shadow-[0_16px_36px_-8px_rgba(0,0,0,0.8)] flex items-start justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <div
                  className={`text-xs font-semibold ${
                    t.tone === 'error'
                      ? 'text-[#EF4444]'
                      : t.tone === 'success'
                        ? 'text-[#22C55E]'
                        : t.tone === 'warning'
                          ? 'text-[#F59E0B]'
                          : 'text-[#38BDF8]'
                  }`}
                >
                  {t.title}
                </div>
                {t.description && (
                  <p className="text-xs text-[#C4CBD9] leading-snug">{t.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => dismissToast(t.id)}
                className="text-[#687185] hover:text-[#F3F4F8] shrink-0 p-0.5 rounded"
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
