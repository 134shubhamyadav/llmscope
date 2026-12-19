export type ProviderId = 'openai' | 'groq' | 'openrouter' | 'ollama';
export type Environment = 'development' | 'staging' | 'production';
export type TimeRange = '15m' | '1h' | '6h' | '24h' | '7d';
export type Currency = 'INR' | 'USD';
export type LogLevel = 'DEBUG' | 'INFO' | 'WARN' | 'ERROR';
export type AlertSeverity = 'critical' | 'warning' | 'info';
export type AlertMetricType =
  | 'avg_latency_ms'
  | 'p95_latency_ms'
  | 'error_rate_pct'
  | 'tokens_per_hour'
  | 'daily_cost_inr'
  | 'provider_unavailable'
  | 'guardrail_violation_rate_pct';

export type TelemetrySource = 'demo' | 'live';
export type DataState = 'live' | 'demo' | 'unconfigured';
export type TokenUsageSource = 'reported' | 'estimated';

export interface ModelPricing {
  modelId: string;
  provider: ProviderId;
  displayName: string;
  inputPer1MUsd: number;
  outputPer1MUsd: number;
  verified: boolean;
  pricingSource: string;
  lastUpdated: string;
  notes: string;
}

export interface ProviderModelConfig {
  id: string;
  name: string;
  provider: ProviderId;
  enabled: boolean;
  isDefault: boolean;
  contextWindow: number;
  description: string;
}

export interface DiscoveredModel {
  id: string;
  name: string;
  provider: ProviderId;
  contextWindow?: number;
  ownedBy?: string;
}

export interface ProviderConfig {
  id: ProviderId;
  name: string;
  category: 'cloud' | 'local';
  enabled: boolean;
  envVarName: string;
  credentialsConfigured: boolean;
  connectionStatus:
    | 'demo_simulated'
    | 'connected'
    | 'unconfigured'
    | 'unreachable'
    | 'degraded'
    | 'error';
  endpointSummary: string;
  lastTestedAt: string | null;
  lastTestMessage: string | null;
  models: ProviderModelConfig[];
}

export interface RequestTimingBreakdown {
  authAndQueueMs: number;
  promptPrepMs: number;
  providerSelectionMs: number;
  providerTtftMs: number;
  providerStreamMs: number;
  postProcessMs: number;
  guardrailMs: number;
}

export interface GuardrailSummary {
  status: 'pass' | 'flagged';
  finishReason: 'stop' | 'length' | 'timeout' | 'content_filter' | 'error';
  flags: string[];
  checksRun: number;
  checksPassed: number;
}

export interface LLMRequestRecord {
  id: string;
  traceId: string;
  timestamp: string;
  environment: Environment;
  provider: ProviderId;
  model: string;
  status: 'success' | 'error';
  httpStatus: number;
  latencyMs: number;
  tokensPerSec: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usageSource: TokenUsageSource;
  retryCount: number;
  streaming: boolean;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  errorType: string | null;
  errorMessage: string | null;
  promptSummary: string;
  responsePreview?: string;
  timing: RequestTimingBreakdown;
  guardrail: GuardrailSummary;
  failoverFrom?: ProviderId | null;
  source: TelemetrySource;
  endpoint: string;
}

export interface TraceSpan {
  spanId: string;
  parentSpanId: string | null;
  name: string;
  service: string;
  startOffsetMs: number;
  durationMs: number;
  status: 'OK' | 'ERROR';
  isSlow: boolean;
  attributes: Record<string, string | number | boolean>;
  events?: Array<{
    name: string;
    offsetMs: number;
    message: string;
  }>;
}

export interface TraceRecord {
  traceId: string;
  requestId: string;
  provider: ProviderId;
  model: string;
  environment: Environment;
  timestamp: string;
  totalDurationMs: number;
  status: 'OK' | 'ERROR';
  spanCount: number;
  hasSlowSpan: boolean;
  failoverFrom?: ProviderId | null;
  source: TelemetrySource;
  spans: TraceSpan[];
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: LogLevel;
  service: string;
  provider: ProviderId | 'system';
  model: string;
  environment: Environment;
  requestId: string | null;
  traceId: string | null;
  message: string;
  redactedFields: string[];
  attributes: Record<string, string | number | boolean>;
  source: TelemetrySource;
}

export interface AlertRule {
  id: string;
  name: string;
  metric: AlertMetricType;
  condition: 'gt' | 'eq';
  threshold: number;
  unit: string;
  severity: AlertSeverity;
  providerScope: ProviderId | 'all';
  enabled: boolean;
  description: string;
  createdAt: string;
}

