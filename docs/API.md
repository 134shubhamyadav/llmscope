# LLMScope REST & Telemetry API Documentation

Base URL (local development): `http://localhost:3000`

## Observability Endpoints

### `GET /metrics`
Returns Prometheus exposition format text (`text/plain; version=0.0.4`) containing low-cardinality LLM metrics:
- `llm_requests_total{provider,model,status,environment,mode}`
- `llm_request_duration_seconds_bucket{provider,model,environment,mode,le}`
- `llm_input_tokens_total{provider,model,environment,mode}`
- `llm_output_tokens_total{provider,model,environment,mode}`
- `llm_estimated_cost_total{provider,model,currency,environment,mode}`
- `llm_request_errors_total{provider,model,error_type,environment,mode}`

> **Cardinality Note:** Unique `request_id`, `user_id`, and `trace_id` values are never added as Prometheus labels. They are recorded in OpenTelemetry traces and Loki structured logs instead.

### `GET /api/health`
Returns runtime uptime, DEMO MODE state, incident state, and honest availability status for Prometheus, OpenTelemetry OTLP export, Loki, Tempo, and Grafana.

---

## Dashboard & Telemetry Endpoints

### `GET /api/telemetry/overview`
Query parameters:
- `timeRange`: `15m` | `1h` | `6h` | `24h` | `7d` (default `24h`)
- `environment`: `all` | `development` | `staging` | `production`
- `provider`: `all` | `openai` | `anthropic` | `ollama`
- `model`: `all` | model ID (e.g. `gpt-4o`, `claude-3-5-sonnet`, `llama-3.1`)

Returns KPI cards, sparkline arrays, time-series buckets (volume, latency p50/p95/p99, tokens, cost), model comparison aggregates, and success/failure counts.

### `GET /api/requests`
Query parameters: `provider`, `model`, `status` (`success`/`error`), `environment`, `search`, `minLatencyMs`.

### `GET /api/requests/:id`
Returns a single request record along with its associated distributed `trace` and correlated `logs`.

### `GET /api/traces`
Query parameters: `provider`, `status` (`OK`/`ERROR`), `slowOnly` (`true`/`false`), `search`.

### `GET /api/traces/:traceId`
Returns the full 5-span waterfall trace (`User Request` -> `Application Processing` -> `LLM Provider Request` -> `Response Processing` -> `Final Response`), associated request, and correlated logs.

### `GET /api/logs`
Query parameters: `level` (`DEBUG`/`INFO`/`WARN`/`ERROR`), `provider`, `requestId`, `traceId`, `search`. All logs pass through server-side secret redaction.

---

## Providers & Multi-Model Comparison

### `GET /api/providers`
Returns configured providers (`openai`, `anthropic`, `ollama`), honest server-side env credential status (never exposing key values), and per-model statistics.

### `PATCH /api/providers/:id`
Enable/disable a provider, toggle a model, or set a default model.

### `POST /api/providers/:id/models`
Register a custom model under an existing provider.

### `POST /api/providers/:id/test`
Tests live connectivity against the provider API using server-side environment variables (or local Ollama daemon).

### `GET /api/compare/history`
Returns recent multi-model comparison runs.

### `POST /api/compare/run`
Body:
```json
{
  "prompt": "Explain how distributed tracing works in microservices.",
  "models": [
    { "provider": "openai", "model": "gpt-4o" },
    { "provider": "anthropic", "model": "claude-3-5-sonnet" },
    { "provider": "ollama", "model": "llama-3.1" }
  ]
}
```
Runs live inference when configured and `DEMO_MODE=false`, or deterministic clearly-labeled simulation in DEMO MODE. Emits real Prometheus metrics, OpenTelemetry traces, and structured logs for every model run.

---

## Alerts, Settings & Demo Controls

- `GET /api/alerts` — List alert rules and alert event history.
- `POST /api/alerts` — Create an alert rule (`avg_latency_ms`, `p95_latency_ms`, `error_rate_pct`, `tokens_per_hour`, `daily_cost_inr`, `provider_unavailable`).
- `PATCH /api/alerts/:id` — Edit or enable/disable an alert rule.
- `DELETE /api/alerts/:id` — Remove an alert rule.
- `GET /api/settings` & `PUT /api/settings` — Read/update workspace preferences, telemetry settings, and redaction controls.
- `PUT /api/pricing` — Update per-1M token pricing rates in the configurable pricing registry.
- `POST /api/demo/incident` — Trigger controlled incident simulation (latency spike, 504 timeouts, failed trace span, ERROR logs, firing alerts).
- `POST /api/demo/resolve` — Resolve simulated incident and transition firing alerts to `resolved`.
- `POST /api/demo/reset` — Reset deterministic DEMO MODE telemetry baseline.
