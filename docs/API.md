# LLMScope API Reference

All API endpoints are served by the Express backend (`server.ts`) on port `3000` (default).

---

## Security & Rate-Limiting Headers

- Every response includes `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.
- Inference, streaming, provider test/discovery, comparison, probe, and AI investigation routes enforce sliding-window rate limiting and return `X-RateLimit-Limit`, `X-RateLimit-Remaining`, and `X-RateLimit-Reset` headers (HTTP `429` when exceeded).

---

## Health & Prometheus Metrics

### `GET /api/health`
Returns server status, active `dataState` (`'live' | 'demo' | 'unconfigured'`), configured live providers, and real-time delivery stats (`exportedCount`, `failedCount`, `lastError`, `lastSuccessAt`) for OpenTelemetry OTLP and Loki exporters.

### `GET /metrics`
Returns Prometheus exposition text (`text/plain; version=0.0.4`) with strictly low-cardinality labels:
- `llm_requests_total{provider,model,environment,status}`
- `llm_request_duration_seconds` (histogram)
- `llm_tokens_total{provider,model,type}` (`input` | `output`)
- `llm_estimated_cost_usd_total{provider,model}`
- `llm_errors_total{provider,model,error_type}`
- `llm_request_retries_total{provider,model,reason}`
- `llm_rate_limits_total{provider,model}`
- `llm_timeouts_total{provider,model}`
- `llm_time_to_first_token_seconds` (histogram)
- `llm_tokens_per_second` (histogram)
- `llm_guardrail_violations_total{provider,model,check_type}`
- `llm_failover_reroutes_total{from_provider,to_provider}`
- `llm_wasted_tokens_total{provider,model}`
- `llm_budget_utilization_ratio` (gauge)
- `llm_active_alerts` (gauge)
- `llm_provider_health{provider}` (gauge)

---

## Live & Demo Inference

### `POST /api/inference`
Executes a non-streaming inference call against `openai`, `groq`, `openrouter`, or `ollama` (or deterministic simulation in Demo Mode). In LIVE mode, unconfigured providers return HTTP `503` with `errorType: "unconfigured"` (never silently falls back to demo).

**Request Body:**
```json
{
  "provider": "groq",
  "model": "llama-3.3-70b-versatile",
  "prompt": "Explain p95 vs p99 latency in LLM gateways.",
  "systemPrompt": "Be concise.",
  "maxTokens": 512,
  "temperature": 0.3
}
```
**Response (`200 OK`):** `{ request, trace, responseText }` (includes 8-span OpenTelemetry `trace` and `usageSource: "reported" | "estimated"`).

### `POST /api/inference/stream`
Executes a Server-Sent Events (`text/event-stream`) streaming inference call with real Time-to-First-Token (`TTFT`) measurement.
- `event: chunk` → `{"delta": "..."}`
- `event: done` → `{"request": {...}, "trace": {...}, "responseText": "..."}`
- `event: error` → `{"error": "..."}`

---

## Providers, Discovery & Pricing

### `GET /api/providers`
Lists all providers (`openai`, `groq`, `openrouter`, `ollama`), connection status, models, and the configurable pricing registry.

### `POST /api/providers/:id/test`
Runs a live server-side connectivity check against the provider API using configured `process.env` credentials.

### `GET /api/providers/:id/discover`
Queries the provider's live model catalog (`/models` for OpenAI/Groq/OpenRouter, `/api/tags` for Ollama) and merges discovered models into the provider catalog.

### `PATCH /api/providers/:id`
Updates provider `enabled` toggle or model configuration.

### `PATCH /api/pricing`
Updates USD per-1M input/output token pricing for any model and recalculates request cost estimates immediately.

---

## Telemetry Explorers

### `GET /api/overview?range=24h&env=all`
Returns KPI aggregates, time-series buckets, AI SLIs (TTFT, tok/s, guardrail pass rate, wasted tokens), provider breakdown, and active incident/failover state strictly filtered to the active `demoMode` source.

### `GET /api/requests?limit=120&offset=0`
Returns paginated request telemetry (`{ total, limit, offset, requests }`).

### `GET /api/requests/:id`
Returns full request record plus correlated 8-span trace and structured logs.

### `GET /api/traces?limit=120` & `GET /api/traces/:traceId`
Returns indexed 8-span OpenTelemetry trace trees.

### `GET /api/logs?limit=200&offset=0`
Returns paginated, secret-redacted structured JSON log entries (`{ total, limit, offset, logs }`).

---

## Model Comparison

### `GET /api/compare/history`
Returns past multi-model comparison runs.

### `POST /api/compare/run`
Dispatches a single prompt across 2–3 models and records correlated traces, metrics, and operational comparison rankings.

---

## Alerts, Incidents & AI Investigation

### `GET /api/alerts`, `POST /api/alerts`, `PATCH /api/alerts/:id`, `DELETE /api/alerts/:id`
CRUD management for in-app alert rules (including `p95_latency_ms`, `avg_latency_ms`, `error_rate_pct`, `tokens_per_hour`, `daily_cost_inr`, `guardrail_violation_rate_pct`, and `provider_unavailable`).

### `GET /api/observability/promql-alerts`
Returns the raw `observability/prometheus-alerts.yml` YAML file.

### `POST /api/incidents/simulate` | `POST /api/incidents/failover` | `POST /api/incidents/reset`
Triggers simulated provider timeout bursts (Demo Mode), engages circuit-breaker failover, or resolves active incidents.

### `POST /api/incidents/investigate`
Runs telemetry-grounded incident investigation using a sanitized digest of recent errors, traces, logs, and alerts. Uses a configured live provider (`mode: "ai_live"`) or falls back transparently to deterministic analysis (`mode: "deterministic_fallback"`). Every mutating action is marked `requiresApproval: true`.

---

## Reliability & Settings

### `GET /api/reliability/dashboard`
Returns Prompt Canary, FinOps Kill-Switch, latest deterministic RCA, and latest AI Investigation report.

### `POST /api/reliability/canary/drift` | `rollback` | `promote`
Interactive Prompt Canary workflow endpoints.

### `PATCH /api/reliability/finops/policy` | `POST /api/reliability/finops/runaway` | `reset`
FinOps budget cap and runaway loop simulation controls.

### `GET /api/settings` & `PATCH /api/settings`
Reads or updates workspace settings (`demoMode`, `currency`, `usdToInrRate`, `environment`, `redactSensitiveLogs`, `logPromptsEnabled`).
