import crypto from 'node:crypto';
import type {
  AIIncidentInvestigationReport,
  AlertEvent,
  LLMRequestRecord,
  LogEntry,
  ProviderId,
  TraceRecord,
} from '../../src/types/telemetry.js';
import {
  getConfiguredLiveProviders,
  runModelInference,
} from '../providers/adapters.js';
import { redactText } from '../security/redactor.js';

const DEFAULT_INVESTIGATOR_MODELS: Record<ProviderId, string> = {
  groq: 'llama-3.3-70b-versatile',
  openai: 'gpt-4o-mini',
  openrouter: 'openai/gpt-4o-mini',
  ollama: 'llama3.1',
};

export interface InvestigateIncidentInput {
  requests: LLMRequestRecord[];
  traces: TraceRecord[];
  logs: LogEntry[];
  alertEvents: AlertEvent[];
  incidentActive: boolean;
  preferredProvider?: ProviderId;
  preferredModel?: string;
  focusQuestion?: string;
}

/**
 * Builds a strictly sanitized telemetry digest — zero API keys, zero raw prompts,
 * zero sensitive headers — suitable for sending to a configured LLM provider.
 */
function buildSanitizedEvidenceDigest(input: InvestigateIncidentInput) {
  const recent = input.requests.slice(0, 40);
  const failed = recent.filter((r) => r.status === 'error').slice(0, 10);
  const slow = recent
    .filter((r) => r.status === 'success' && r.latencyMs >= 2000)
    .slice(0, 6);
  const flagged = recent.filter((r) => r.guardrail?.status === 'flagged').slice(0, 6);

  const firingAlerts = input.alertEvents
    .filter((e) => e.status === 'firing')
    .slice(0, 8)
    .map((e) => ({
      id: e.id,
      ruleName: e.ruleName,
      severity: e.severity,
      metric: e.metric,
      observedValue: e.observedValue,
      threshold: e.threshold,
      unit: e.unit,
      provider: e.provider,
    }));

  const relevantIds = new Set<string>([
    ...failed.map((r) => r.id),
    ...slow.map((r) => r.id),
    ...flagged.map((r) => r.id),
  ]);
  const relevantTraceIds = new Set<string>([
    ...failed.map((r) => r.traceId),
    ...slow.map((r) => r.traceId),
    ...flagged.map((r) => r.traceId),
  ]);

  const correlatedTraces = input.traces
    .filter((t) => relevantTraceIds.has(t.traceId) || t.status === 'ERROR')
    .slice(0, 8)
    .map((t) => {
      const providerSpan = t.spans.find((s) => s.name === 'LLM Provider Request');
      return {
        traceId: t.traceId,
        requestId: t.requestId,
        provider: t.provider,
        model: t.model,
        status: t.status,
        totalDurationMs: t.totalDurationMs,
        providerSpanMs: providerSpan?.durationMs ?? null,
        hasSlowSpan: t.hasSlowSpan,
      };
    });

  const correlatedLogs = input.logs
    .filter(
      (l) =>
        l.level === 'ERROR' ||
        l.level === 'WARN' ||
        (l.requestId && relevantIds.has(l.requestId))
    )
    .slice(0, 12)
    .map((l) => ({
      id: l.id,
      level: l.level,
      service: l.service,
      provider: l.provider,
      requestId: l.requestId,
      traceId: l.traceId,
      message: redactText(l.message, true).sanitized.slice(0, 220),
    }));

  const errorRatePct =
    recent.length > 0 ? Math.round((failed.length / recent.length) * 1000) / 10 : 0;

  return {
    windowSize: recent.length,
    failedCount: failed.length,
    errorRatePct,
    incidentFlagged: input.incidentActive,
    failedRequests: failed.map((r) => ({
      requestId: r.id,
      traceId: r.traceId,
      provider: r.provider,
      model: r.model,
      httpStatus: r.httpStatus,
      latencyMs: r.latencyMs,
      errorType: r.errorType,
      errorMessage: redactText(r.errorMessage || '', true).sanitized.slice(0, 180),
      retryCount: r.retryCount,
      source: r.source,
    })),
    slowRequests: slow.map((r) => ({
      requestId: r.id,
      traceId: r.traceId,
      provider: r.provider,
      model: r.model,
      latencyMs: r.latencyMs,
      ttftMs: r.timing.providerTtftMs,
    })),
    guardrailFlagged: flagged.map((r) => ({
      requestId: r.id,
      traceId: r.traceId,
      provider: r.provider,
      model: r.model,
      flags: r.guardrail.flags,
    })),
    firingAlerts,
    correlatedTraces,
    correlatedLogs,
  };
}

