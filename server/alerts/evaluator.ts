import type { AlertEvent, AlertRule, ProviderId, TelemetrySource } from '../../src/types/telemetry.ts';

export function createDefaultAlertRules(): AlertRule[] {
  const created = new Date(Date.now() - 86_400_000 * 3).toISOString();
  return [
    {
      id: 'rule-p95-latency',
      name: 'High p95 Inference Latency',
      metric: 'p95_latency_ms',
      condition: 'gt',
      threshold: 3000,
      unit: 'ms',
      severity: 'critical',
      providerScope: 'all',
      enabled: true,
      description: 'Fires when global p95 request latency exceeds 3,000 ms (3 seconds).',
      createdAt: created,
    },
    {
      id: 'rule-error-rate',
      name: 'API Error Rate Spike',
      metric: 'error_rate_pct',
      condition: 'gt',
      threshold: 5,
      unit: '%',
      severity: 'critical',
      providerScope: 'all',
      enabled: true,
      description: 'Fires when failed request ratio crosses 5% in the active monitoring window.',
      createdAt: created,
    },
    {
      id: 'rule-daily-cost',
      name: 'Daily Estimated Cost Threshold',
      metric: 'daily_cost_inr',
      condition: 'gt',
      threshold: 500,
      unit: 'INR',
      severity: 'warning',
      providerScope: 'all',
      enabled: true,
      description: 'Warns when estimated 24h AI inference spend exceeds ₹500 (illustrative pricing).',
      createdAt: created,
    },
    {
      id: 'rule-avg-latency',
      name: 'Elevated Average Latency',
      metric: 'avg_latency_ms',
      condition: 'gt',
      threshold: 2000,
      unit: 'ms',
      severity: 'warning',
      providerScope: 'all',
      enabled: true,
      description: 'Warns when rolling mean latency rises above 2,000 ms.',
      createdAt: created,
    },
    {
      id: 'rule-token-spike',
      name: 'Token Consumption Spike',
      metric: 'tokens_per_hour',
      condition: 'gt',
      threshold: 250000,
      unit: 'tokens',
      severity: 'warning',
      providerScope: 'all',
      enabled: true,
      description: 'Detects sudden token bursts above 250,000 tokens in the rolling window.',
      createdAt: created,
    },
    {
      id: 'rule-provider-down',
      name: 'Provider Timeout / Unavailable',
      metric: 'provider_unavailable',
      condition: 'gt',
      threshold: 0,
      unit: 'incidents',
      severity: 'critical',
      providerScope: 'anthropic',
      enabled: true,
      description: 'Fires when repeated upstream 504 timeouts indicate provider degradation.',
      createdAt: created,
    },
  ];
}

export interface AlertEvaluationSnapshot {
  avgLatencyMs: number;
  p95LatencyMs: number;
  errorRatePct: number;
  totalTokens: number;
  dailyCostInr: number;
  providerUnavailableCount: number;
  affectedProvider: ProviderId | 'all';
}

export function evaluateAlertRules(
  rules: AlertRule[],
  snapshot: AlertEvaluationSnapshot,
  existingEvents: AlertEvent[],
  source: TelemetrySource
): AlertEvent[] {
  const updatedEvents = existingEvents.map((e) => ({ ...e }));
  const now = new Date().toISOString();

  for (const rule of rules) {
    if (!rule.enabled) continue;

    let observed = 0;
    switch (rule.metric) {
      case 'avg_latency_ms':
        observed = Math.round(snapshot.avgLatencyMs);
        break;
      case 'p95_latency_ms':
        observed = Math.round(snapshot.p95LatencyMs);
        break;
      case 'error_rate_pct':
        observed = Math.round(snapshot.errorRatePct * 100) / 100;
        break;
      case 'tokens_per_hour':
        observed = Math.round(snapshot.totalTokens);
        break;
      case 'daily_cost_inr':
        observed = Math.round(snapshot.dailyCostInr * 100) / 100;
        break;
      case 'provider_unavailable':
        observed = snapshot.providerUnavailableCount;
        break;
    }

    const breached = observed > rule.threshold;
    const activeEvent = updatedEvents.find(
      (ev) => ev.ruleId === rule.id && ev.status === 'firing'
    );

    if (breached && !activeEvent) {
      updatedEvents.unshift({
        id: `alt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        ruleId: rule.id,
        ruleName: rule.name,
        severity: rule.severity,
        status: 'firing',
        metric: rule.metric,
        observedValue: observed,
        threshold: rule.threshold,
        unit: rule.unit,
        provider: rule.providerScope === 'all' ? snapshot.affectedProvider : rule.providerScope,
        message: `${rule.name}: observed ${observed} ${rule.unit} exceeded threshold of ${rule.threshold} ${rule.unit}.`,
        triggeredAt: now,
        resolvedAt: null,
        source,
      });
    } else if (!breached && activeEvent) {
      activeEvent.status = 'resolved';
      activeEvent.resolvedAt = now;
    }
  }

  return updatedEvents.slice(0, 60);
}
