import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AlertEvent,
  AlertRule,
  AutomatedRcaReport,
  ComparisonRun,
  Currency,
  Environment,
  FinOpsPolicyTier,
  LLMRequestRecord,
  LogEntry,
  ModelAggregateStat,
  ModelPricing,
  ObservabilityHealthResponse,
  OverviewResponse,
  ProviderConfig,
  ProviderId,
  ReliabilityDashboardResponse,
  TimeRange,
  TraceRecord,
  WorkspaceSettings,
} from '../types/telemetry';

export type NavSection =
  | 'overview'
  | 'reliability'
  | 'models'
  | 'compare'
  | 'requests'
  | 'traces'
  | 'logs'
  | 'alerts'
  | 'analytics'
  | 'settings';

export interface ToastNotice {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface TelemetryContextValue {
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  selectedTraceId: string | null;
  setSelectedTraceId: (traceId: string | null) => void;
  selectedRequestId: string | null;
  setSelectedRequestId: (requestId: string | null) => void;
  navigateToTrace: (traceId: string) => void;
  navigateToRequest: (requestId: string) => void;

  // Global filters
  timeRange: TimeRange;
  setTimeRange: (r: TimeRange) => void;
  environmentFilter: Environment | 'all';
  setEnvironmentFilter: (e: Environment | 'all') => void;
  providerFilter: ProviderId | 'all';
  setProviderFilter: (p: ProviderId | 'all') => void;
  modelFilter: string | 'all';
  setModelFilter: (m: string | 'all') => void;

  // Server state
  loading: boolean;
  error: string | null;
  overview: OverviewResponse | null;
  health: ObservabilityHealthResponse | null;
  settings: WorkspaceSettings;
  pricing: ModelPricing[];
  providers: ProviderConfig[];
  modelStats: ModelAggregateStat[];
  requests: LLMRequestRecord[];
  traces: TraceRecord[];
  logs: LogEntry[];
  alertRules: AlertRule[];
  alertEvents: AlertEvent[];
  comparisonHistory: ComparisonRun[];
  reliability: ReliabilityDashboardResponse | null;

  // Actions
  refreshAll: () => Promise<void>;
  deployPromptCanary: (splitPct?: 50 | 100) => Promise<void>;
  rollbackPromptCanary: () => Promise<void>;
  updateFinOpsPolicy: (params: { hourlyBudgetCapInr?: number; autoDowngradeEnabled?: boolean }) => Promise<void>;
  simulateRunawayAgentLoop: () => Promise<void>;
  applyFinOpsDowngrade: (tier: FinOpsPolicyTier) => Promise<void>;
  generateRcaReport: () => Promise<AutomatedRcaReport | null>;
  liveStreamEnabled: boolean;
  setLiveStreamEnabled: (enabled: boolean) => void;
  lastLiveEvent: LLMRequestRecord | null;
  livePulseCount: number;
  runLiveProbe: (params: {
    prompt?: string;
    provider?: ProviderId;
    model?: string;
    scenario?: 'normal' | 'pii_leak' | 'prompt_injection' | 'timeout_spike' | 'traffic_burst';
  }) => Promise<{ requests: LLMRequestRecord[]; responsePreview: string; scenario: string } | null>;
  simulateIncident: () => Promise<void>;
  activateAutoFailover: (targetModel?: 'llama-3.1' | 'gpt-4o-mini') => Promise<void>;
  resolveIncident: () => Promise<void>;
  resetDemoData: () => Promise<void>;
  updateSettings: (partial: Partial<WorkspaceSettings>) => Promise<void>;
  updatePricing: (payload: {
    modelId: string;
    inputPer1MUsd: number;
    outputPer1MUsd: number;
    verified?: boolean;
    notes?: string;
  }) => Promise<void>;
  setCurrency: (currency: Currency) => void;