function buildDeterministicFallback(
  digest: ReturnType<typeof buildSanitizedEvidenceDigest>,
  reason: string
): AIIncidentInvestigationReport {
  const nowIso = new Date().toISOString();
  const relatedRequestIds = Array.from(
    new Set([
      ...digest.failedRequests.map((r) => r.requestId),
      ...digest.slowRequests.map((r) => r.requestId),
    ])
  ).slice(0, 8);
  const relatedTraceIds = Array.from(
    new Set([
      ...digest.failedRequests.map((r) => r.traceId),
      ...digest.correlatedTraces.map((t) => t.traceId),
    ])
  ).slice(0, 8);

  const observedSymptoms: string[] = [];
  if (digest.windowSize === 0) {
    observedSymptoms.push('No telemetry requests recorded in the current mode yet.');
  } else {
    observedSymptoms.push(
      `Observed ${digest.failedCount} failed requests across the last ${digest.windowSize} requests (${digest.errorRatePct}% error rate).`
    );
  }
  if (digest.firingAlerts.length > 0) {
    observedSymptoms.push(
      `${digest.firingAlerts.length} alert rule(s) actively firing: ${digest.firingAlerts
        .map((a) => `${a.ruleName} (${a.observedValue} ${a.unit})`)
        .join(', ')}.`
    );
  }
  if (digest.slowRequests.length > 0) {
    observedSymptoms.push(
      `${digest.slowRequests.length} successful request(s) exceeded 2000ms latency.`
    );
  }
  if (digest.guardrailFlagged.length > 0) {
    observedSymptoms.push(
      `${digest.guardrailFlagged.length} request(s) triggered guardrail flags.`
    );
  }

  const relevantEvidence: AIIncidentInvestigationReport['relevantEvidence'] = [
    ...digest.failedRequests.slice(0, 4).map((r) => ({
      type: 'request' as const,
      referenceId: r.requestId,
      detail: `${r.provider}/${r.model} returned HTTP ${r.httpStatus} (${r.errorType || 'error'}) after ${r.latencyMs}ms`,
    })),
    ...digest.firingAlerts.slice(0, 3).map((a) => ({
      type: 'alert' as const,
      referenceId: a.id,
      detail: `${a.ruleName}: observed ${a.observedValue} ${a.unit} > threshold ${a.threshold} ${a.unit}`,
    })),
    ...digest.correlatedTraces.slice(0, 3).map((t) => ({
      type: 'trace' as const,
      referenceId: t.traceId,
      detail: `Trace ${t.status} (${t.totalDurationMs}ms total, provider span ${t.providerSpanMs ?? 'n/a'}ms)`,
    })),
  ];

  const primaryErr = digest.failedRequests[0];
  const suspectedRootCause = primaryErr
    ? `Hypothesis based on telemetry: ${primaryErr.provider.toUpperCase()} (${primaryErr.model}) experienced ${primaryErr.errorType || 'upstream failure'} (HTTP ${primaryErr.httpStatus}) with ${primaryErr.latencyMs}ms latency. Gateway spans remained fast, pointing to upstream provider degradation rather than local routing overhead.`
    : digest.windowSize === 0
      ? 'Insufficient telemetry data to form a root-cause hypothesis. Send live or demo requests first.'
      : 'No critical failure pattern detected in the sampled telemetry window.';

  const recommendedActions: AIIncidentInvestigationReport['recommendedActions'] = primaryErr
    ? [
        {
          action: `Consider activating circuit-breaker failover away from ${primaryErr.provider} to a healthy fallback provider.`,
          requiresApproval: true,
          suggestedActionKey: 'activate_failover',
        },
        {
          action: `Inspect trace ${primaryErr.traceId.slice(0, 16)}… to verify upstream timeout vs. rate-limit behavior before modifying retry policies.`,
          requiresApproval: false,
        },
      ]
    : [
        {
          action: 'Continue monitoring active latency percentiles and guardrail pass rates.',
          requiresApproval: false,
        },
      ];

  return {
    id: `inv_${crypto.randomBytes(4).toString('hex')}`,
    generatedAt: nowIso,
    mode: 'deterministic_fallback',
    providerUsed: 'deterministic',
    modelUsed: 'rule-based-correlator',
    summary: primaryErr
      ? `Detected ${digest.failedCount} failures concentrated on ${primaryErr.provider}/${primaryErr.model} (${digest.errorRatePct}% error rate).`
      : digest.windowSize === 0
        ? 'No telemetry evidence available to investigate yet.'
        : `No active outage detected across ${digest.windowSize} recent requests (${digest.errorRatePct}% error rate).`,
    observedSymptoms,
    relevantEvidence,
    suspectedRootCause,
    confidenceLevel: digest.failedCount >= 3 ? 'high' : digest.failedCount > 0 ? 'medium' : 'low',
    recommendedActions,
    relatedRequestIds,
    relatedTraceIds,
    disclaimer: `Deterministic telemetry analysis (${reason}). Configure OPENAI_API_KEY, GROQ_API_KEY, OPENROUTER_API_KEY, or OLLAMA_BASE_URL on the server to enable AI-assisted incident narrative synthesis.`,
  };
}

