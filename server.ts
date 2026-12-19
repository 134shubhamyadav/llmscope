import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type Express } from 'express';
import { createServer as createViteServer } from 'vite';
import type {
  AlertMetricType,
  AlertRule,
  AlertSeverity,
  Environment,
  ProviderId,
  TimeRange,
} from './src/types/telemetry.js';
import { TelemetryStore } from './server/store.js';
import { renderPrometheusMetrics } from './server/observability/metrics.js';
import {
  createRateLimiter,
  securityHeadersMiddleware,
  toSafeErrorMessage,
} from './server/security/middleware.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const VALID_PROVIDERS: ProviderId[] = ['openai', 'groq', 'openrouter', 'ollama'];

function isValidProvider(val: unknown): val is ProviderId {
  return typeof val === 'string' && VALID_PROVIDERS.includes(val as ProviderId);
}

export function createApiApp(customStore?: TelemetryStore): { app: Express; store: TelemetryStore } {
  const app = express();
  const store = customStore || new TelemetryStore();

  app.disable('x-powered-by');
  app.use(securityHeadersMiddleware);
  app.use(express.json({ limit: '512kb' }));

  const inferenceLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 45,
    keyPrefix: 'inference',
  });

  const apiReadLimiter = createRateLimiter({
    windowMs: 60_000,
    maxRequests: 300,
    keyPrefix: 'api_read',
  });

  app.use('/api', apiReadLimiter);

  // Prometheus scrape endpoint
  app.get('/metrics', async (_req, res) => {
    try {
      const output = await renderPrometheusMetrics();
      res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
      res.send(output);
    } catch (err) {
      res.status(500).send(`# Failed to render metrics: ${toSafeErrorMessage(err)}`);
    }
  });

  app.get('/api/health', (_req, res) => {
    res.json(store.getHealth());
  });

  app.get('/api/overview', (req, res) => {
    const range = (req.query.range as TimeRange) || '24h';
    const environment = (req.query.environment as Environment | 'all') || 'all';
    const provider = (req.query.provider as ProviderId | 'all') || 'all';
    const model = (req.query.model as string | 'all') || 'all';
    res.json(store.getOverview({ range, environment, provider, model }));
  });

  // Live or Demo Inference (non-streaming)
  app.post('/api/inference', inferenceLimiter, async (req, res) => {
    const { provider, model, prompt, systemPrompt, maxTokens, temperature } = req.body as {
      provider?: ProviderId;
      model?: string;
      prompt?: string;
      systemPrompt?: string;
      maxTokens?: number;
      temperature?: number;
    };

    if (!isValidProvider(provider)) {
      res.status(400).json({ error: `Invalid provider. Must be one of: ${VALID_PROVIDERS.join(', ')}` });
      return;
    }
    if (!model || typeof model !== 'string' || model.trim().length === 0 || model.length > 120) {
      res.status(400).json({ error: 'Model ID is required (max 120 characters).' });
      return;
    }
    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0) {
      res.status(400).json({ error: 'Prompt text is required.' });
      return;
    }
    if (prompt.length > 16_000) {
      res.status(400).json({ error: 'Prompt exceeds maximum length (16,000 characters).' });
      return;
    }

    try {
      const result = await store.executeInference({
        provider,
        model: model.trim(),
        prompt: prompt.trim(),
        systemPrompt: typeof systemPrompt === 'string' ? systemPrompt.slice(0, 4000) : undefined,
        maxTokens:
          typeof maxTokens === 'number' ? Math.min(2048, Math.max(16, Math.round(maxTokens))) : 512,
        temperature:
          typeof temperature === 'number' ? Math.min(2, Math.max(0, temperature)) : 0.3,
      });

      const statusCode = result.request.status === 'error' ? result.request.httpStatus || 502 : 200;
      res.status(statusCode).json({
        request: result.request,
        trace: result.trace,
        responseText: result.responseText,
      });
    } catch (err) {
      res.status(500).json({ error: toSafeErrorMessage(err) });
    }
  });

  // Live or Demo Streaming Inference (Server-Sent Events)
  app.post('/api/inference/stream', inferenceLimiter, async (req, res) => {
    const { provider, model, prompt, systemPrompt, maxTokens, temperature } = req.body as {
      provider?: ProviderId;
      model?: string;
      prompt?: string;
      systemPrompt?: string;
      maxTokens?: number;
      temperature?: number;
    };

    if (!isValidProvider(provider)) {
      res.status(400).json({ error: `Invalid provider. Must be one of: ${VALID_PROVIDERS.join(', ')}` });
      return;
    }
    if (!model || typeof model !== 'string' || model.trim().length === 0) {
      res.status(400).json({ error: 'Model ID is required.' });
      return;
    }
    if (!prompt || typeof prompt !== 'string' || prompt.trim().length === 0 || prompt.length > 16_000) {
      res.status(400).json({ error: 'Prompt text is required (1–16,000 characters).' });
      return;
    }

    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    try {
      const result = await store.executeStreamingInference(
        {
          provider,
          model: model.trim(),
          prompt: prompt.trim(),
          systemPrompt: typeof systemPrompt === 'string' ? systemPrompt.slice(0, 4000) : undefined,
          maxTokens:
            typeof maxTokens === 'number' ? Math.min(2048, Math.max(16, Math.round(maxTokens))) : 512,
          temperature:
            typeof temperature === 'number' ? Math.min(2, Math.max(0, temperature)) : 0.3,
        },
        {
          onChunk: (delta) => writeEvent('chunk', { delta }),
        }
      );

      writeEvent('done', {
        request: result.request,
        trace: result.trace,
        responseText: result.responseText,
      });
      res.end();
    } catch (err) {
      writeEvent('error', { error: toSafeErrorMessage(err) });
      res.end();
    }
  });

  // Providers & Models
  app.get('/api/providers', (_req, res) => {
    res.json({
      demoMode: store.settings.demoMode,
      dataState: store.getDataState(),
      providers: store.providers,
      pricing: store.pricing.list(),
    });
  });

  app.post('/api/providers/:id/test', inferenceLimiter, async (req, res) => {
    const id = req.params.id;
    if (!isValidProvider(id)) {
      res.status(404).json({ error: 'Unknown provider' });
      return;
    }
    const result = await store.testProvider(id);
    res.json({ result, providers: store.providers });
  });

  app.get('/api/providers/:id/discover', inferenceLimiter, async (req, res) => {
    const id = req.params.id;
    if (!isValidProvider(id)) {
      res.status(404).json({ error: 'Unknown provider' });
      return;
    }
    const discovery = await store.discoverModels(id);
    res.json({ ...discovery, providers: store.providers });
  });

  app.patch('/api/providers/:id', (req, res) => {
    const id = req.params.id;
    const provider = store.providers.find((p) => p.id === id);
    if (!provider) {
      res.status(404).json({ error: 'Provider not found' });
      return;
    }
    if (typeof req.body.enabled === 'boolean') {
      provider.enabled = req.body.enabled;
    }
    if (Array.isArray(req.body.models)) {
      provider.models = req.body.models;
    }
    res.json({ provider, providers: store.providers });
  });

  app.patch('/api/pricing', (req, res) => {
    const { modelId, inputPer1MUsd, outputPer1MUsd, verified, notes, provider } = req.body;
    if (!modelId || typeof modelId !== 'string') {
      res.status(400).json({ error: 'modelId is required' });
      return;
    }
    const updated = store.pricing.upsert({
      modelId: modelId.trim(),
      provider: isValidProvider(provider) ? provider : undefined,
      inputPer1MUsd: Number(inputPer1MUsd),
      outputPer1MUsd: Number(outputPer1MUsd),
      verified: typeof verified === 'boolean' ? verified : true,
      notes: typeof notes === 'string' ? notes.slice(0, 200) : undefined,
    });
    for (const r of store.requests) {
      if (r.model === modelId) {
        const c = store.pricing.calculateCost(
          r.model,
          r.inputTokens,
          r.outputTokens,
          store.settings.usdToInrRate,
          r.provider
        );
        r.estimatedCostUsd = c.usd;
        r.estimatedCostInr = c.inr;
      }
    }
    res.json({ updated, pricing: store.pricing.list() });
  });

  // Model Comparison
  app.get('/api/compare/history', (_req, res) => {
    res.json({ history: store.comparisonHistory });
  });

  app.post('/api/compare/run', inferenceLimiter, async (req, res) => {
    const { prompt, models } = req.body as {
      prompt?: string;
      models?: Array<{ provider: ProviderId; model: string }>;
    };
    if (!prompt || typeof prompt !== 'string' || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt is required' });
      return;
    }
    if (!Array.isArray(models) || models.length < 2 || models.length > 3) {
      res.status(400).json({ error: 'Select 2 or 3 models to compare' });
      return;
    }
    if (!models.every((m) => isValidProvider(m.provider) && typeof m.model === 'string' && m.model.trim())) {
      res.status(400).json({ error: 'All selected models must specify a valid provider and model ID' });
      return;
    }
    try {
      const run = await store.runComparison({ prompt: prompt.trim(), models });
      res.json({ run, history: store.comparisonHistory });
    } catch (err) {
      res.status(500).json({ error: toSafeErrorMessage(err) });
    }
  });

  // Requests Explorer (with pagination)
  app.get('/api/requests', (req, res) => {
    const limit = Number(req.query.limit) || 120;
    const offset = Number(req.query.offset) || 0;
    res.json(store.getRequestsFiltered(limit, offset));
  });

  app.get('/api/requests/:id', (req, res) => {
    const item = store.requests.find((r) => r.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Request not found' });
      return;
    }
    const relatedTrace = store.traces.find((t) => t.traceId === item.traceId) || null;
    const relatedLogs = store.logs.filter(
      (l) => l.requestId === item.id || l.traceId === item.traceId
    );
    res.json({ request: item, trace: relatedTrace, logs: relatedLogs });
  });

  // Distributed Traces
  app.get('/api/traces', (req, res) => {
    const limit = Number(req.query.limit) || 120;
    const traces = store.getTracesFiltered(limit);
    res.json({ total: traces.length, traces });
  });

  app.get('/api/traces/:traceId', (req, res) => {
    const trace = store.traces.find((t) => t.traceId === req.params.traceId);
    if (!trace) {
      res.status(404).json({ error: 'Trace not found' });
      return;
    }
    res.json({ trace });
  });

  // Structured Logs (with pagination)
  app.get('/api/logs', (req, res) => {
    const limit = Number(req.query.limit) || 150;
    const offset = Number(req.query.offset) || 0;
    res.json(store.getLogsFiltered(limit, offset));
  });

  // Alerts CRUD + History
  app.get('/api/alerts', (_req, res) => {
    res.json({
      rules: store.alertRules,
      events: store.alertEvents,
      deliveryChannel: 'in_app_only',
    });
  });

  app.post('/api/alerts', (req, res) => {
    const { name, metric, threshold, severity, providerScope, description } = req.body as {
      name?: string;
      metric?: AlertMetricType;
      threshold?: number;
      severity?: AlertSeverity;
      providerScope?: ProviderId | 'all';
      description?: string;
    };
    if (!name || !metric || typeof Number(threshold) !== 'number' || Number.isNaN(Number(threshold))) {
      res.status(400).json({ error: 'name, metric, and numeric threshold are required' });
      return;
    }
    const unitMap: Record<AlertMetricType, string> = {
      avg_latency_ms: 'ms',
      p95_latency_ms: 'ms',
      error_rate_pct: '%',
      tokens_per_hour: 'tokens',
      daily_cost_inr: 'INR',
      provider_unavailable: 'incidents',
      guardrail_violation_rate_pct: '%',
    };
    const rule: AlertRule = {
      id: `rule_${crypto.randomBytes(4).toString('hex')}`,
      name: name.trim().slice(0, 80),
      metric,
      condition: 'gt',
      threshold: Number(threshold),
      unit: unitMap[metric] || '',
      severity: severity || 'warning',
      providerScope:
        providerScope === 'all' || isValidProvider(providerScope) ? providerScope : 'all',
      enabled: true,
      description: (description || `Triggers when ${metric} exceeds ${threshold}`).slice(0, 240),
      createdAt: new Date().toISOString(),
    };
    store.alertRules.unshift(rule);
    store.recomputeAlerts();
    res.status(201).json({ rule, rules: store.alertRules, events: store.alertEvents });
  });

  app.patch('/api/alerts/:id', (req, res) => {
    const rule = store.alertRules.find((r) => r.id === req.params.id);
    if (!rule) {
      res.status(404).json({ error: 'Alert rule not found' });
      return;
    }
    if (typeof req.body.name === 'string') rule.name = req.body.name.trim().slice(0, 80);
    if (typeof req.body.threshold === 'number' && !Number.isNaN(req.body.threshold)) {
      rule.threshold = req.body.threshold;
    }
    if (typeof req.body.severity === 'string') rule.severity = req.body.severity;
    if (typeof req.body.enabled === 'boolean') rule.enabled = req.body.enabled;
    if (typeof req.body.description === 'string') {
      rule.description = req.body.description.slice(0, 240);
    }
    store.recomputeAlerts();
    res.json({ rule, rules: store.alertRules, events: store.alertEvents });
  });

  app.delete('/api/alerts/:id', (req, res) => {
    const before = store.alertRules.length;
    store.alertRules = store.alertRules.filter((r) => r.id !== req.params.id);
    if (store.alertRules.length === before) {
      res.status(404).json({ error: 'Alert rule not found' });
      return;
    }
    store.recomputeAlerts();
    res.json({ rules: store.alertRules, events: store.alertEvents });
  });

  // Incident & Failover Simulation
  app.post('/api/incidents/simulate', (_req, res) => {
    const result = store.triggerIncident();
    res.json(result);
  });

  app.post('/api/incidents/failover', (req, res) => {
    const target = isValidProvider(req.body?.targetProvider) ? req.body.targetProvider : 'ollama';
    const result = store.activateFailover(target);
    res.json(result);
  });

  app.post('/api/incidents/reset', (_req, res) => {
    const result = store.resetIncident();
    res.json(result);
  });

  // AI-Powered Incident Investigation
  app.post('/api/incidents/investigate', inferenceLimiter, async (req, res) => {
    const { preferredProvider, preferredModel, focusQuestion } = (req.body || {}) as {
      preferredProvider?: ProviderId;
      preferredModel?: string;
      focusQuestion?: string;
    };
    try {
      const report = await store.investigateIncidentWithAI({
        preferredProvider: isValidProvider(preferredProvider) ? preferredProvider : undefined,
        preferredModel: typeof preferredModel === 'string' ? preferredModel.slice(0, 100) : undefined,
        focusQuestion: typeof focusQuestion === 'string' ? focusQuestion.slice(0, 500) : undefined,
      });
      res.json({ report });
    } catch (err) {
      res.status(500).json({ error: toSafeErrorMessage(err) });
    }
  });

  // Demo Stream Tick (no-op in LIVE mode!)
  app.post('/api/telemetry/live-tick', (_req, res) => {
    const result = store.emitLiveTick();
    if (!result) {
      res.json({ skipped: true, reason: 'Synthetic demo ticks are disabled in LIVE mode.' });
      return;
    }
    res.json(result);
  });

  app.post('/api/telemetry/probe', inferenceLimiter, async (req, res) => {
    try {
      const { prompt, provider, model, scenario } = req.body as {
        prompt?: string;
        provider?: ProviderId;
        model?: string;
        scenario?: 'normal' | 'pii_leak' | 'prompt_injection' | 'timeout_spike' | 'traffic_burst';
      };
      const result = await store.runLiveProbe({
        prompt,
        provider: isValidProvider(provider) ? provider : 'openai',
        model,
        scenario,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: toSafeErrorMessage(err) });
    }
  });

  // Reliability Engine: Prompt Canary, FinOps Kill-Switch, Deterministic Auto-RCA
  app.get('/api/reliability/dashboard', (_req, res) => {
    res.json(store.getReliabilityDashboard());
  });

  app.post('/api/reliability/canary/drift', (_req, res) => {
    const canary = store.reliability.triggerSilentPromptDrift();
    res.json({ canary });
  });

  app.post('/api/reliability/canary/rollback', (_req, res) => {
    const canary = store.reliability.rollbackCanaryToStable();
    res.json({ canary });
  });

  app.post('/api/reliability/canary/promote', (_req, res) => {
    const canary = store.reliability.promoteCanary();
    res.json({ canary });
  });

  app.patch('/api/reliability/finops/policy', (req, res) => {
    const { hourlyBudgetCapInr, autoDowngradeEnabled } = req.body || {};
    const finops = store.reliability.updateFinOpsPolicy({
      hourlyBudgetCapInr:
        typeof hourlyBudgetCapInr === 'number' ? hourlyBudgetCapInr : undefined,
      autoDowngradeEnabled:
        typeof autoDowngradeEnabled === 'boolean' ? autoDowngradeEnabled : undefined,
    });
    res.json({ finops });
  });

  app.post('/api/reliability/finops/runaway', (_req, res) => {
    const finops = store.reliability.triggerRunawayAgentLoop();
    res.json({ finops });
  });

  app.post('/api/reliability/finops/reset', (_req, res) => {
    const finops = store.reliability.resetFinOpsKillSwitch();
    res.json({ finops });
  });

  app.post('/api/reliability/rca/generate', (_req, res) => {
    const report = store.generateRcaReport();
    res.json({ report });
  });

  // Prometheus PromQL alert rules viewer
  app.get('/api/observability/promql-alerts', (_req, res) => {
    const alertPath = path.resolve(__dirname, 'observability', 'prometheus-alerts.yml');
    try {
      const yaml = fs.readFileSync(alertPath, 'utf-8');
      res.json({ path: 'observability/prometheus-alerts.yml', yaml });
    } catch {
      res.status(404).json({ error: 'prometheus-alerts.yml not found' });
    }
  });

  // Workspace Settings
  app.get('/api/settings', (_req, res) => {
    res.json({ settings: store.settings });
  });

  app.patch('/api/settings', (req, res) => {
    const updated = store.updateSettings(req.body || {});
    res.json({ settings: updated });
  });

  return { app, store };
}

async function startServer() {
  const { app } = createApiApp();
  const PORT = Number(process.env.PORT) || 3000;

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[LLMScope] Server listening on http://localhost:${PORT}`);
    console.log(`[LLMScope] Prometheus metrics available at http://localhost:${PORT}/metrics`);
  });
}

// Only start listening when executed directly as entrypoint (allows unit/integration tests to import createApiApp cleanly)
const isDirectRun =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  startServer();
}
