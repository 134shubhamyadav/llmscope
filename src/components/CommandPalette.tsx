import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  AlertTriangle,
  Bell,
  BookOpen,
  Coins,
  Cpu,
  GitBranch,
  GitCompare,
  IndianRupee,
  ListTree,
  Network,
  Radio,
  RotateCcw,
  ScrollText,
  Search,
  Settings,
  ShieldCheck,
  Terminal,
  ToggleLeft,
  CornerDownLeft,
} from 'lucide-react';
import { useTelemetry, type NavSection } from '../context/TelemetryContext';
import { FAST_TRANSITION, Kbd } from './ui';

interface CommandItem {
  id: string;
  group: 'Navigate' | 'Actions';
  label: string;
  hint?: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  onSelect: () => void;
}

export function CommandPalette({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const {
    setActiveSection,
    settings,
    overview,
    updateSettings,
    setCurrency,
    liveStreamEnabled,
    setLiveStreamEnabled,
    simulateIncident,
    activateFailover,
    resetIncident,
    setMetricsModalOpen,
    setDocsModalOpen,
  } = useTelemetry();

  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const items = useMemo<CommandItem[]>(() => {
    const navItems: Array<{
      id: NavSection;
      label: string;
      hint: string;
      icon: React.ComponentType<{ className?: string }>;
      keywords: string;
    }> = [
      { id: 'overview', label: 'Overview Dashboard', hint: 'Metrics & topology', icon: Activity, keywords: 'home dashboard kpi charts' },
      { id: 'playground', label: 'Inference Playground', hint: 'Stream prompts & TTFT', icon: Terminal, keywords: 'prompt run stream sse test' },
      { id: 'compare', label: 'Multi-Model Compare', hint: 'Side-by-side benchmark', icon: GitCompare, keywords: 'benchmark side by side models' },
      { id: 'requests', label: 'Request Explorer', hint: 'Inspect individual calls', icon: ListTree, keywords: 'http calls latency tokens' },
      { id: 'traces', label: 'Distributed Traces', hint: '8-span OTel waterfalls', icon: Network, keywords: 'tempo otlp spans waterfall' },
      { id: 'logs', label: 'Structured Logs', hint: 'Redacted JSON logs', icon: ScrollText, keywords: 'loki redaction errors' },
      { id: 'reliability', label: 'Reliability & AI RCA', hint: 'AI Investigator, Canary, FinOps', icon: ShieldCheck, keywords: 'rca incident canary killswitch' },
      { id: 'alerts', label: 'Alert Rules & PromQL', hint: 'Threshold policies', icon: Bell, keywords: 'alerting prometheus yaml rules' },
      { id: 'analytics', label: 'FinOps & Cost Analytics', hint: 'Token spend & pricing', icon: IndianRupee, keywords: 'cost budget spend pricing inr usd' },
      { id: 'models', label: 'Providers & Models', hint: 'OpenAI, Groq, OpenRouter, Ollama', icon: Cpu, keywords: 'openai groq openrouter ollama discover' },
      { id: 'settings', label: 'Workspace Settings', hint: 'Mode, export health, privacy', icon: Settings, keywords: 'config preferences otlp loki' },
    ];

    const list: CommandItem[] = navItems.map((n) => ({
      id: `nav-${n.id}`,
      group: 'Navigate',
      label: n.label,
      hint: n.hint,
      icon: n.icon,
      keywords: `${n.label} ${n.hint} ${n.keywords}`.toLowerCase(),
      onSelect: () => {
        setActiveSection(n.id);
        onClose();
      },
    }));

    list.push(
      {
        id: 'act-metrics',
        group: 'Actions',
        label: 'Inspect Live Prometheus /metrics',
        hint: 'Exposition payload',
        icon: Terminal,
        keywords: 'prometheus metrics scrape promql',
        onSelect: () => {
          onClose();
          setMetricsModalOpen(true);
        },
      },
      {
        id: 'act-docs',
        group: 'Actions',
        label: 'Open Architecture & Docker Docs',
        hint: 'Setup guide',
        icon: BookOpen,
        keywords: 'documentation docker compose grafana',
        onSelect: () => {
          onClose();
          setDocsModalOpen(true);
        },
      },
      {
        id: 'act-mode',
        group: 'Actions',
        label: settings.demoMode ? 'Switch to Strict LIVE Mode' : 'Switch to DEMO Mode',
        hint: settings.demoMode ? 'Live server providers only' : 'Simulated dataset',
        icon: ToggleLeft,
        keywords: 'live demo mode switch toggle',
        onSelect: () => {
          onClose();
          updateSettings({ demoMode: !settings.demoMode });
        },
      },
      {
        id: 'act-currency',
        group: 'Actions',
        label: `Switch Currency to ${settings.currency === 'INR' ? 'USD ($)' : 'INR (₹)'}`,
        hint: 'Display currency',
        icon: Coins,
        keywords: 'currency inr usd rupees dollars',
        onSelect: () => {
          onClose();
          setCurrency(settings.currency === 'INR' ? 'USD' : 'INR');
        },
      }
    );

    if (settings.demoMode) {
      list.push(
        {
          id: 'act-stream',
          group: 'Actions',
          label: liveStreamEnabled ? 'Pause Demo Telemetry Stream' : 'Resume Demo Telemetry Stream',
          hint: 'Background ticks',
          icon: Radio,
          keywords: 'pause resume stream demo',
          onSelect: () => {
            onClose();
            setLiveStreamEnabled(!liveStreamEnabled);
          },
        },
        overview?.incidentActive
          ? {
              id: 'act-reset-inc',
              group: 'Actions',
              label: 'Resolve Active Incident',
              hint: 'Clear simulated outage',
              icon: RotateCcw,
              keywords: 'resolve reset clear incident',
              onSelect: () => {
                onClose();
                resetIncident();
              },
            }
          : {
              id: 'act-sim-inc',
              group: 'Actions',
              label: 'Simulate Provider Timeout Incident',
              hint: 'OpenRouter 504 burst',
              icon: AlertTriangle,
              keywords: 'simulate incident outage 504 timeout',
              onSelect: () => {
                onClose();
                simulateIncident();
              },
            },
        {
          id: 'act-failover',
          group: 'Actions',
          label: 'Activate Circuit Breaker Failover → Ollama',
          hint: 'Zero-cost local fallback',
          icon: GitBranch,
          keywords: 'failover circuit breaker ollama reroute',
          onSelect: () => {
            onClose();
            activateFailover('ollama');
          },
        }
      );
    }

    return list;
  }, [
    settings.demoMode,
    settings.currency,
    liveStreamEnabled,
    overview?.incidentActive,
    setActiveSection,
    onClose,
    setMetricsModalOpen,
    setDocsModalOpen,
    updateSettings,
    setCurrency,
    setLiveStreamEnabled,
    simulateIncident,
    activateFailover,
    resetIncident,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => item.keywords.includes(q));
  }, [items, query]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) {
      setQuery('');
      return;
    }
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === 'Enter' && filtered[selectedIndex]) {
        e.preventDefault();
        filtered[selectedIndex].onSelect();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, filtered, selectedIndex, onClose]);

  const navResults = filtered.filter((i) => i.group === 'Navigate');
  const actionResults = filtered.filter((i) => i.group === 'Actions');

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.12 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -4 }}
            transition={FAST_TRANSITION}
            className="relative z-10 w-full max-w-lg bg-[#11131B] border border-white/[0.12] rounded-[12px] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.85)] overflow-hidden"
          >
            <div className="flex items-center gap-2.5 px-4 h-12 border-b border-white/[0.08]">
              <Search className="w-4 h-4 text-[#687185] shrink-0" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Jump to view or run action…"
                className="flex-1 bg-transparent text-sm text-[#F3F4F8] placeholder:text-[#687185] focus:outline-none"
              />
              <Kbd>Esc</Kbd>
            </div>

            <div className="max-h-[340px] overflow-y-auto py-2">
              {filtered.length === 0 ? (
                <div className="py-10 text-center text-xs text-[#9BA3B5]">
                  No matching views or actions.
                </div>
              ) : (
                <>
                  {navResults.length > 0 && (
                    <div className="px-2 pb-1">
                      <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#687185]">
                        Navigate
                      </div>
                      {navResults.map((item) => {
                        const globalIdx = filtered.indexOf(item);
                        const active = globalIdx === selectedIndex;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setSelectedIndex(globalIdx)}
                            onClick={item.onSelect}
                            className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[7px] text-left text-xs transition-colors ${
                              active
                                ? 'bg-[#1B1F2E] text-[#F3F4F8]'
                                : 'text-[#C4CBD9] hover:bg-white/[0.04]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  active ? 'text-[#7C6FF7]' : 'text-[#687185]'
                                }`}
                              />
                              <span className="font-medium truncate">{item.label}</span>
                            </span>
                            {item.hint && (
                              <span className="text-[11px] text-[#687185] shrink-0">
                                {item.hint}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {actionResults.length > 0 && (
                    <div className="px-2 pt-1 border-t border-white/[0.06]">
                      <div className="px-2.5 py-1.5 text-[11px] font-medium text-[#687185]">
                        Quick Actions
                      </div>
                      {actionResults.map((item) => {
                        const globalIdx = filtered.indexOf(item);
                        const active = globalIdx === selectedIndex;
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onMouseEnter={() => setSelectedIndex(globalIdx)}
                            onClick={item.onSelect}
                            className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-[7px] text-left text-xs transition-colors ${
                              active
                                ? 'bg-[#1B1F2E] text-[#F3F4F8]'
                                : 'text-[#C4CBD9] hover:bg-white/[0.04]'
                            }`}
                          >
                            <span className="flex items-center gap-2.5 min-w-0">
                              <Icon
                                className={`w-3.5 h-3.5 shrink-0 ${
                                  active ? 'text-[#7C6FF7]' : 'text-[#687185]'
                                }`}
                              />
                              <span className="font-medium truncate">{item.label}</span>
                            </span>
                            {item.hint && (
                              <span className="text-[11px] text-[#687185] shrink-0">
                                {item.hint}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="px-4 py-2 bg-[#0D0F16] border-t border-white/[0.075] flex items-center justify-between text-[11px] text-[#687185]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <Kbd>↑</Kbd>
                  <Kbd>↓</Kbd> Navigate
                </span>
                <span className="inline-flex items-center gap-1">
                  <Kbd>
                    <CornerDownLeft className="w-2.5 h-2.5" />
                  </Kbd>
                  Select
                </span>
              </div>
              <span className="font-mono">LLMScope Command</span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
