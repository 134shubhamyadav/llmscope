import crypto from 'node:crypto';
import type {
  AlertEvent,
  AutomatedRcaReport,
  FinOpsKillSwitchState,
  LLMRequestRecord,
  LogEntry,
  PromptCanaryState,
  TraceRecord,
} from '../../src/types/telemetry.js';
import { setBudgetUtilizationMetric } from '../observability/metrics.js';

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export class ReliabilityEngine {
  private canaryState: PromptCanaryState;
  private finopsState: FinOpsKillSwitchState;
  private latestRca: AutomatedRcaReport | null = null;

  constructor() {
    this.canaryState = this.buildInitialCanaryState();
    this.finopsState = this.buildInitialFinOpsState();
    setBudgetUtilizationMetric(
      this.finopsState.currentHourlyBurnInr / Math.max(1, this.finopsState.hourlyBudgetCapInr)
    );
  }

  private buildInitialCanaryState(): PromptCanaryState {
    const now = Date.now();
    const history: PromptCanaryState['history'] = [];
    for (let i = 7; i >= 0; i--) {
      const ts = new Date(now - i * 15 * 60_000);
      history.push({
        timestamp: ts.toISOString(),
        label: ts.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
        http200Pct: 99.6,
        schemaValidPct: round2(98.4 + ((i % 3) - 1) * 0.2),
        cpvrInr: round2(0.068 + (i % 2) * 0.002),
        avgOutputTokens: 184 + (i % 3) * 4,
      });
    }

    return {
      activeProductionVersion: 'v1.2-stable',
      canarySplitPct: 10,
      silentDriftDetected: false,
      driftSeverity: 'none',
      driftReasons: [],
      lastActionAt: null,
      lastActionSummary: 'Nominal: v1.2-stable serving 90% traffic; v1.3-canary healthy at 10%.',
      versions: {
        stable: {
          version: 'v1.2-stable',
          label: 'v1.2-stable (Strict JSON Extractor)',
          trafficSharePct: 90,
          requests: 1420,
          http200Pct: 99.6,
          jsonSchemaValidPct: 98.7,
          avgOutputTokens: 186,
          refusalRatePct: 0.4,
          costPerValidResponseInr: 0.068,
          avgLatencyMs: 640,
          systemPromptSummary:
            'Return strict RFC-8259 JSON matching {intent, priority, summary}. Do not include markdown prose.',
        },
        canary: {
          version: 'v1.3-canary',
          label: 'v1.3-canary (Expanded CoT Prompt)',
          trafficSharePct: 10,
          requests: 158,
          http200Pct: 99.4,
          jsonSchemaValidPct: 97.9,
          avgOutputTokens: 204,
          refusalRatePct: 0.6,
          costPerValidResponseInr: 0.074,
          avgLatencyMs: 710,
          systemPromptSummary:
            'Reason carefully over customer context, verify policy rules, then emit JSON payload.',
        },
      },
      history,
    };
  }

  private buildInitialFinOpsState(): FinOpsKillSwitchState {
    return {
      hourlyBudgetCapInr: 120,
      currentHourlyBurnInr: 42.6,
      projectedDailyBurnInr: 1022.4,
      budgetUtilizationPct: 35.5,
      autoDowngradeEnabled: true,
      runawayLoopActive: false,
      runawayAgentName: null,
      duplicatePromptStreak: 0,
      activeTier: 'nominal',
      activeRoutingLabel: 'Nominal: openai/gpt-4o + groq/llama-3.3-70b-versatile',
      preventedSpendInr: 0,
      downgradedRequests: 0,
      recentEvents: [],
    };
  }

  getCanaryState(): PromptCanaryState {
    return this.canaryState;
  }

  getFinOpsState(): FinOpsKillSwitchState {
    return this.finopsState;
  }

  getLatestRca(): AutomatedRcaReport | null {
    return this.latestRca;
  }

  /**
   * Simulates a Silent Semantic Prompt Drift regression on v1.3-canary:
   * HTTP 200 remains 99.4% (classic APM stays green), but JSON schema validity plunges
   * and output verbosity spikes, driving Cost-Per-Valid-Response (CPVR) up sharply.
   */
  triggerSilentPromptDrift(): PromptCanaryState {
    const nowIso = new Date().toISOString();
    const label = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    this.canaryState = {
      ...this.canaryState,
      canarySplitPct: 25,
      silentDriftDetected: true,
      driftSeverity: 'critical',
      driftReasons: [
        'HTTP 200 remained 99.4% (traditional HTTP monitors stayed GREEN), masking semantic breakage.',
        'JSON schema validity on v1.3-canary dropped from 97.9% to 61.2% (-36.7 pts) due to unrequested markdown prose.',
        'Average output verbosity bloated from 204 → 582 tokens (+185%), increasing Cost per Valid Response (CPVR) by 3.6×.',
      ],
      lastActionAt: nowIso,
      lastActionSummary:
        'Silent semantic drift detected on v1.3-canary (HTTP 200 OK, schema validity 61.2%). Rollback recommended.',
      versions: {
        stable: {
          ...this.canaryState.versions.stable,
          trafficSharePct: 75,
        },
        canary: {
          ...this.canaryState.versions.canary,
          trafficSharePct: 25,
          requests: this.canaryState.versions.canary.requests + 94,
          http200Pct: 99.4,
          jsonSchemaValidPct: 61.2,
          avgOutputTokens: 582,
          refusalRatePct: 8.9,
          costPerValidResponseInr: 0.264,
          avgLatencyMs: 1480,
        },
      },
      history: [
        ...this.canaryState.history.slice(-9),
        {
          timestamp: nowIso,
          label,
          http200Pct: 99.4,
          schemaValidPct: 61.2,
          cpvrInr: 0.264,
          avgOutputTokens: 582,
        },
      ],
    };
    return this.canaryState;
  }

  rollbackCanaryToStable(): PromptCanaryState {
    const nowIso = new Date().toISOString();
    const label = new Date().toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    this.canaryState = {
      ...this.canaryState,
      activeProductionVersion: 'v1.2-stable',
      canarySplitPct: 0,
      silentDriftDetected: false,
      driftSeverity: 'none',
      driftReasons: [],
      lastActionAt: nowIso,
      lastActionSummary:
        'Rolled back 100% traffic to v1.2-stable. Schema validity restored to 98.7% and CPVR back to ₹0.068.',
      versions: {
        stable: {
          ...this.canaryState.versions.stable,
          trafficSharePct: 100,
          requests: this.canaryState.versions.stable.requests + 40,
        },
        canary: {
          ...this.canaryState.versions.canary,
          trafficSharePct: 0,
        },
      },
      history: [
        ...this.canaryState.history.slice(-9),
        {
          timestamp: nowIso,
          label,
          http200Pct: 99.6,
          schemaValidPct: 98.7,
          cpvrInr: 0.068,
          avgOutputTokens: 186,
        },
      ],
    };
    return this.canaryState;
  }

  promoteCanary(): PromptCanaryState {
    const nowIso = new Date().toISOString();
    this.canaryState = {
      ...this.canaryState,
      activeProductionVersion: 'v1.3-canary',
      canarySplitPct: 100,
      silentDriftDetected: false,
      driftSeverity: 'none',
      driftReasons: [],
      lastActionAt: nowIso,
      lastActionSummary: 'Promoted v1.3-canary to 100% production traffic.',
      versions: {
        stable: { ...this.canaryState.versions.stable, trafficSharePct: 0 },
        canary: {
          ...this.canaryState.versions.canary,
          trafficSharePct: 100,
          jsonSchemaValidPct: 98.8,
          avgOutputTokens: 196,
          refusalRatePct: 0.4,
          costPerValidResponseInr: 0.071,
          avgLatencyMs: 685,
        },
      },
    };
    return this.canaryState;
  }

  updateFinOpsPolicy(patch: {
    hourlyBudgetCapInr?: number;
    autoDowngradeEnabled?: boolean;
  }): FinOpsKillSwitchState {
    if (typeof patch.hourlyBudgetCapInr === 'number' && patch.hourlyBudgetCapInr >= 10) {
      this.finopsState.hourlyBudgetCapInr = round2(patch.hourlyBudgetCapInr);
    }
    if (typeof patch.autoDowngradeEnabled === 'boolean') {
      this.finopsState.autoDowngradeEnabled = patch.autoDowngradeEnabled;
    }
    this.recomputeFinOpsTier();
    return this.finopsState;
  }

  triggerRunawayAgentLoop(): FinOpsKillSwitchState {
    const nowIso = new Date().toISOString();
    const cap = this.finopsState.hourlyBudgetCapInr;
    const spikeBurn = round2(Math.max(cap * 1.38, this.finopsState.currentHourlyBurnInr + 128));
    this.finopsState.runawayLoopActive = true;
    this.finopsState.runawayAgentName = 'support-ticket-auto-triage-agent';
    this.finopsState.duplicatePromptStreak = 47;
    this.finopsState.currentHourlyBurnInr = spikeBurn;
    this.finopsState.projectedDailyBurnInr = round2(spikeBurn * 24);
    this.recomputeFinOpsTier();

    const saved = this.finopsState.autoDowngradeEnabled ? round2(spikeBurn * 0.72) : 0;
    this.finopsState.preventedSpendInr = round2(this.finopsState.preventedSpendInr + saved);
    this.finopsState.downgradedRequests += this.finopsState.autoDowngradeEnabled ? 47 : 0;

    this.finopsState.recentEvents.unshift({
      id: `fin_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: nowIso,
      action: this.finopsState.autoDowngradeEnabled
        ? 'KILL-SWITCH ENGAGED → ollama/llama3.1 (₹0/tok)'
        : 'BUDGET BREACH ALERT (Auto-Downgrade Disabled)',
      reason:
        'Detected 47 duplicate recursive prompts from support-ticket-auto-triage-agent exceeding hourly budget cap.',
      fromModel: 'gpt-4o',
      toModel: this.finopsState.autoDowngradeEnabled ? 'ollama/llama3.1' : 'gpt-4o (unthrottled)',
      savedInr: saved,
    });
    this.finopsState.recentEvents = this.finopsState.recentEvents.slice(0, 12);

    return this.finopsState;
  }

  resetFinOpsKillSwitch(): FinOpsKillSwitchState {
    const nowIso = new Date().toISOString();
    this.finopsState.runawayLoopActive = false;
    this.finopsState.runawayAgentName = null;
    this.finopsState.duplicatePromptStreak = 0;
    this.finopsState.currentHourlyBurnInr = 42.6;
    this.finopsState.projectedDailyBurnInr = 1022.4;
    this.recomputeFinOpsTier();
    this.finopsState.recentEvents.unshift({
      id: `fin_${crypto.randomBytes(4).toString('hex')}`,
      timestamp: nowIso,
      action: 'RESTORED NOMINAL ROUTING',
      reason: 'Runaway agent loop quarantined; cloud routing restored under budget guard.',
      fromModel: 'ollama/llama3.1',
      toModel: 'gpt-4o / groq',
      savedInr: 0,
    });
    this.finopsState.recentEvents = this.finopsState.recentEvents.slice(0, 12);
    return this.finopsState;
  }

  recordRequestSpendForFinOps(costInr: number): void {
    if (costInr > 0) {
      this.finopsState.currentHourlyBurnInr = round2(
        this.finopsState.currentHourlyBurnInr + costInr
      );
      this.finopsState.projectedDailyBurnInr = round2(this.finopsState.currentHourlyBurnInr * 24);
      this.recomputeFinOpsTier();
    }
  }

  private recomputeFinOpsTier(): void {
    const cap = Math.max(1, this.finopsState.hourlyBudgetCapInr);
    const ratio = this.finopsState.currentHourlyBurnInr / cap;
    const util = round2(ratio * 100);
    this.finopsState.budgetUtilizationPct = util;
    setBudgetUtilizationMetric(ratio);

    if (!this.finopsState.autoDowngradeEnabled || util < 80) {
      this.finopsState.activeTier = 'nominal';
      this.finopsState.activeRoutingLabel =
        'Nominal: openai/gpt-4o + groq/llama-3.3-70b-versatile';
    } else if (util < 100) {
      this.finopsState.activeTier = 'tier1_downgraded_mini';
      this.finopsState.activeRoutingLabel =
        'Tier-1 Auto-Downgrade (≥80%): openai/gpt-4o-mini / groq/llama-3.1-8b-instant';
    } else {
      this.finopsState.activeTier = 'tier2_local_zero_killswitch';
      this.finopsState.activeRoutingLabel =
        'Tier-2 FinOps Kill-Switch (≥100%): Local ollama/llama3.1 (₹0/tok)';
    }
  }

  /**
   * Deterministic Telemetry Correlator for Auto-RCA (uses zero paid LLM calls).
   */
  generateAutomatedRca(params: {
    requests: LLMRequestRecord[];
    traces: TraceRecord[];
    logs: LogEntry[];
    alertEvents: AlertEvent[];
    incidentActive: boolean;
    failoverActive: boolean;
  }): AutomatedRcaReport {
    const { requests, traces, logs, incidentActive, failoverActive } = params;
    const nowIso = new Date().toISOString();
    const recent = requests.slice(0, 50);
    const failed = recent.filter((r) => r.status === 'error');
    const errorRatePct =
      recent.length > 0 ? round2((failed.length / recent.length) * 100) : 0;

    const sortedLat = recent.map((r) => r.latencyMs).sort((a, b) => a - b);
    const p95LatencyMs =
      sortedLat.length > 0
        ? sortedLat[Math.min(sortedLat.length - 1, Math.floor(sortedLat.length * 0.95))]
        : 0;

    const wastedReqs = recent.filter(
      (r) => r.status === 'error' || r.guardrail?.status === 'flagged'
    );
    const wastedTokens = wastedReqs.reduce((s, r) => s + r.totalTokens, 0);
    const wastedCostInr = round2(wastedReqs.reduce((s, r) => s + r.estimatedCostInr, 0));

    const incidentType: AutomatedRcaReport['incidentType'] = incidentActive
      ? 'provider_outage'
      : this.finopsState.runawayLoopActive
        ? 'runaway_agent_burn'
        : this.canaryState.silentDriftDetected
          ? 'silent_prompt_drift'
          : failed.length >= 3
            ? 'provider_outage'
            : 'nominal_health';

    const severity: AutomatedRcaReport['severity'] =
      incidentType === 'nominal_health'
        ? 'healthy'
        : incidentType === 'silent_prompt_drift'
          ? 'warning'
          : 'critical';

    const targetTraces =
      failed.length > 0
        ? traces.filter((t) => t.status === 'ERROR').slice(0, 5)
        : traces.slice(0, 5);

    let llmSpanDurTotal = 0;
    let totalTraceDur = 0;
    for (const tr of targetTraces) {
      totalTraceDur += Math.max(1, tr.totalDurationMs);
      const provSpan = tr.spans.find((s) => s.name === 'LLM Provider Request');
      llmSpanDurTotal += provSpan ? provSpan.durationMs : tr.totalDurationMs * 0.85;
    }

    const shareOfDurationPct =
      totalTraceDur > 0 ? round2((llmSpanDurTotal / totalTraceDur) * 100) : 0;
    const gatewayOverheadPct = totalTraceDur > 0 ? round2(Math.max(0, 100 - shareOfDurationPct)) : 0;
    const avgSpanMs =
      targetTraces.length > 0 ? Math.round(llmSpanDurTotal / targetTraces.length) : 0;

    const affectedProvider =
      incidentType === 'provider_outage'
        ? targetTraces[0]?.provider || 'openrouter'
        : incidentType === 'runaway_agent_burn'
          ? 'openai'
          : targetTraces[0]?.provider || 'none';
    const affectedModel =
      incidentType === 'provider_outage'
        ? targetTraces[0]?.model || 'openai/gpt-4o-mini'
        : incidentType === 'runaway_agent_burn'
          ? 'gpt-4o'
          : targetTraces[0]?.model || 'none';

    let title = 'System Nominal — Telemetry Health Verification';
    let executiveSummary =
      recent.length === 0
        ? 'No telemetry records in the active mode yet. Send inference requests via Playground to populate correlated trace and metric evidence.'
        : `All monitored providers operating within SLO. p95 latency is ${p95LatencyMs}ms with ${errorRatePct}% error rate across the last ${recent.length} requests.`;
    let remediationSteps = [
      'Continue monitoring OpenTelemetry p95 latency and TTFT histograms in Grafana.',
      'Maintain prompt canary split ≤ 10% for new system prompt revisions.',
      'Keep FinOps auto-downgrade threshold enabled at 80% / 100% hourly budget cap.',
    ];

    if (incidentType === 'provider_outage') {
      title = `Upstream Provider Outage — ${affectedProvider} (${affectedModel})`;
      executiveSummary = `OpenTelemetry span waterfall analysis isolates ${shareOfDurationPct}% of total failure duration (${avgSpanMs}ms avg) inside the upstream "LLM Provider Request" span for ${affectedProvider}/${affectedModel}, while internal LLMScope gateway overhead remained ${gatewayOverheadPct}%. ${failed.length} failed requests wasted ${wastedTokens.toLocaleString()} tokens (₹${wastedCostInr}). ${
        failoverActive
          ? 'Circuit-breaker failover is actively protecting traffic.'
          : 'Recommend activating circuit-breaker failover immediately.'
      }`;
      remediationSteps = [
        `Engage Circuit-Breaker Failover to reroute ${affectedProvider} traffic to a healthy fallback provider.`,
        'Inspect correlated OpenTelemetry trace IDs to confirm gateway validation and prompt prep remained under 50ms.',
        'Verify upstream provider status and enforce bounded retry limits with exponential backoff.',
      ];
    } else if (incidentType === 'runaway_agent_burn') {
      title = `Runaway Agent Token Burn — ${this.finopsState.runawayAgentName}`;
      executiveSummary = `FinOps telemetry detected ${this.finopsState.duplicatePromptStreak} consecutive duplicate prompts driving hourly spend to ₹${this.finopsState.currentHourlyBurnInr} (${this.finopsState.budgetUtilizationPct}% of ₹${this.finopsState.hourlyBudgetCapInr} cap). ${
        this.finopsState.autoDowngradeEnabled
          ? `Tier-2 Kill-Switch engaged, downgrading requests to local ollama/llama3.1 (₹0/tok) and preventing ₹${this.finopsState.preventedSpendInr} in cloud spend.`
          : 'Auto-downgrade is disabled — enable FinOps Kill-Switch immediately.'
      }`;
      remediationSteps = [
        'Quarantine runaway agent workflow and add max-retry / loop-detection guards.',
        'Keep FinOps Tier-2 local fallback enabled until duplicate prompt rate returns to zero.',
        'Add semantic prompt-deduplication caching in front of agent loops.',
      ];
    } else if (incidentType === 'silent_prompt_drift') {
      title = 'Silent Semantic Prompt Drift — v1.3-canary Output Regression';
      executiveSummary = `Prompt Canary monitor flagged severe semantic regression on v1.3-canary while HTTP 200 remained ${this.canaryState.versions.canary.http200Pct}%. JSON schema validity dropped to ${this.canaryState.versions.canary.jsonSchemaValidPct}% and average output tokens bloated to ${this.canaryState.versions.canary.avgOutputTokens} tokens, inflating Cost-Per-Valid-Response (CPVR) to ₹${this.canaryState.versions.canary.costPerValidResponseInr}.`;
      remediationSteps = [
        'Execute 1-click Rollback to v1.2-stable (98.7% JSON schema validity).',
        'Audit v1.3-canary system prompt to restore strict RFC-8259 JSON-only instructions.',
        'Add automated CI contract tests gating schema validity ≥ 97% before canary promotion.',
      ];
    }

    const correlatedTraces = targetTraces.map((t) => ({
      traceId: t.traceId,
      requestId: t.requestId,
      model: t.model,
      status: t.status,
      durationMs: t.totalDurationMs,
      reason:
        t.status === 'ERROR'
          ? 'Upstream LLM Provider Request span error/timeout'
          : t.hasSlowSpan
            ? 'Slow provider inference span (>2.0s)'
            : 'Nominal execution',
    }));

    const traceIdSet = new Set(correlatedTraces.map((t) => t.traceId));
    const correlatedLogs = logs
      .filter((l) => l.level === 'ERROR' || l.level === 'WARN' || (l.traceId && traceIdSet.has(l.traceId)))
      .slice(0, 6)
      .map((l) => ({
        timestamp: l.timestamp,
        level: l.level,
        service: l.service,
        message: l.message,
      }));

    const promqlQueries = [
      {
        title: 'Provider p95 Latency (5m)',
        query:
          'histogram_quantile(0.95, sum(rate(llm_request_duration_seconds_bucket[5m])) by (le, provider, model))',
      },
      {
        title: 'Error Rate by Provider (%)',
        query:
          '100 * sum(rate(llm_requests_total{status="error"}[5m])) by (provider) / clamp_min(sum(rate(llm_requests_total[5m])) by (provider), 0.001)',
      },
      {
        title: 'Wasted Tokens Burn Rate (tokens/min)',
        query: 'sum(rate(llm_wasted_tokens_total[5m])) by (provider, model) * 60',
      },
      {
        title: 'Retry & Rate Limit Pressure',
        query: 'sum(rate(llm_request_retries_total[5m]) + rate(llm_rate_limits_total[5m])) by (provider)',
      },
    ];

    const markdown = [
      `# LLMScope Automated Incident Postmortem`,
      `- **Generated At:** ${nowIso}`,
      `- **Incident:** ${title}`,
      `- **Severity:** ${severity.toUpperCase()}`,
      ``,
      `## Executive Summary`,
      executiveSummary,
      ``,
      `## OpenTelemetry Span Attribution`,
      `- **Root Cause Span:** \`LLM Provider Request\` (${shareOfDurationPct}% of trace latency, ${avgSpanMs}ms avg)`,
      `- **Gateway Overhead:** ${gatewayOverheadPct}%`,
      `- **Affected Target:** \`${affectedProvider} / ${affectedModel}\``,
      ``,
      `## Impact Metrics`,
      `- **Error Rate:** ${errorRatePct}% | **p95 Latency:** ${p95LatencyMs}ms`,
      `- **Wasted Tokens:** ${wastedTokens.toLocaleString()} (₹${wastedCostInr})`,
      `- **FinOps Prevented Spend:** ₹${this.finopsState.preventedSpendInr}`,
      ``,
      `## Correlated Traces`,
      ...correlatedTraces.map(
        (t) => `- \`${t.traceId}\` (${t.requestId}) — **${t.model}** · ${t.status} · ${t.durationMs}ms · ${t.reason}`
      ),
      ``,
      `## Recommended Remediation`,
      ...remediationSteps.map((s, i) => `${i + 1}. ${s}`),
    ].join('\n');

    const report: AutomatedRcaReport = {
      id: `rca_${crypto.randomBytes(4).toString('hex')}`,
      generatedAt: nowIso,
      title,
      severity,
      incidentType,
      executiveSummary,
      rootCauseSpan: {
        spanName: 'LLM Provider Request',
        shareOfDurationPct,
        avgDurationMs: avgSpanMs,
        gatewayOverheadPct,
        affectedProvider,
        affectedModel,
      },
      impactMetrics: {
        errorRatePct,
        p95LatencyMs,
        wastedTokens,
        wastedCostInr,
        preventedSpendInr: this.finopsState.preventedSpendInr,
        schemaValidityPct: this.canaryState.versions.canary.jsonSchemaValidPct,
        affectedRequestsCount: failed.length,
      },
      correlatedTraces,
      correlatedLogs,
      promqlQueries,
      remediationSteps,
      markdown,
    };

    this.latestRca = report;
    return report;
  }
}
