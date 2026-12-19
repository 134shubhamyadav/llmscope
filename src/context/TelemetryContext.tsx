import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type {
  AIIncidentInvestigationReport,
  AlertEvent,
  AlertRule,
  ComparisonRun,
  Currency,
  DiscoveredModel,
  Environment,
  LLMRequestRecord,
  LogEntry,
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
  | 'playground'
  | 'reliability'
  | 'models'
  | 'compare'
  | 'requests'
  | 'traces'
  | 'logs'
  | 'alerts'
  | 'analytics'
  | 'settings';

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: 'info' | 'success' | 'warning' | 'error';
}

interface TelemetryContextValue {
  activeSection: NavSection;
  setActiveSection: (s: NavSection) => void;
  timeRange: TimeRange;
  setTimeRange: (r: TimeRange) => void;
  envFilter: Environment | 'all';
  setEnvFilter: (e: Environment | 'all') => void;
  providerFilter: ProviderId | 'all';
  setProviderFilter: (p: ProviderId | 'all') => void;
  modelFilter: string | 'all';
  setModelFilter: (m: string | 'all') => void;
  loading: boolean;
  overview: OverviewResponse | null;
  providers: ProviderConfig[];
  pricing: ModelPricing[];
  requests: LLMRequestRecord[];
  traces: TraceRecord[];
  logs: LogEntry[];
  alertRules: AlertRule[];
  alertEvents: AlertEvent[];
  comparisonHistory: ComparisonRun[];
  health: ObservabilityHealthResponse | null;
  reliability: ReliabilityDashboardResponse | null;
  settings: WorkspaceSettings;
  selectedTraceId: string | null;
  setSelectedTraceId: (id: string | null) => void;
  selectedRequestId: string | null;
  setSelectedRequestId: (id: string | null) => void;
  navigateToTrace: (traceId: string) => void;
  navigateToRequest: (requestId: string) => void;
  refreshAll: () => Promise<void>;
  simulateIncident: () => Promise<void>;
  activateFailover: (targetProvider?: ProviderId) => Promise<void>;
  resetIncident: () => Promise<void>;
  liveStreamEnabled: boolean;
  setLiveStreamEnabled: (enabled: boolean) => void;
  lastLiveEvent: LLMRequestRecord | null;
  livePulseCount: number;
  runLiveProbe: (payload: {
    prompt?: string;
    provider?: ProviderId;
    model?: string;
    scenario?: 'normal' | 'pii_leak' | 'prompt_injection' | 'timeout_spike' | 'traffic_burst';
  }) => Promise<{
    requests: LLMRequestRecord[];
    traces: TraceRecord[];
    responsePreview: string;
    scenario: string;
  } | null>;
  triggerPromptDrift: () => Promise<void>;
  rollbackPromptCanary: () => Promise<void>;
  promotePromptCanary: () => Promise<void>;
  updateFinOpsPolicy: (patch: { hourlyBudgetCapInr?: number; autoDowngradeEnabled?: boolean }) => Promise<void>;
  triggerRunawayAgent: () => Promise<void>;
  resetFinOpsKillSwitch: () => Promise<void>;
  generateAutomatedRca: () => Promise<void>;
  investigateIncidentWithAI: (params?: {
    preferredProvider?: ProviderId;
    preferredModel?: string;
    focusQuestion?: string;
  }) => Promise<AIIncidentInvestigationReport | null>;
  discoverProviderModels: (
    providerId: ProviderId
  ) => Promise<{ configured: boolean; models: DiscoveredModel[]; error?: string } | null>;
  updateSettings: (patch: Partial<WorkspaceSettings>) => Promise<void>;
  setCurrency: (currency: Currency) => Promise<void>;
  updatePricing: (payload: {
    modelId: string;
    inputPer1MUsd: number;
    outputPer1MUsd: number;
    verified?: boolean;
    notes?: string;
  }) => Promise<void>;
  toasts: ToastItem[];
  pushToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  docsModalOpen: boolean;
  setDocsModalOpen: (open: boolean) => void;
  metricsModalOpen: boolean;
  setMetricsModalOpen: (open: boolean) => void;
}

const DEFAULT_SETTINGS: WorkspaceSettings = {
  workspaceName: 'LLMScope Observability',
  environment: 'production',
  currency: 'INR',
  usdToInrRate: 84,
  timezone: 'Asia/Kolkata',
  demoMode: true,
  metricsIntervalSec: 15,
  traceSamplingRate: 1,
  logRetentionDays: 14,
  redactSensitiveLogs: true,
  logPromptsEnabled: false,
};

const TelemetryContext = createContext<TelemetryContextValue | null>(null);