export async function runAIIncidentInvestigation(
  input: InvestigateIncidentInput
): Promise<AIIncidentInvestigationReport> {
  const digest = buildSanitizedEvidenceDigest(input);
  const configured = getConfiguredLiveProviders();

  if (configured.length === 0) {
    return buildDeterministicFallback(
      digest,
      'No live LLM provider credentials configured on server'
    );
  }

  const provider: ProviderId =
    input.preferredProvider && configured.includes(input.preferredProvider)
      ? input.preferredProvider
      : configured[0];
  const model = input.preferredModel?.trim() || DEFAULT_INVESTIGATOR_MODELS[provider];

  const systemPrompt = `You are a Staff SRE incident investigator analyzing real sanitized observability telemetry from LLMScope.
STRICT RULES:
1. Base EVERY statement strictly on the provided JSON telemetry evidence. Never invent request IDs, trace IDs, metrics, or errors.
2. Clearly separate observed facts (observedSymptoms, relevantEvidence) from hypotheses (suspectedRootCause).
3. If evidence is sparse or nominal, state confidenceLevel "low" and do not fabricate an incident.
4. Respond ONLY with valid JSON matching this exact schema (no markdown code fences):
{
  "summary": "1-2 sentence concise summary",
  "observedSymptoms": ["fact 1", "fact 2"],
  "suspectedRootCause": "clearly labeled hypothesis grounded in evidence",
  "confidenceLevel": "high" | "medium" | "low",
  "recommendedActions": [
    { "action": "concrete step", "requiresApproval": true/false, "suggestedActionKey": "activate_failover" | "rollback_canary" | "reset_incident" (optional) }
  ]
}`;

  const userPrompt = JSON.stringify(
    {
      question:
        input.focusQuestion?.trim() ||
        'Investigate current failures, latency spikes, guardrail flags, and firing alerts.',
      telemetryEvidence: digest,
    },
    null,
    2
  );

  const res = await runModelInference({
    provider,
    model,
    prompt: userPrompt,
    systemPrompt,
    demoMode: false, // NEVER run fake LLM synthesis for incident investigation
    maxTokens: 700,
    temperature: 0.1,
    timeoutMs: 20_000,
    maxRetries: 1,
  });

  if (res.status !== 'success' || !res.responseText.trim()) {
    return buildDeterministicFallback(
      digest,
      `Live ${provider.toUpperCase()} call unavailable (${res.errorMessage || 'request failed'})`
    );
  }

  try {
    const cleaned = res.responseText
      .trim()
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    const parsed = JSON.parse(cleaned) as {
      summary?: string;
      observedSymptoms?: string[];
      suspectedRootCause?: string;
      confidenceLevel?: 'high' | 'medium' | 'low';
      recommendedActions?: Array<{
        action: string;
        requiresApproval?: boolean;
        suggestedActionKey?: 'activate_failover' | 'rollback_canary' | 'reset_incident';
      }>;
    };

    const fallback = buildDeterministicFallback(digest, 'parsed');
    return {
      id: `inv_${crypto.randomBytes(4).toString('hex')}`,
      generatedAt: new Date().toISOString(),
      mode: 'ai_live',
      providerUsed: provider,
      modelUsed: model,
      summary: typeof parsed.summary === 'string' && parsed.summary ? parsed.summary : fallback.summary,
      observedSymptoms:
        Array.isArray(parsed.observedSymptoms) && parsed.observedSymptoms.length > 0
          ? parsed.observedSymptoms.slice(0, 6).map(String)
          : fallback.observedSymptoms,
      relevantEvidence: fallback.relevantEvidence,
      suspectedRootCause:
        typeof parsed.suspectedRootCause === 'string' && parsed.suspectedRootCause
          ? parsed.suspectedRootCause
          : fallback.suspectedRootCause,
      confidenceLevel:
        parsed.confidenceLevel === 'high' ||
        parsed.confidenceLevel === 'medium' ||
        parsed.confidenceLevel === 'low'
          ? parsed.confidenceLevel
          : fallback.confidenceLevel,
      recommendedActions:
        Array.isArray(parsed.recommendedActions) && parsed.recommendedActions.length > 0
          ? parsed.recommendedActions.slice(0, 5).map((a) => ({
              action: String(a.action),
              requiresApproval: Boolean(a.requiresApproval),
              suggestedActionKey: a.suggestedActionKey,
            }))
          : fallback.recommendedActions,
      relatedRequestIds: fallback.relatedRequestIds,
      relatedTraceIds: fallback.relatedTraceIds,
      disclaimer: `AI-assisted synthesis via live ${provider.toUpperCase()} (${model}) grounded in sanitized telemetry. Verify suspected root cause against linked traces before approving state-changing actions.`,
    };
  } catch {
    return buildDeterministicFallback(
      digest,
      `Live ${provider.toUpperCase()} returned unstructured text; used deterministic evidence summary`
    );
  }
}