  // Notifications & Modals
  toasts: ToastNotice[];
  pushToast: (toast: Omit<ToastNotice, 'id'>) => void;
  dismissToast: (id: string) => void;
  docsOpen: boolean;
  setDocsOpen: (open: boolean) => void;
  metricsModalOpen: boolean;
  setMetricsModalOpen: (open: boolean) => void;
}

const PREFS_STORAGE_KEY = 'llmscope_ui_preferences_v1';

const DEFAULT_SETTINGS: WorkspaceSettings = {
  workspaceName: 'LLMScope Core',
  environment: 'production',
  currency: 'INR',
  usdToInrRate: 84,
  timezone: 'Asia/Kolkata',
  demoMode: true,
  metricsIntervalSec: 15,
  traceSamplingRate: 1.0,
  logRetentionDays: 14,
  redactSensitiveLogs: true,
  logPromptsEnabled: false,
};

function readStoredPrefs(): { timeRange?: TimeRange; currency?: Currency; environmentFilter?: Environment | 'all' } {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

const TelemetryContext = createContext<TelemetryContextValue | null>(null);

export function TelemetryProvider({ children }: { children: React.ReactNode }) {
  const stored = readStoredPrefs();

  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);

  const [timeRange, setTimeRangeState] = useState<TimeRange>(stored.timeRange || '24h');
  const [environmentFilter, setEnvironmentFilterState] = useState<Environment | 'all'>(
    stored.environmentFilter || 'all'
  );
  const [providerFilter, setProviderFilter] = useState<ProviderId | 'all'>('all');
  const [modelFilter, setModelFilter] = useState<string | 'all'>('all');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [health, setHealth] = useState<ObservabilityHealthResponse | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettings>({
    ...DEFAULT_SETTINGS,
    currency: stored.currency || 'INR',
  });
  const [pricing, setPricing] = useState<ModelPricing[]>([]);
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [modelStats, setModelStats] = useState<ModelAggregateStat[]>([]);
  const [requests, setRequests] = useState<LLMRequestRecord[]>([]);
  const [traces, setTraces] = useState<TraceRecord[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>([]);
  const [comparisonHistory, setComparisonHistory] = useState<ComparisonRun[]>([]);
  const [reliability, setReliability] = useState<ReliabilityDashboardResponse | null>(null);

  const [toasts, setToasts] = useState<ToastNotice[]>([]);
  const [docsOpen, setDocsOpen] = useState(false);
  const [metricsModalOpen, setMetricsModalOpen] = useState(false);
  const [liveStreamEnabled, setLiveStreamEnabled] = useState(true);
  const [lastLiveEvent, setLastLiveEvent] = useState<LLMRequestRecord | null>(null);
  const [livePulseCount, setLivePulseCount] = useState(0);

  const pushToast = useCallback((toast: Omit<ToastNotice, 'id'>) => {
    const id = `t_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const persistPrefs = useCallback(
    (next: { timeRange?: TimeRange; currency?: Currency; environmentFilter?: Environment | 'all' }) => {
      try {
        const current = readStoredPrefs();
        localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify({ ...current, ...next }));
      } catch {
        // ignore storage quota failures
      }
    },
    []
  );

  const setTimeRange = useCallback(
    (r: TimeRange) => {
      setTimeRangeState(r);
      persistPrefs({ timeRange: r });
    },
    [persistPrefs]
  );

  const setEnvironmentFilter = useCallback(
    (e: Environment | 'all') => {
      setEnvironmentFilterState(e);
      persistPrefs({ environmentFilter: e });
    },
    [persistPrefs]
  );

  const refreshAll = useCallback(async () => {
    try {
      setError(null);
      const overviewParams = new URLSearchParams({
        timeRange,
        environment: environmentFilter,
        provider: providerFilter,
        model: modelFilter,
      });

      const [
        ovRes,
        healthRes,
        settingsRes,
        provRes,
        reqRes,
        traceRes,
        logRes,
        alertRes,
        cmpRes,
        relRes,
      ] = await Promise.all([
        fetch(`/api/telemetry/overview?${overviewParams.toString()}`),
        fetch('/api/health'),
        fetch('/api/settings'),
        fetch('/api/providers'),
        fetch('/api/requests'),
        fetch('/api/traces'),
        fetch('/api/logs'),
        fetch('/api/alerts'),
        fetch('/api/compare/history'),
        fetch('/api/reliability/state'),
      ]);

      if (!ovRes.ok) throw new Error('Unable to load telemetry overview from backend.');

      const [ov, hl, st, pr, rq, tr, lg, al, cm, rl] = await Promise.all([
        ovRes.json(),
        healthRes.json(),
        settingsRes.json(),
        provRes.json(),
        reqRes.json(),
        traceRes.json(),
        logRes.json(),
        alertRes.json(),
        cmpRes.json(),
        relRes.json(),
      ]);

      setOverview(ov);
      setHealth(hl);
      setSettings((prev) => ({
        ...st.settings,
        currency: readStoredPrefs().currency || st.settings.currency || prev.currency,
      }));
      setPricing(st.pricing || []);
      setProviders(pr.providers || []);
      setModelStats(pr.modelStats || []);
      setRequests(rq.requests || []);
      setTraces(tr.traces || []);
      setLogs(lg.logs || []);
      setAlertRules(al.rules || []);
      setAlertEvents(al.events || []);
      setComparisonHistory(cm.history || []);
      setReliability(rl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Telemetry fetch error.');
    } finally {
      setLoading(false);
    }
  }, [timeRange, environmentFilter, providerFilter, modelFilter]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Real-time live telemetry stream loop (pauses cleanly when tab hidden or toggled off)
  useEffect(() => {
    if (!liveStreamEnabled) return;
    let cancelled = false;

    const timer = setInterval(async () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      try {
        const res = await fetch('/api/telemetry/live-tick', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            timeRange,
            environment: environmentFilter,
            provider: providerFilter,
            model: modelFilter,
          }),
        });
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (data.overview) setOverview(data.overview);
        if (data.recentRequests) setRequests(data.recentRequests);
        if (data.recentTraces) setTraces(data.recentTraces);
        if (data.recentLogs) setLogs(data.recentLogs);
        if (data.event) {
          setLastLiveEvent(data.event);
          setLivePulseCount((c) => c + 1);
        }
      } catch {
        // Ignore transient network hiccups during background stream
      }
    }, 2800);

    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [liveStreamEnabled, timeRange, environmentFilter, providerFilter, modelFilter]);

  const runLiveProbe = useCallback(
    async (params: {
      prompt?: string;
      provider?: ProviderId;
      model?: string;
      scenario?: 'normal' | 'pii_leak' | 'prompt_injection' | 'timeout_spike' | 'traffic_burst';
    }) => {
      try {
        const res = await fetch('/api/telemetry/probe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        });
        if (!res.ok) {
          pushToast({ title: 'Live probe failed', tone: 'error' });
          return null;
        }
        const data = await res.json();
        if (data.requests && data.requests.length > 0) {
          setLastLiveEvent(data.requests[0]);
          setLivePulseCount((c) => c + 1);
        }
        await refreshAll();

        if (params.scenario === 'pii_leak') {
          pushToast({
            title: 'Guardrail Caught PII / Secret Pattern',
            description: 'Secret token redacted before Loki log storage and flagged in OTel trace span.',
            tone: 'warning',
          });
        } else if (params.scenario === 'prompt_injection') {
          pushToast({
            title: 'Prompt Injection Flagged',
            description: 'Guardrail span detected override pattern and emitted Prometheus counter increment.',
            tone: 'warning',
          });
        } else if (params.scenario === 'timeout_spike') {
          pushToast({
            title: '504 Upstream Timeout Recorded',
            description: 'Inspect the red failed span in Distributed Traces to diagnose the bottleneck.',
            tone: 'error',
          });
        } else if (params.scenario === 'traffic_burst') {
          pushToast({
            title: 'Traffic Burst Dispatched (8 Requests)',
            description: 'Multi-model requests recorded across Prometheus, OTel spans, and Loki logs.',
            tone: 'info',
          });
        }
        return data;
      } catch {
        pushToast({ title: 'Unable to execute live probe', tone: 'error' });
        return null;
      }
    },
    [refreshAll, pushToast]
  );

  const deployPromptCanary = useCallback(
    async (splitPct: 50 | 100 = 50) => {
      const res = await fetch('/api/reliability/canary/deploy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ splitPct }),
      });
      if (!res.ok) return;
      await refreshAll();
      pushToast({
        title: `Silent Drift Caught on v1.3-canary (${splitPct}%)`,
        description: 'HTTP 200 stayed green (99.4%) while JSON validity dropped and CPVR spiked 3.4×.',
        tone: 'warning',
      });
    },
    [refreshAll, pushToast]
  );

  const rollbackPromptCanary = useCallback(async () => {
    const res = await fetch('/api/reliability/canary/rollback', { method: 'POST' });
    if (!res.ok) return;
    await refreshAll();
    pushToast({
      title: 'Rolled Back to v1.2-stable',
      description: 'JSON schema validity restored to 98.4% and silent drift alert resolved.',
      tone: 'success',
    });
  }, [refreshAll, pushToast]);

  const updateFinOpsPolicy = useCallback(
    async (params: { hourlyBudgetCapInr?: number; autoDowngradeEnabled?: boolean }) => {
      const res = await fetch('/api/reliability/finops/policy', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (!res.ok) return;
      await refreshAll();
      pushToast({ title: 'FinOps budget policy updated', tone: 'info' });
    },
    [refreshAll, pushToast]
  );

  const simulateRunawayAgentLoop = useCallback(async () => {
    const res = await fetch('/api/reliability/finops/runaway', { method: 'POST' });
    if (!res.ok) return;
    const data = await res.json();
    await refreshAll();
    const auto = data.finops?.activeTier === 'tier2_local_zero_killswitch';
    pushToast({
      title: auto
        ? 'Runaway Agent Caught → ₹0 Kill-Switch Engaged'
        : 'Runaway Agent Loop Breached INR Cap',
      description: auto
        ? `Rerouted runaway loop to Local Llama 3.1 (₹0); prevented ₹${data.finops?.preventedSpendInr?.toFixed(2) || '0'} spend.`
        : 'Auto-downgrade is disabled — engage Tier-2 Kill-Switch to stop token burn.',
      tone: auto ? 'success' : 'error',
    });
  }, [refreshAll, pushToast]);

  const applyFinOpsDowngrade = useCallback(
    async (tier: FinOpsPolicyTier) => {
      const res = await fetch('/api/reliability/finops/downgrade', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tier }),
      });
      if (!res.ok) return;
      await refreshAll();
      pushToast({
        title:
          tier === 'nominal'
            ? 'FinOps Policy Restored to Nominal'
            : tier === 'tier1_downgraded_mini'
              ? 'Stepped Down to Tier-1 (gpt-4o-mini)'
              : 'Tier-2 Kill-Switch Engaged (Local ₹0)',
        tone: 'success',
      });
    },
    [refreshAll, pushToast]
  );

  const generateRcaReport = useCallback(async () => {
    const res = await fetch('/api/reliability/rca/generate', { method: 'POST' });
    if (!res.ok) {
      pushToast({ title: 'Failed to generate RCA report', tone: 'error' });
      return null;
    }
    const data = await res.json();
    await refreshAll();
    pushToast({
      title: 'Deterministic RCA Postmortem Ready',
      description: 'Correlated live OTel spans, Loki logs, and Grafana PromQL queries (₹0).',
      tone: 'info',
    });
    return data.report as AutomatedRcaReport;
  }, [refreshAll, pushToast]);

  const simulateIncident = useCallback(async () => {
    const res = await fetch('/api/demo/incident', { method: 'POST' });
    if (!res.ok) {
      pushToast({ title: 'Incident simulation failed', tone: 'error' });
      return;
    }
    const data = await res.json();
    await refreshAll();
    pushToast({
      title: 'Simulated Incident Active',
      description: `${data.firedAlerts?.length || 1} alert rules firing — inspect failed spans in Traces or error entries in Logs.`,
      tone: 'error',
    });
  }, [refreshAll, pushToast]);

  const resolveIncident = useCallback(async () => {
    const res = await fetch('/api/demo/resolve', { method: 'POST' });
    if (!res.ok) return;
    await refreshAll();
    pushToast({
      title: 'Incident Resolved',
      description: 'Simulated telemetry returned to nominal baseline and firing alerts marked resolved.',
      tone: 'success',
    });
  }, [refreshAll, pushToast]);

  const activateAutoFailover = useCallback(
    async (targetModel: 'llama-3.1' | 'gpt-4o-mini' = 'llama-3.1') => {
      const res = await fetch('/api/demo/failover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetModel }),
      });
      if (!res.ok) {
        pushToast({ title: 'Failover activation failed', tone: 'error' });
        return;
      }
      const data = await res.json();
      await refreshAll();
      pushToast({
        title: `Circuit Breaker OPEN → ${targetModel}`,
        description: `Rerouted traffic away from Anthropic; est. ₹${data.failoverState?.estimatedSavingsInr?.toFixed(2) || '0.00'} saved and error rate recovered.`,
        tone: 'success',
      });
    },
    [refreshAll, pushToast]
  );

  const resetDemoData = useCallback(async () => {
    const res = await fetch('/api/demo/reset', { method: 'POST' });
    if (!res.ok) return;
    setProviderFilter('all');
    setModelFilter('all');
    setEnvironmentFilter('all');
    setTimeRange('24h');
    await refreshAll();
    pushToast({
      title: 'Demo Dataset Restored',
      description: 'Deterministic baseline metrics, traces, logs, and alerts have been reset.',
      tone: 'info',
    });
  }, [refreshAll, pushToast, setEnvironmentFilter, setTimeRange]);

  const updateSettings = useCallback(
    async (partial: Partial<WorkspaceSettings>) => {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(partial),
      });
      if (!res.ok) {
        pushToast({ title: 'Failed to save settings', tone: 'error' });
        return;
      }
      const data = await res.json();
      setSettings(data.settings);
      if (partial.currency) {
        persistPrefs({ currency: partial.currency });
      }
      await refreshAll();
      pushToast({ title: 'Workspace settings saved', tone: 'success' });
    },
    [persistPrefs, refreshAll, pushToast]
  );

  const setCurrency = useCallback(
    (currency: Currency) => {
      setSettings((prev) => ({ ...prev, currency }));
      persistPrefs({ currency });
      fetch('/api/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currency }),
      }).catch(() => {});
    },
    [persistPrefs]
  );

  const updatePricing = useCallback(
    async (payload: {
      modelId: string;
      inputPer1MUsd: number;
      outputPer1MUsd: number;
      verified?: boolean;
      notes?: string;
    }) => {
      const res = await fetch('/api/pricing', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        pushToast({ title: 'Failed to update pricing', tone: 'error' });
        return;
      }
      await refreshAll();
      pushToast({
        title: 'Pricing Registry Updated',
        description: `Recalculated estimated costs for ${payload.modelId}.`,
        tone: 'success',
      });
    },
    [refreshAll, pushToast]
  );

  const navigateToTrace = useCallback((traceId: string) => {
    setSelectedTraceId(traceId);
    setActiveSection('traces');
  }, []);

  const navigateToRequest = useCallback((requestId: string) => {
    setSelectedRequestId(requestId);
    setActiveSection('requests');
  }, []);

  return (
    <TelemetryContext.Provider
      value={{
        activeSection,
        setActiveSection,
        selectedTraceId,
        setSelectedTraceId,
        selectedRequestId,
        setSelectedRequestId,
        navigateToTrace,
        navigateToRequest,
        timeRange,
        setTimeRange,
        environmentFilter,
        setEnvironmentFilter,
        providerFilter,
        setProviderFilter,
        modelFilter,
        setModelFilter,
        loading,
        error,
        overview,
        health,
        settings,
        pricing,
        providers,
        modelStats,
        requests,
        traces,
        logs,
        alertRules,
        alertEvents,
        comparisonHistory,
        reliability,
        refreshAll,
        deployPromptCanary,
        rollbackPromptCanary,
        updateFinOpsPolicy,
        simulateRunawayAgentLoop,
        applyFinOpsDowngrade,
        generateRcaReport,
        liveStreamEnabled,
        setLiveStreamEnabled,
        lastLiveEvent,
        livePulseCount,
        runLiveProbe,
        simulateIncident,
        activateAutoFailover,
        resolveIncident,
        resetDemoData,
        updateSettings,
        updatePricing,
        setCurrency,
        toasts,
        pushToast,
        dismissToast,
        docsOpen,
        setDocsOpen,
        metricsModalOpen,
        setMetricsModalOpen,
      }}
    >
      {children}
    </TelemetryContext.Provider>
  );
}

export function useTelemetry(): TelemetryContextValue {
  const ctx = useContext(TelemetryContext);
  if (!ctx) throw new Error('useTelemetry must be used within TelemetryProvider');
  return ctx;
}