export interface AlertEvent {
  id: string;
  ruleId: string;
  ruleName: string;
  severity: AlertSeverity;
  status: 'firing' | 'resolved';
  metric: AlertMetricType;
  observedValue: number;
  threshold: number;
  unit: string;
  provider: ProviderId | 'all';
  message: string;
  triggeredAt: string;
  resolvedAt: string | null;
  source: TelemetrySource;
}

export interface ComparisonModelResult {
  provider: ProviderId;
  model: string;
  status: 'success' | 'error';
  latencyMs: number;
  ttftMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  usageSource: TokenUsageSource;
  estimatedCostUsd: number;
  estimatedCostInr: number;
  responsePreview: string;
  errorMessage: string | null;
  observedErrorRatePct: number;
  observedReliabilityPct: number;
  traceId: string;
  requestId: string;
  source: TelemetrySource;
}

export interface ComparisonRun {
  id: string;
  timestamp: string;
  prompt: string;
  mode: TelemetrySource;
  results: ComparisonModelResult[];
  summary: {
    fastestModel: string;
    lowestCostModel: string;
    lowestErrorRateModel: string;
    highestReliabilityModel: string;
    bestTradeoffModel: string;
  };
}

export interface WorkspaceSettings {
  workspaceName: string;
  environment: Environment;
  currency: Currency;
  usdToInrRate: number;
  timezone: string;
  demoMode: boolean;
  metricsIntervalSec: number;
  traceSamplingRate: number;
  logRetentionDays: number;
  redactSensitiveLogs: boolean;
  logPromptsEnabled: boolean;
}

export interface TimeSeriesPoint {
  label: string;
  timestamp: string;
  successCount: number;
  errorCount: number;
  p50Ms: number;
  p95Ms: number;
  p99Ms: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  openaiCostUsd: number;
  groqCostUsd: number;
  openrouterCostUsd: number;
  ollamaCostUsd: number;
  totalCostUsd: number;
}

export interface ModelAggregateStat {
  provider: ProviderId;
  model: string;
  totalRequests: number;
  errorCount: number;
  errorRatePct: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  estimatedCostUsd: number;
  estimatedCostInr: number;
}

export interface OverviewResponse {
  demoMode: boolean;
  dataState: DataState;
  configuredLiveProviders: ProviderId[];
  incidentActive: boolean;
  failoverState: {
    active: boolean;
    fromProvider: ProviderId;
    toProvider: ProviderId;
    toModel: string;
    activatedAt: string | null;
    reroutedRequests: number;
    estimatedSavingsInr: number;
    latestFailoverTraceId: string | null;
  };
  incidentDetails: {
    title: string;
    startedAt: string;
    affectedProvider: ProviderId;
    affectedModel: string;
    failedTraceId: string;
    failedRequestId: string;
  } | null;
  kpis: {
    totalRequests: number;
    totalRequestsDeltaPct: number;
    avgLatencySec: number;
    avgLatencyDeltaPct: number;
    totalTokens: number;
    totalTokensDeltaPct: number;
    estimatedCostInr: number;
    estimatedCostUsd: number;
    estimatedCostDeltaPct: number;
    errorRatePct: number;
    errorRateDeltaPct: number;
    activeModels: number;
    activeModelsDelta: number;
    sparklines: {
      requests: number[];
      latency: number[];
      tokens: number[];
      cost: number[];
      errorRate: number[];
      models: number[];
    };
  };
  aiSlis: {
    avgTtftMs: number;
    p95TtftMs: number;
    avgTokensPerSec: number;
    guardrailPassRatePct: number;
    guardrailFlaggedCount: number;
    wastedTokens: number;
    wastedCostInr: number;
    wastedCostUsd: number;
  };
  pipelineStats: {
    prometheusObservations: number;
    otelSpansEmitted: number;
    guardrailsEvaluated: number;
    guardrailsFlagged: number;
    logsRedacted: number;
    failoverReroutes: number;
  };
  timeSeries: TimeSeriesPoint[];
  modelComparison: ModelAggregateStat[];
  successVsFailure: {
    successCount: number;
    failureCount: number;
    successPct: number;
    failurePct: number;
  };
  providerBreakdown: Array<{
    provider: ProviderId;
    requests: number;
    costUsd: number;
    costInr: number;
    avgLatencyMs: number;
    errorRatePct: number;
  }>;
  activeFiringAlerts: number;
}

export interface TelemetryDeliveryStats {
  exportedCount: number;
  failedCount: number;
  lastError: string | null;
  lastSuccessAt: string | null;
}

