import crypto from 'node:crypto';
import type {
  AlertEvent,
  AlertRule,
  LLMRequestRecord,
  ProviderConfig,
  TelemetrySource,
} from '../../src/types/telemetry.js';

export function buildDefaultAlertRules(): AlertRule[] {
  const now = new Date(Date.now() - 86_400_000).toISOString();
  return [
    {
      id: 'rule_p95_latency',
      name: 'High p95 Latency',
      metric: 'p95_latency_ms',
      condition: 'gt',
      threshold: 3000,
      unit: 'ms',
      severity: 'critical',
      providerScope: 'all',
      enabled: true,
      description: 'Triggers when p95 inference latency exceeds 3000ms across recent requests.',
      createdAt: now,
    },
    {
      id: 'rule_error_rate',
      name: 'Elevated API Error Rate',
      metric: 'error_rate_pct',
      condition: 'gt',
      threshold: 5,
      unit: '%',
      severity: 'critical',
      providerScope: 'all',
      enabled: true,
      description: 'Triggers when error rate exceeds 5% across recent inference traffic.',
      createdAt: now,
    },
    {
      id: 'rule_token_spike',
      name: 'Hourly Token Spike',
      metric: 'tokens_per_hour',
      condition: 'gt',
      threshold: 250000,
      unit: 'tokens',
      severity: 'warning',
      providerScope: 'all',
      enabled: true,
      description: 'Triggers when rolling 1-hour token consumption exceeds 250,000 tokens.',
      createdAt: now,
    },
    {
      id: 'rule_daily_cost',
      name: 'Daily Cost Cap Exceeded',
      metric: 'daily_cost_inr',
      condition: 'gt',
      threshold: 2500,
      unit: 'INR',
      severity: 'warning',
      providerScope: 'all',
      enabled: true,
      description: 'Triggers when estimated daily LLM spend exceeds ₹2,500.',
      createdAt: now,
    },
    {
      id: 'rule_guardrail_violations',
      name: 'Guardrail Violation Rate',
      metric: 'guardrail_violation_rate_pct',
      condition: 'gt',
      threshold: 10,
      unit: '%',
      severity: 'warning',
      providerScope: 'all',
      enabled: true,
      description: 'Triggers when more than 10% of recent responses trigger PII or safety guardrails.',
      createdAt: now,
    },
    {
      id: 'rule_provider_down',
      name: 'Provider Unavailable / Timeout Outage',
      metric: 'provider_unavailable',
      condition: 'gt',
      threshold: 0,
      unit: 'incidents',
      severity: 'critical',
      providerScope: 'all',
      enabled: true,
      description: 'Triggers when an enabled provider experiences timeout outages or is unreachable.',
      createdAt: now,
    },
  ];
}

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

export function evaluateAlertRules(params: {
  rules: AlertRule[];
  existingEvents: AlertEvent[];
  requests: LLMRequestRecord[];
  providers: ProviderConfig[];
  incidentActive: boolean;
  source: TelemetrySource;
}): { events: AlertEvent[]; newlyTriggered: AlertEvent[]; newlyResolved: AlertEvent[] } {
  const { rules, existingEvents, requests, providers, incidentActive, source } = params;
  const nowIso = new Date().toISOString();
  const oneHourAgo = Date.now() - 3_600_000;
  const oneDayAgo = Date.now() - 86_400_000;

  const updatedEvents = existingEvents.map((e) => ({ ...e }));
  const newlyTriggered: AlertEvent[] = [];
  const newlyResolved: AlertEvent[] = [];

  for (const rule of rules) {
    const scoped =
      rule.providerScope === 'all'
        ? requests
        : requests.filter((r) => r.provider === rule.providerScope);

    const recentWindow = scoped.slice(0, 60);
    const lastHour = scoped.filter((r) => new Date(r.timestamp).getTime() >= oneHourAgo);
    const lastDay = scoped.filter((r) => new Date(r.timestamp).getTime() >= oneDayAgo);

    let observed = 0;
    if (rule.metric === 'avg_latency_ms') {
      observed =
        recentWindow.length > 0
          ? Math.round(recentWindow.reduce((s, r) => s + r.latencyMs, 0) / recentWindow.length)
          : 0;
    } else if (rule.metric === 'p95_latency_ms') {
      observed = Math.round(percentile(recentWindow.map((r) => r.latencyMs), 95));
    } else if (rule.metric === 'error_rate_pct') {
      const errs = recentWindow.filter((r) => r.status === 'error').length;
      observed = recentWindow.length > 0 ? Math.round((errs / recentWindow.length) * 1000) / 10 : 0;
    } else if (rule.metric === 'tokens_per_hour') {
      observed = lastHour.reduce((s, r) => s + r.totalTokens, 0);
    } else if (rule.metric === 'daily_cost_inr') {
      observed = Math.round(lastDay.reduce((s, r) => s + r.estimatedCostInr, 0) * 100) / 100;
    } else if (rule.metric === 'guardrail_violation_rate_pct') {
      const flagged = recentWindow.filter((r) => r.guardrail?.status === 'flagged').length;
      observed =
        recentWindow.length > 0 ? Math.round((flagged / recentWindow.length) * 1000) / 10 : 0;
    } else if (rule.metric === 'provider_unavailable') {
      const unreachable = providers.filter(
        (p) =>
          p.enabled &&
          (rule.providerScope === 'all' || p.id === rule.providerScope) &&
          (p.connectionStatus === 'unreachable' || p.connectionStatus === 'error')
      ).length;
      const recentTimeoutErrors = recentWindow
        .slice(0, 12)
        .filter((r) => r.httpStatus === 504 || r.errorType === 'provider_timeout').length;
      observed = unreachable + (incidentActive || recentTimeoutErrors >= 3 ? 1 : 0);
    }

    const breached = rule.enabled && observed > rule.threshold;
    const activeEvent = updatedEvents.find(
      (e) => e.ruleId === rule.id && e.status === 'firing'
    );

    if (breached && !activeEvent) {
      const ev: AlertEvent = {
        id: `alt_${crypto.randomBytes(5).toString('hex')}`,
        ruleId: rule.id,
        ruleName: rule.name,
        severity: rule.severity,
        status: 'firing',
        metric: rule.metric,
        observedValue: observed,
        threshold: rule.threshold,
        unit: rule.unit,
        provider: rule.providerScope,
        message: `${rule.name}: observed ${observed} ${rule.unit} exceeded threshold ${rule.threshold} ${rule.unit}`,
        triggeredAt: nowIso,
        resolvedAt: null,
        source,
      };
      updatedEvents.unshift(ev);
      newlyTriggered.push(ev);
    } else if (breached && activeEvent) {
      // Update observed metric on existing active alert without duplicating events
      activeEvent.observedValue = observed;
      activeEvent.message = `${rule.name}: observed ${observed} ${rule.unit} exceeded threshold ${rule.threshold} ${rule.unit}`;
    } else if (!breached && activeEvent) {
      activeEvent.status = 'resolved';
      activeEvent.resolvedAt = nowIso;
      newlyResolved.push(activeEvent);
    }
  }

  return {
    events: updatedEvents.slice(0, 100),
    newlyTriggered,
    newlyResolved,
  };
}