export function TelemetryProvider({ children }: { children: React.ReactNode }) {
  const [activeSection, setActiveSection] = useState<NavSection>('overview');
  const [timeRange, setTimeRange] = useState<TimeRange>('24h');
  const [envFilter, setEnvFilter] = useState<Environment | 'all'>('all');
  const [providerFilter, setProviderFilter] = useState<ProviderId | 'all'>('all');
  const [modelFilter, setModelFilter] = useState<string | 'all'>('all');

  const [loading, setLoading] = useState(true);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [providers, setProviders] = useState<ProviderConfig[]>([]);
  const [pricing, setPricing] = useState<ModelPricing[]>([]);
  const [requests, setRequests] = useState<LLMRequestRecord[]>([]);
  const [traces, setTraces] = useState<TraceRecord[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [alertRules, setAlertRules] = useState<AlertRule[]>([]);
  const [alertEvents, setAlertEvents] = useState<AlertEvent[]>([]);
  const [comparisonHistory, setComparisonHistory] = useState<ComparisonRun[]>([]);
  const [health, setHealth] = useState<ObservabilityHealthResponse | null>(null);
  const [reliability, setReliability] = useState<ReliabilityDashboardResponse | null>(null);
  const [settings, setSettings] = useState<WorkspaceSettings>(DEFAULT_SETTINGS);

  const [selectedTraceId, setSelectedTraceId] = useState<string | null>(null);
  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [docsModalOpen, setDocsModalOpen] = useState(false);
  const [metricsModalOpen, setMetricsModalOpen] = useState(false);
  const [liveStreamEnabled, setLiveStreamEnabled] = useState(true);
  const [lastLiveEvent, setLastLiveEvent] = useState<LLMRequestRecord | null>(null);
  const [livePulseCount, setLivePulseCount] = useState(0);

  const pushToast = useCallback((toast: Omit<ToastItem, 'id'>) => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [{ ...toast, id }, ...prev].slice(0, 4));
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 5200);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const qs = new URLSearchParams({
        range: timeRange,
        environment: envFilter,
        provider: providerFilter,
        model: modelFilter,
      }).toString();

      const [
        ovRes,
        provRes,
        reqRes,
        trRes,
        logRes,
        altRes,
        cmpRes,
        hlthRes,
        setRes,
        relRes,
      ] = await Promise.all([
        fetch(`/api/overview?${qs}`),
        fetch('/api/providers'),
        fetch('/api/requests?limit=150'),
        fetch('/api/traces?limit=120'),
        fetch('/api/logs?limit=180'),
        fetch('/api/alerts'),
        fetch('/api/compare/history'),
        fetch('/api/health'),
        fetch('/api/settings'),
        fetch('/api/reliability/dashboard'),
      ]);

      const [ov, prov, req, tr, lg, alt, cmp, hlth, st, rel] = await Promise.all([
        ovRes.json(),
        provRes.json(),
        reqRes.json(),
        trRes.json(),
        logRes.json(),
        altRes.json(),
        cmpRes.json(),
        hlthRes.json(),
        setRes.json(),
        relRes.json(),
      ]);

      setOverview(ov);
      setProviders(prov.providers || []);
      setPricing(prov.pricing || []);
      setRequests(req.requests || []);
      setTraces(tr.traces || []);
      setLogs(lg.logs || []);
      setAlertRules(alt.rules || []);
      setAlertEvents(alt.events || []);
      setComparisonHistory(cmp.history || []);
      setHealth(hlth);
      if (st.settings) setSettings(st.settings);
      if (rel) setReliability(rel);
    } catch (err) {
      console.error('Failed to refresh telemetry:', err);
    } finally {
      setLoading(false);
    }
  }, [timeRange, envFilter, providerFilter, modelFilter]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Background demo traffic stream ONLY runs when Demo Mode is explicitly active
  useEffect(() => {
    if (!settings.demoMode || !liveStreamEnabled) return;
    const timer = window.setInterval(async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/api/telemetry/live-tick', { method: 'POST' });
        if (!res.ok) return;
        const data = await res.json();
        if (data.skipped) return;
        if (data.request) {
          setLastLiveEvent(data.request);
          setLivePulseCount((c) => c + 1);
          setRequests((prev) => [data.request, ...prev].slice(0, 150));
        }
        if (data.trace) {
          setTraces((prev) => [data.trace, ...prev].slice(0, 120));
        }
        const qs = new URLSearchParams({
          range: timeRange,
          environment: envFilter,
          provider: providerFilter,
          model: modelFilter,
        }).toString();
        const ovRes = await fetch(`/api/overview?${qs}`);
        if (ovRes.ok) {
          setOverview(await ovRes.json());
        }
      } catch {
        // Silently skip single tick on transient network hiccup
      }
    }, 3200);
    return () => window.clearInterval(timer);
  }, [settings.demoMode, liveStreamEnabled, timeRange, envFilter, providerFilter, modelFilter]);

  const navigateToTrace = useCallback((traceId: string) => {
    setSelectedTraceId(traceId);
    setActiveSection('traces');
  }, []);

  const navigateToRequest = useCallback((requestId: string) => {
    setSelectedRequestId(requestId);
    setActiveSection('requests');
  }, []);

  const simulateIncident = useCallback(async () => {
    const res = await fetch('/api/incidents/simulate', { method: 'POST' });
    const data = await res.json();
    await refreshAll();
    pushToast({
      title: 'Simulated Incident Triggered',
      description: `${data.injectedCount} OpenRouter 504 timeout requests injected; ${data.newlyTriggeredAlerts?.length || 0} alert(s) firing.`,
      tone: 'error',
    });
  }, [refreshAll, pushToast]);

  const activateFailover = useCallback(
    async (targetProvider: ProviderId = 'ollama') => {
      const res = await fetch('/api/incidents/failover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetProvider }),
      });
      const data = await res.json();
      await refreshAll();
      pushToast({
        title: `Failover Active → ${targetProvider.toUpperCase()}`,
        description: `Circuit breaker bypassed OpenRouter (${data.reroutedCount || 0} requests rerouted).`,
        tone: 'success',
      });
    },
    [refreshAll, pushToast]
  );

  const resetIncident = useCallback(async () => {
    await fetch('/api/incidents/reset', { method: 'POST' });
    await refreshAll();
    pushToast({
      title: 'Incident Cleared',
      description: 'Simulated incident traffic cleared and firing alerts resolved.',
      tone: 'success',
    });
  }, [refreshAll, pushToast]);

  const runLiveProbe = useCallback(
    async (payload: {
      prompt?: string;
      provider?: ProviderId;
      model?: string;
      scenario?: 'normal' | 'pii_leak' | 'prompt_injection' | 'timeout_spike' | 'traffic_burst';
    }) => {
      const res = await fetch('/api/telemetry/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Probe failed' }));
        pushToast({ title: 'Probe failed', description: err.error, tone: 'error' });
        return null;
      }
      const data = await res.json();
      if (data.requests?.length > 0) {
        setLastLiveEvent(data.requests[0]);
        setLivePulseCount((c) => c + 1);
      }
      await refreshAll();
      pushToast({
        title:
          payload.scenario === 'pii_leak'
            ? 'PII Redaction Probe Captured'
            : payload.scenario === 'prompt_injection'
              ? 'Guardrail Policy Flagged'
              : payload.scenario === 'timeout_spike'
                ? '504 Timeout Probe Captured'
                : payload.scenario === 'traffic_burst'
                  ? 'Burst Dispatched'
                  : 'Trace Captured',
        description: `${data.requests?.length || 1} request(s) recorded across Prometheus, 8-span OTel, and Loki.`,
        tone:
          payload.scenario === 'timeout_spike'
            ? 'error'
            : payload.scenario === 'pii_leak' || payload.scenario === 'prompt_injection'
              ? 'warning'
              : 'success',
      });
      return data;
    },
    [refreshAll, pushToast]
  );

  const triggerPromptDrift = useCallback(async () => {
    await fetch('/api/reliability/canary/drift', { method: 'POST' });
    await refreshAll();
    pushToast({
      title: 'Silent Prompt Drift Simulated',
      description: 'HTTP 200 stayed 99.4%, but JSON schema validity dropped to 61.2% on v1.3-canary.',
      tone: 'warning',
    });
  }, [refreshAll, pushToast]);

  const rollbackPromptCanary = useCallback(async () => {
    await fetch('/api/reliability/canary/rollback', { method: 'POST' });
    await refreshAll();
    pushToast({
      title: 'Rolled Back to v1.2-stable',
      description: '100% traffic restored to v1.2-stable (98.7% schema validity).',
      tone: 'success',
    });
  }, [refreshAll, pushToast]);

  const promotePromptCanary = useCallback(async () => {
    await fetch('/api/reliability/canary/promote', { method: 'POST' });
    await refreshAll();
    pushToast({
      title: 'Promoted v1.3-canary',
      description: 'v1.3-canary promoted to 100% production traffic.',
      tone: 'success',
    });
  }, [refreshAll, pushToast]);

  const updateFinOpsPolicy = useCallback(
    async (patch: { hourlyBudgetCapInr?: number; autoDowngradeEnabled?: boolean }) => {
      await fetch('/api/reliability/finops/policy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      await refreshAll();
      pushToast({ title: 'FinOps policy updated', tone: 'info' });
    },
    [refreshAll, pushToast]
  );

  const triggerRunawayAgent = useCallback(async () => {
    await fetch('/api/reliability/finops/runaway', { method: 'POST' });
    await refreshAll();
    pushToast({
      title: 'Runaway Agent Loop Detected',
      description: '47 duplicate recursive prompts exceeded hourly budget cap; Tier-2 kill-switch evaluated.',
      tone: 'error',
    });
  }, [refreshAll, pushToast]);

  const resetFinOpsKillSwitch = useCallback(async () => {
    await fetch('/api/reliability/finops/reset', { method: 'POST' });
    await refreshAll();
    pushToast({ title: 'FinOps Routing Restored', tone: 'success' });
  }, [refreshAll, pushToast]);

  const generateAutomatedRca = useCallback(async () => {
    await fetch('/api/reliability/rca/generate', { method: 'POST' });
    await refreshAll();
    pushToast({
      title: 'Deterministic RCA Report Generated',
      description: 'Correlated OpenTelemetry spans, Prometheus PromQL, and Loki logs.',
      tone: 'success',
    });
  }, [refreshAll, pushToast]);

  const investigateIncidentWithAI = useCallback(
    async (params?: {
      preferredProvider?: ProviderId;
      preferredModel?: string;
      focusQuestion?: string;
    }) => {
      const res = await fetch('/api/incidents/investigate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params || {}),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Investigation failed' }));
        pushToast({ title: 'Investigation Failed', description: err.error, tone: 'error' });
        return null;
      }
      const data = await res.json();
      await refreshAll();
      pushToast({
        title:
          data.report?.mode === 'ai_live'
            ? `AI Investigation Complete (${data.report.providerUsed})`
            : 'Deterministic Investigation Complete',
        description:
          data.report?.mode === 'ai_live'
            ? 'Synthesized from sanitized telemetry evidence.'
            : 'No live LLM key configured — used deterministic telemetry correlator.',
        tone: 'info',
      });
      return data.report || null;
    },
    [refreshAll, pushToast]
  );

  const discoverProviderModels = useCallback(
    async (providerId: ProviderId) => {
      const res = await fetch(`/api/providers/${providerId}/discover`);
      if (!res.ok) {
        pushToast({ title: 'Model discovery failed', tone: 'error' });
        return null;
      }
      const data = await res.json();
      await refreshAll();
      if (data.error) {
        pushToast({
          title: `${providerId.toUpperCase()} Discovery`,
          description: data.error,
          tone: 'warning',
        });
      } else {
        pushToast({
          title: `Discovered ${data.models?.length || 0} live models`,
          description: `Merged top models from ${providerId.toUpperCase()} API.`,
          tone: 'success',
        });
      }
      return data;
    },
    [refreshAll, pushToast]
  );

  const updateSettings = useCallback(
    async (patch: Partial<WorkspaceSettings>) => {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
      const data = await res.json();
      if (data.settings) setSettings(data.settings);
      await refreshAll();
      pushToast({ title: 'Settings Saved', tone: 'success' });
    },
    [refreshAll, pushToast]
  );

  const setCurrency = useCallback(
    async (currency: Currency) => {
      await updateSettings({ currency });
    },
    [updateSettings]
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
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (data.pricing) setPricing(data.pricing);
      await refreshAll();
      pushToast({
        title: 'Model Pricing Updated',
        description: `Recalculated estimates for ${payload.modelId}.`,
        tone: 'success',
      });
    },
    [refreshAll, pushToast]
  );

  return (
    <TelemetryContext.Provider
      value={{
        activeSection,
        setActiveSection,
        timeRange,
        setTimeRange,
        envFilter,
        setEnvFilter,
        providerFilter,
        setProviderFilter,
        modelFilter,
        setModelFilter,
        loading,
        overview,
        providers,
        pricing,
        requests,
        traces,
        logs,
        alertRules,
        alertEvents,
        comparisonHistory,
        health,
        reliability,
        settings,
        selectedTraceId,
        setSelectedTraceId,
        selectedRequestId,
        setSelectedRequestId,
        navigateToTrace,
        navigateToRequest,
        refreshAll,
        simulateIncident,
        activateFailover,
        resetIncident,
        liveStreamEnabled,
        setLiveStreamEnabled,
        lastLiveEvent,
        livePulseCount,
        runLiveProbe,
        triggerPromptDrift,
        rollbackPromptCanary,
        promotePromptCanary,
        updateFinOpsPolicy,
        triggerRunawayAgent,
        resetFinOpsKillSwitch,
        generateAutomatedRca,
        investigateIncidentWithAI,
        discoverProviderModels,
        updateSettings,
        setCurrency,
        updatePricing,
        toasts,
        pushToast,
        dismissToast,
        docsModalOpen,
        setDocsModalOpen,
        metricsModalOpen,
        setMetricsModalOpen,
      }}
    >
      {children}
    </TelemetryContext.Provider>
  );
}

export function useTelemetry() {
  const ctx = useContext(TelemetryContext);
  if (!ctx) {
    throw new Error('useTelemetry must be used inside TelemetryProvider');
  }
  return ctx;
}