export interface ObservabilityHealthResponse {
  status: 'ok';
  demoMode: boolean;
  dataState: DataState;
  incidentActive: boolean;
  uptimeSeconds: number;
  configuredProviders: ProviderId[];
  services: {
    prometheusMetricsEndpoint: {
      available: boolean;
      path: string;
      status: 'active';
    };
    opentelemetrySdk: {
      available: boolean;
      otlpEndpointConfigured: boolean;
      otlpEndpoint: string | null;
      status: 'active_in_memory' | 'exporting_otlp' | 'export_degraded';
      delivery: TelemetryDeliveryStats;
    };
    lokiExporter: {
      configured: boolean;
      status: 'not_configured' | 'configured' | 'export_degraded';
      delivery: TelemetryDeliveryStats;
    };
    tempoBackend: {
      configured: boolean;
      status: 'not_configured' | 'configured';
    };
    grafanaDashboard: {
      provisioningFileIncluded: boolean;
      localUrl: string;
    };
  };
}

export interface PromptVersionMetrics {
  version: 'v1.2-stable' | 'v1.3-canary';
  label: string;
  trafficSharePct: number;
  requests: number;
  http200Pct: number;
  jsonSchemaValidPct: number;
  avgOutputTokens: number;
  refusalRatePct: number;
  costPerValidResponseInr: number;
  avgLatencyMs: number;
  systemPromptSummary: string;
}

export interface PromptCanaryState {
  activeProductionVersion: 'v1.2-stable' | 'v1.3-canary';
  canarySplitPct: number;
  silentDriftDetected: boolean;
  driftSeverity: 'none' | 'warning' | 'critical';
  driftReasons: string[];
  lastActionAt: string | null;
  lastActionSummary: string;
  versions: {
    stable: PromptVersionMetrics;
    canary: PromptVersionMetrics;
  };
  history: Array<{
    timestamp: string;
    label: string;
    http200Pct: number;
    schemaValidPct: number;
    cpvrInr: number;
    avgOutputTokens: number;
  }>;
}

export type FinOpsPolicyTier = 'nominal' | 'tier1_downgraded_mini' | 'tier2_local_zero_killswitch';

export interface FinOpsKillSwitchState {
  hourlyBudgetCapInr: number;
  currentHourlyBurnInr: number;
  projectedDailyBurnInr: number;
  budgetUtilizationPct: number;
  autoDowngradeEnabled: boolean;
  runawayLoopActive: boolean;
  runawayAgentName: string | null;
  duplicatePromptStreak: number;
  activeTier: FinOpsPolicyTier;
  activeRoutingLabel: string;
  preventedSpendInr: number;
  downgradedRequests: number;
  recentEvents: Array<{
    id: string;
    timestamp: string;
    action: string;
    reason: string;
    fromModel: string;
    toModel: string;
    savedInr: number;
  }>;
}

export interface AutomatedRcaReport {
  id: string;
  generatedAt: string;
  title: string;
  severity: 'critical' | 'warning' | 'healthy';
  incidentType: 'provider_outage' | 'silent_prompt_drift' | 'runaway_agent_burn' | 'nominal_health';
  executiveSummary: string;
  rootCauseSpan: {
    spanName: string;
    shareOfDurationPct: number;
    avgDurationMs: number;
    gatewayOverheadPct: number;
    affectedProvider: string;
    affectedModel: string;
  };
  impactMetrics: {
    errorRatePct: number;
    p95LatencyMs: number;
    wastedTokens: number;
    wastedCostInr: number;
    preventedSpendInr: number;
    schemaValidityPct: number;
    affectedRequestsCount: number;
  };
  correlatedTraces: Array<{
    traceId: string;
    requestId: string;
    model: string;
    status: 'OK' | 'ERROR';
    durationMs: number;
    reason: string;
  }>;
  correlatedLogs: Array<{
    timestamp: string;
    level: LogLevel;
    service: string;
    message: string;
  }>;
  promqlQueries: Array<{
    title: string;
    query: string;
  }>;
  remediationSteps: string[];
  markdown: string;
}

export interface AIIncidentInvestigationReport {
  id: string;
  generatedAt: string;
  mode: 'ai_live' | 'deterministic_fallback';
  providerUsed: ProviderId | 'deterministic';
  modelUsed: string;
  summary: string;
  observedSymptoms: string[];
  relevantEvidence: Array<{
    type: 'request' | 'trace' | 'log' | 'alert' | 'metric';
    referenceId: string;
    detail: string;
  }>;
  suspectedRootCause: string;
  confidenceLevel: 'high' | 'medium' | 'low';
  recommendedActions: Array<{
    action: string;
    requiresApproval: boolean;
    suggestedActionKey?: 'activate_failover' | 'rollback_canary' | 'reset_incident';
  }>;
  relatedRequestIds: string[];
  relatedTraceIds: string[];
  disclaimer: string;
}

export interface ReliabilityDashboardResponse {
  canary: PromptCanaryState;
  finops: FinOpsKillSwitchState;
  latestRca: AutomatedRcaReport | null;
  latestAiInvestigation: AIIncidentInvestigationReport | null;
}
