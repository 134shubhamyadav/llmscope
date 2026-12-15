import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { metricsRegistry } from './server/observability/metrics.ts';
import { initTracing } from './server/observability/tracing.ts';
import { telemetryStore } from './server/store.ts';
import { testProviderConnection } from './server/providers/adapters.ts';
import { isNonEmptyString, isPositiveNumber } from './server/security/redactor.ts';
import type {
  AlertMetricType,
  AlertRule,
  AlertSeverity,
  Environment,
  LogLevel,
  ObservabilityHealthResponse,
  ProviderId,
  TimeRange,
} from './src/types/telemetry.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

initTracing();

const VALID_TIME_RANGES = new Set<TimeRange>(['15m', '1h', '6h', '24h', '7d']);
const VALID_PROVIDERS = new Set<ProviderId>(['openai', 'anthropic', 'ollama']);
const VALID_ENVS = new Set<Environment>(['development', 'staging', 'production']);
const VALID_SEVERITIES = new Set<AlertSeverity>(['critical', 'warning', 'info']);
const VALID_ALERT_METRICS = new Set<AlertMetricType>([
  'avg_latency_ms',
  'p95_latency_ms',
  'error_rate_pct',
  'tokens_per_hour',
  'daily_cost_inr',
  'provider_unavailable',
]);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '512kb' }));

  // =========================================================================
  // PROMETHEUS METRICS ENDPOINT (Scraped by Prometheus in docker-compose.yml)
  // =========================================================================
  app.get('/metrics', async (_req, res) => {
    try {
      res.set('Content-Type', metricsRegistry.contentType);
      res.end(await metricsRegistry.metrics());
    } catch {
      res.status(500).json({ error: 'Failed to collect Prometheus metrics.' });
    }
  });

  // =========================================================================
  // HEALTH & OBSERVABILITY STACK STATUS (Honest connectivity reporting)
  // =========================================================================
  app.get('/api/health', (_req, res) => {
    const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim() || null;
    const payload: ObservabilityHealthResponse = {
      status: 'ok',
      demoMode: telemetryStore.settings.demoMode,
      incidentActive: telemetryStore.incidentActive,
      uptimeSeconds: Math.floor((Date.now() - telemetryStore.startedAt) / 1000),
      services: {
        prometheusMetricsEndpoint: {
          available: true,
          path: '/metrics',
          status: 'active',
        },
        opentelemetrySdk: {
          available: true,
          otlpEndpointConfigured: Boolean(otlpEndpoint),
          otlpEndpoint,
          status: otlpEndpoint ? 'exporting_otlp' : 'active_in_memory',
        },
        lokiExporter: {
          configured: Boolean(process.env.LOKI_URL?.trim()),
          status: process.env.LOKI_URL?.trim() ? 'configured' : 'not_configured',
        },
        tempoBackend: {
          configured: Boolean(process.env.TEMPO_URL?.trim() || otlpEndpoint),
          status: process.env.TEMPO_URL?.trim() || otlpEndpoint ? 'configured' : 'not_configured',
        },
        grafanaDashboard: {
          provisioningFileIncluded: true,
          localUrl: process.env.GRAFANA_URL || 'http://localhost:3001',
        },
      },
    };
    res.json(payload);
  });

  // =========================================================================
  // OVERVIEW TELEMETRY
  // =========================================================================
  app.get('/api/telemetry/overview', (req, res) => {
    const rawRange = String(req.query.timeRange || '24h') as TimeRange;
    const timeRange: TimeRange = VALID_TIME_RANGES.has(rawRange) ? rawRange : '24h';
    const rawEnv = String(req.query.environment || 'all');
    const environment = VALID_ENVS.has(rawEnv as Environment)
      ? (rawEnv as Environment)
      : 'all';
    const rawProv = String(req.query.provider || 'all');
    const provider = VALID_PROVIDERS.has(rawProv as ProviderId)
      ? (rawProv as ProviderId)
      : 'all';
    const model = String(req.query.model || 'all');

    res.json(
      telemetryStore.getOverview({
        timeRange,
        environment,
        provider,
        model,
      })
    );
  });

  app.post('/api/telemetry/live-tick', (req, res) => {
    const rawRange = String(req.body?.timeRange || '24h') as TimeRange;
    const timeRange: TimeRange = VALID_TIME_RANGES.has(rawRange) ? rawRange : '24h';
    const rawEnv = String(req.body?.environment || 'all');
    const environment = VALID_ENVS.has(rawEnv as Environment)
      ? (rawEnv as Environment)
      : 'all';
    const rawProv = String(req.body?.provider || 'all');
    const provider = VALID_PROVIDERS.has(rawProv as ProviderId)
      ? (rawProv as ProviderId)
      : 'all';
    const model = String(req.body?.model || 'all');

    const emitted = telemetryStore.generateLiveTick();
    res.json({
      event: emitted.request,
      overview: telemetryStore.getOverview({
        timeRange,
        environment,
        provider,
        model,
      }),
      recentRequests: telemetryStore.requests.slice(0, 60),
      recentTraces: telemetryStore.traces.slice(0, 40),
      recentLogs: telemetryStore.logs.slice(0, 60),
    });
  });

  app.post('/api/telemetry/probe', async (req, res) => {
    const body = req.body || {};
    const validScenarios = new Set([
      'normal',
      'pii_leak',
      'prompt_injection',
      'timeout_spike',
      'traffic_burst',
    ]);
    const scenario = validScenarios.has(body.scenario) ? body.scenario : 'normal';
    const provider = VALID_PROVIDERS.has(body.provider) ? (body.provider as ProviderId) : 'openai';
    const model = isNonEmptyString(body.model, 80) ? body.model.trim() : undefined;
    const prompt = isNonEmptyString(body.prompt, 1500) ? body.prompt.trim() : undefined;

    try {
      const result = await telemetryStore.runLiveProbe({
        prompt,
        provider,
        model,
        scenario,
      });
      res.status(201).json(result);
    } catch {
      res.status(500).json({ error: 'Live probe execution failed.' });
    }
  });

  // =========================================================================
  // REQUESTS MONITORING
  // =========================================================================
  app.get('/api/requests', (req, res) => {
    const provider = String(req.query.provider || 'all');
    const model = String(req.query.model || 'all');
    const status = String(req.query.status || 'all');
    const environment = String(req.query.environment || 'all');
    const search = String(req.query.search || '').trim().toLowerCase();
    const minLatency = Number(req.query.minLatencyMs || 0);

    const items = telemetryStore.requests.filter((r) => {
      if (provider !== 'all' && r.provider !== provider) return false;
      if (model !== 'all' && r.model !== model) return false;
      if (status !== 'all' && r.status !== status) return false;
      if (environment !== 'all' && r.environment !== environment) return false;
      if (Number.isFinite(minLatency) && minLatency > 0 && r.latencyMs < minLatency) {
        return false;
      }
      if (
        search &&
        !r.id.toLowerCase().includes(search) &&
        !r.traceId.toLowerCase().includes(search) &&
        !r.model.toLowerCase().includes(search) &&
        !r.provider.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

    res.json({
      total: items.length,
      requests: items.slice(0, 200),
    });
  });

  app.get('/api/requests/:id', (req, res) => {
    const record = telemetryStore.requests.find((r) => r.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Request record not found.' });
      return;
    }
    const trace = telemetryStore.traces.find((t) => t.traceId === record.traceId) || null;
    const logs = telemetryStore.logs.filter(
      (l) => l.requestId === record.id || l.traceId === record.traceId
    );
    res.json({ request: record, trace, logs });
  });

  // =========================================================================
  // DISTRIBUTED TRACES (TEMPO-STYLE)
  // =========================================================================
  app.get('/api/traces', (req, res) => {
    const provider = String(req.query.provider || 'all');
    const status = String(req.query.status || 'all');
    const slowOnly = req.query.slowOnly === 'true';
    const search = String(req.query.search || '').trim().toLowerCase();

    const items = telemetryStore.traces.filter((t) => {
      if (provider !== 'all' && t.provider !== provider) return false;
      if (status !== 'all' && t.status !== status) return false;
      if (slowOnly && !t.hasSlowSpan) return false;
      if (
        search &&
        !t.traceId.toLowerCase().includes(search) &&
        !t.requestId.toLowerCase().includes(search) &&
        !t.model.toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

    res.json({
      total: items.length,
      traces: items.slice(0, 120),
    });
  });

  app.get('/api/traces/:traceId', (req, res) => {
    const trace = telemetryStore.traces.find((t) => t.traceId === req.params.traceId);
    if (!trace) {
      res.status(404).json({ error: 'Trace not found.' });
      return;
    }
    const request = telemetryStore.requests.find((r) => r.traceId === trace.traceId) || null;
    const logs = telemetryStore.logs.filter((l) => l.traceId === trace.traceId);
    res.json({ trace, request, logs });
  });

  // =========================================================================
  // STRUCTURED LOGS (LOKI-STYLE)
  // =========================================================================
  app.get('/api/logs', (req, res) => {
    const level = String(req.query.level || 'all') as LogLevel | 'all';
    const provider = String(req.query.provider || 'all');
    const requestId = String(req.query.requestId || '').trim().toLowerCase();
    const traceId = String(req.query.traceId || '').trim().toLowerCase();
    const search = String(req.query.search || '').trim().toLowerCase();

    const items = telemetryStore.logs.filter((l) => {
      if (level !== 'all' && l.level !== level) return false;
      if (provider !== 'all' && l.provider !== provider) return false;
      if (requestId && !(l.requestId || '').toLowerCase().includes(requestId)) return false;
      if (traceId && !(l.traceId || '').toLowerCase().includes(traceId)) return false;
      if (
        search &&
        !l.message.toLowerCase().includes(search) &&
        !l.service.toLowerCase().includes(search) &&
        !l.model.toLowerCase().includes(search) &&
        !(l.requestId || '').toLowerCase().includes(search) &&
        !(l.traceId || '').toLowerCase().includes(search)
      ) {
        return false;
      }
      return true;
    });

    res.json({
      total: items.length,
      logs: items.slice(0, 200),
    });
  });

  // =========================================================================
  // PROVIDERS & MULTI-MODEL MANAGEMENT
  // =========================================================================
  app.get('/api/providers', (_req, res) => {
    const overview = telemetryStore.getOverview({ timeRange: '24h' });
    res.json({
      providers: telemetryStore.providers,
      modelStats: overview.modelComparison,
    });
  });

  app.patch('/api/providers/:id', (req, res) => {
    const id = req.params.id as ProviderId;
    const prov = telemetryStore.providers.find((p) => p.id === id);
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }

    if (typeof req.body.enabled === 'boolean') {
      prov.enabled = req.body.enabled;
    }

    if (typeof req.body.defaultModelId === 'string') {
      const target = prov.models.find((m) => m.id === req.body.defaultModelId);
      if (target) {
        for (const m of prov.models) {
          m.isDefault = m.id === target.id;
        }
      }
    }

    if (typeof req.body.toggleModelId === 'string' && typeof req.body.modelEnabled === 'boolean') {
      const target = prov.models.find((m) => m.id === req.body.toggleModelId);
      if (target) {
        target.enabled = req.body.modelEnabled;
      }
    }

    res.json({ provider: prov });
  });

  app.post('/api/providers/:id/models', (req, res) => {
    const id = req.params.id as ProviderId;
    const prov = telemetryStore.providers.find((p) => p.id === id);
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const { modelId, name, contextWindow, description, inputPer1MUsd, outputPer1MUsd } = req.body || {};
    if (!isNonEmptyString(modelId, 80) || !isNonEmptyString(name, 80)) {
      res.status(400).json({ error: 'Valid modelId and name are required.' });
      return;
    }
    const cleanId = modelId.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '-');
    if (prov.models.some((m) => m.id === cleanId)) {
      res.status(409).json({ error: 'Model ID already exists under this provider.' });
      return;
    }
    const newModel = {
      id: cleanId,
      name: name.trim(),
      provider: id,
      enabled: true,
      isDefault: false,
      contextWindow: isPositiveNumber(Number(contextWindow), 2_000_000)
        ? Number(contextWindow)
        : 128000,
      description: isNonEmptyString(description, 240)
        ? description.trim()
        : 'Custom configured model.',
    };
    prov.models.push(newModel);

    telemetryStore.pricing.push({
      modelId: cleanId,
      provider: id,
      displayName: name.trim(),
      inputPer1MUsd: isPositiveNumber(Number(inputPer1MUsd), 500) ? Number(inputPer1MUsd) : 0,
      outputPer1MUsd: isPositiveNumber(Number(outputPer1MUsd), 500) ? Number(outputPer1MUsd) : 0,
      verified: false,
      notes: 'User-added model pricing estimate.',
    });

    res.status(201).json({ model: newModel, provider: prov });
  });

  app.post('/api/providers/:id/test', async (req, res) => {
    const id = req.params.id as ProviderId;
    const prov = telemetryStore.providers.find((p) => p.id === id);
    if (!prov) {
      res.status(404).json({ error: 'Provider not found.' });
      return;
    }
    const result = await testProviderConnection(id);
    prov.lastTestedAt = new Date().toISOString();
    prov.lastTestMessage = result.message;
    if (!telemetryStore.incidentActive) {
      prov.connectionStatus = result.ok
        ? 'connected'
        : telemetryStore.settings.demoMode && result.status === 'unconfigured'
          ? 'demo_simulated'
          : result.status;
    }
    res.json({ result, provider: prov });
  });

  // =========================================================================
  // MODEL COMPARISON
  // =========================================================================
  app.get('/api/compare/history', (_req, res) => {
    res.json({
      history: telemetryStore.comparisonHistory,
      demoMode: telemetryStore.settings.demoMode,
    });
  });

  app.post('/api/compare/run', async (req, res) => {
    const { prompt, models } = req.body || {};
    if (!isNonEmptyString(prompt, 2000)) {
      res.status(400).json({ error: 'Please provide a prompt between 1 and 2,000 characters.' });
      return;
    }
    if (!Array.isArray(models) || models.length < 2 || models.length > 3) {
      res.status(400).json({ error: 'Select 2 or 3 models to compare.' });
      return;
    }

    const validated: Array<{ provider: ProviderId; model: string }> = [];
    for (const item of models) {
      if (
        !item ||
        !VALID_PROVIDERS.has(item.provider) ||
        !isNonEmptyString(item.model, 80)
      ) {
        res.status(400).json({ error: 'Invalid provider or model selection.' });
        return;
      }
      validated.push({ provider: item.provider, model: item.model.trim() });
    }

    try {
      const run = await telemetryStore.runComparison(prompt, validated);
      res.status(201).json({ run });
    } catch {
      res.status(500).json({ error: 'Comparison run failed unexpectedly.' });
    }
  });

  // =========================================================================
  // ALERTS MANAGEMENT
  // =========================================================================
  app.get('/api/alerts', (_req, res) => {
    res.json({
      rules: telemetryStore.alertRules,
      events: telemetryStore.alertEvents,
    });
  });

  app.post('/api/alerts', (req, res) => {
    const { name, metric, threshold, severity, providerScope, description } = req.body || {};
    if (!isNonEmptyString(name, 120)) {
      res.status(400).json({ error: 'Alert rule name is required.' });
      return;
    }
    if (!VALID_ALERT_METRICS.has(metric)) {
      res.status(400).json({ error: 'Unsupported alert metric type.' });
      return;
    }
    if (!isPositiveNumber(Number(threshold), 10_000_000)) {
      res.status(400).json({ error: 'Threshold must be a valid non-negative number.' });
      return;
    }
    const sev: AlertSeverity = VALID_SEVERITIES.has(severity) ? severity : 'warning';
    const scope: ProviderId | 'all' = VALID_PROVIDERS.has(providerScope) ? providerScope : 'all';

    const unitByMetric: Record<AlertMetricType, string> = {
      avg_latency_ms: 'ms',
      p95_latency_ms: 'ms',
      error_rate_pct: '%',
      tokens_per_hour: 'tokens',
      daily_cost_inr: 'INR',
      provider_unavailable: 'incidents',
    };

    const rule: AlertRule = {
      id: `rule_${Date.now().toString(36)}`,
      name: name.trim(),
      metric,
      condition: 'gt',
      threshold: Number(threshold),
      unit: unitByMetric[metric as AlertMetricType],
      severity: sev,
      providerScope: scope,
      enabled: true,
      description: isNonEmptyString(description, 240)
        ? description.trim()
        : `Trigger ${sev} alert when ${metric} exceeds ${threshold}.`,
      createdAt: new Date().toISOString(),
    };

    telemetryStore.alertRules.unshift(rule);
    res.status(201).json({ rule });
  });

  app.patch('/api/alerts/:id', (req, res) => {
    const rule = telemetryStore.alertRules.find((r) => r.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Alert rule not found.' });
      return;
    }
    if (isNonEmptyString(req.body.name, 120)) rule.name = req.body.name.trim();
    if (isPositiveNumber(Number(req.body.threshold), 10_000_000)) {
      rule.threshold = Number(req.body.threshold);
    }
    if (VALID_SEVERITIES.has(req.body.severity)) rule.severity = req.body.severity;
    if (typeof req.body.enabled === 'boolean') rule.enabled = req.body.enabled;
    if (isNonEmptyString(req.body.description, 240)) {
      rule.description = req.body.description.trim();
    }
    res.json({ rule });
  });

  app.delete('/api/alerts/:id', (req, res) => {
    const idx = telemetryStore.alertRules.findIndex((r) => r.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'Alert rule not found.' });
      return;
    }
    telemetryStore.alertRules.splice(idx, 1);
    res.json({ deleted: true });
  });

  // =========================================================================
  // SETTINGS & PRICING REGISTRY
  // =========================================================================
  app.get('/api/settings', (_req, res) => {
    res.json({
      settings: telemetryStore.settings,
      pricing: telemetryStore.pricing,
    });
  });

  app.put('/api/settings', (req, res) => {
    const body = req.body || {};
    if (isNonEmptyString(body.workspaceName, 80)) {
      telemetryStore.settings.workspaceName = body.workspaceName.trim();
    }
    if (VALID_ENVS.has(body.environment)) {
      telemetryStore.settings.environment = body.environment;
    }
    if (body.currency === 'INR' || body.currency === 'USD') {
      telemetryStore.settings.currency = body.currency;
    }
    if (isPositiveNumber(Number(body.usdToInrRate), 500) && Number(body.usdToInrRate) >= 1) {
      telemetryStore.settings.usdToInrRate = Number(body.usdToInrRate);
      telemetryStore.recalculateCosts();
    }
    if (isNonEmptyString(body.timezone, 60)) {
      telemetryStore.settings.timezone = body.timezone.trim();
    }
    if (typeof body.demoMode === 'boolean') {
      telemetryStore.settings.demoMode = body.demoMode;
    }
    if (isPositiveNumber(Number(body.metricsIntervalSec), 3600) && Number(body.metricsIntervalSec) >= 5) {
      telemetryStore.settings.metricsIntervalSec = Number(body.metricsIntervalSec);
    }
    if (
      typeof body.traceSamplingRate === 'number' &&
      body.traceSamplingRate >= 0.05 &&
      body.traceSamplingRate <= 1
    ) {
      telemetryStore.settings.traceSamplingRate = body.traceSamplingRate;
    }
    if (isPositiveNumber(Number(body.logRetentionDays), 365) && Number(body.logRetentionDays) >= 1) {
      telemetryStore.settings.logRetentionDays = Number(body.logRetentionDays);
    }
    if (typeof body.redactSensitiveLogs === 'boolean') {
      telemetryStore.settings.redactSensitiveLogs = body.redactSensitiveLogs;
    }
    if (typeof body.logPromptsEnabled === 'boolean') {
      telemetryStore.settings.logPromptsEnabled = body.logPromptsEnabled;
    }

    res.json({ settings: telemetryStore.settings });
  });

  app.put('/api/pricing', (req, res) => {
    const { modelId, inputPer1MUsd, outputPer1MUsd, verified, notes } = req.body || {};
    const entry = telemetryStore.pricing.find((p) => p.modelId === modelId);
    if (!entry) {
      res.status(404).json({ error: 'Model pricing entry not found.' });
      return;
    }
    if (isPositiveNumber(Number(inputPer1MUsd), 500)) {
      entry.inputPer1MUsd = Number(inputPer1MUsd);
    }
    if (isPositiveNumber(Number(outputPer1MUsd), 500)) {
      entry.outputPer1MUsd = Number(outputPer1MUsd);
    }
    if (typeof verified === 'boolean') {
      entry.verified = verified;
    }
    if (isNonEmptyString(notes, 180)) {
      entry.notes = notes.trim();
    }

    telemetryStore.recalculateCosts();
    res.json({ pricing: telemetryStore.pricing });
  });

  // =========================================================================
  // DEMO INCIDENT CONTROLS
  // =========================================================================
  app.post('/api/demo/incident', (_req, res) => {
    const result = telemetryStore.simulateIncident();
    res.json({
      incidentActive: true,
      ...result,
    });
  });

  app.post('/api/demo/resolve', (_req, res) => {
    telemetryStore.resolveIncident();
    res.json({ incidentActive: false });
  });

  app.post('/api/demo/failover', (req, res) => {
    const target = req.body?.targetModel === 'gpt-4o-mini' ? 'gpt-4o-mini' : 'llama-3.1';
    const result = telemetryStore.activateAutoFailover(target);
    res.json(result);
  });

  app.post('/api/demo/reset', (_req, res) => {
    telemetryStore.resetDemoData();
    res.json({ reset: true, incidentActive: false });
  });

  app.get('/api/observability/promql-alerts', (_req, res) => {
    const rulesPath = path.resolve(__dirname, 'observability', 'prometheus-alerts.yml');
    if (fs.existsSync(rulesPath)) {
      res.json({ filename: 'observability/prometheus-alerts.yml', yaml: fs.readFileSync(rulesPath, 'utf-8') });
    } else {
      res.status(404).json({ error: 'Prometheus alert rules file not found.' });
    }
  });

  // =========================================================================
  // RELIABILITY & FINOPS COMMAND CENTER (DRIFT CANARY + KILL-SWITCH + AUTO-RCA)
  // =========================================================================
  app.get('/api/reliability/state', (_req, res) => {
    res.json(telemetryStore.getReliabilityState());
  });

  app.post('/api/reliability/canary/deploy', (req, res) => {
    const splitPct = req.body?.splitPct === 100 ? 100 : 50;
    const canary = telemetryStore.deployPromptCanary(splitPct);
    res.json({ canary });
  });

  app.post('/api/reliability/canary/rollback', (_req, res) => {
    const canary = telemetryStore.rollbackPromptCanary();
    res.json({ canary });
  });

  app.put('/api/reliability/finops/policy', (req, res) => {
    const finops = telemetryStore.updateFinOpsPolicy({
      hourlyBudgetCapInr:
        req.body?.hourlyBudgetCapInr !== undefined ? Number(req.body.hourlyBudgetCapInr) : undefined,
      autoDowngradeEnabled:
        typeof req.body?.autoDowngradeEnabled === 'boolean'
          ? req.body.autoDowngradeEnabled
          : undefined,
    });
    res.json({ finops });
  });

  app.post('/api/reliability/finops/runaway', (_req, res) => {
    const finops = telemetryStore.simulateRunawayAgentLoop();
    res.json({ finops });
  });

  app.post('/api/reliability/finops/downgrade', (req, res) => {
    const rawTier = String(req.body?.tier || 'tier2_local_zero_killswitch');
    const tier =
      rawTier === 'nominal' ||
      rawTier === 'tier1_downgraded_mini' ||
      rawTier === 'tier2_local_zero_killswitch'
        ? rawTier
        : 'tier2_local_zero_killswitch';
    const finops = telemetryStore.applyFinOpsDowngrade(tier);
    res.json({ finops });
  });

  app.post('/api/reliability/rca/generate', (_req, res) => {
    const report = telemetryStore.generateRcaReport();
    res.status(201).json({ report });
  });

  // =========================================================================
  // FRONTEND SERVING (Vite dev middleware in dev, dist/ in production)
  // =========================================================================
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd || !fs.existsSync(path.join(distDir, 'index.html'))) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[LLMScope] Server listening on http://localhost:${PORT}`);
    console.log(`[LLMScope] Prometheus metrics exposed at http://localhost:${PORT}/metrics`);
  });
}

startServer();
