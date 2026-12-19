# LLMScope — Multi-Provider AI Observability, Reliability & FinOps Platform

**Monitor. Compare. Diagnose.**

LLMScope is an open-source observability and FinOps workbench for AI-powered applications. It instruments real inference traffic across **OpenAI**, **Groq**, **OpenRouter**, and local **Ollama**, emitting correlated **Prometheus metrics**, **8-span OpenTelemetry traces**, and **secret-redacted structured logs** — alongside a dedicated **Interactive Playground**, **Multi-Model Comparison Workbench**, and a **Telemetry-Grounded AI Incident Investigator**.

---

## Architecture Overview

```
                     ┌──────────────────────────────────────┐
                     │        LLMScope Web UI (React)       │
                     │  Overview · Playground · Models ·    │
                     │  Compare · Requests · Traces · Logs  │
                     │  Alerts · Analytics · Reliability    │
                     └──────────────────┬───────────────────┘
                                        │ REST + SSE (/api/*)
                     ┌──────────────────▼───────────────────┐
                     │   LLMScope API Gateway (Express/TS)  │
                     │  • Rate Limiter & Security Headers   │
                     │  • Secret Redactor & SSRF Guard      │
                     │  • Strict LIVE / DEMO / UNCONFIGURED │
                     └───────┬──────────┬──────────┬────────┘
                             │          │          │
       ┌─────────────────────▼──┐  ┌────▼─────┐  ┌─▼───────────────────────┐
       │   Provider Adapters    │  │ Telemetry│  │  Reliability & FinOps   │
       │  • OpenAI  (REST/SSE)  │  │ Pipeline │  │  • Alert Evaluator      │
       │  • Groq    (REST/SSE)  │  │          │  │  • Prompt Canary Drift  │
       │  • OpenRouter (SSE)    │  │ • /metrics  │  • FinOps Kill-Switch   │
       │  • Ollama  (Local)     │  │ • 8-Span │  │  • AI Incident RCA      │
       └────────────────────────┘  │   OTLP   │  └─────────────────────────┘
                                   │ • Loki   │
                                   └────┬─────┘
                                        │ Optional Local Stack (Docker Compose)
                          ┌─────────────┴──────────────┐
                          │ Prometheus · Loki · Tempo  │
                          │ OTel Collector · Grafana   │
                          └────────────────────────────┘
```

---

## Honest Feature Status Matrix

| Capability | Status | Details |
|---|---|---|
| **OpenAI, Groq, OpenRouter, Ollama Adapters** | **Live (Server-Side)** | Real REST + SSE streaming inference, connectivity probes, live model discovery, timeouts, bounded retries on `429`/`5xx`, normalized error types, `reported` vs `estimated` token usage. |
| **Strict LIVE / DEMO / UNCONFIGURED Isolation** | **Live** | LIVE mode never mixes demo records, suppresses synthetic ticks, and never silently falls back to fake responses when a provider is unconfigured. |
| **Prometheus Metrics (`GET /metrics`)** | **Live** | Real `prom-client` counters, histograms, and gauges with strictly low-cardinality labels (`provider`, `model`, `environment`, `status`, `error_type`). |
| **OpenTelemetry 8-Span Tracing** | **Live (In-Memory + Optional OTLP)** | Real `@opentelemetry/sdk-trace-base` spans exported in-memory and optionally via OTLP HTTP with visible delivery success/failure tracking. |
| **Structured Logging & Secret Redaction** | **Live (In-Memory + Optional Loki)** | JSON logs with automatic redaction of OpenAI/Groq/OpenRouter keys, Bearer tokens, JWTs, credentials, and emails; optional Loki push with delivery stats. |
| **Interactive Streaming Playground** | **Live & Demo** | Live SSE token streaming with real TTFT, latency, token source, cost, guardrail check, and 1-click jump to the 8-span trace waterfall. |
| **AI Incident Investigator** | **Live (with Deterministic Fallback)** | Strictly grounded in sanitized telemetry digest (no raw prompts/secrets). Uses configured live provider or transparently falls back to deterministic telemetry analysis (`mode: 'deterministic_fallback'`). All mutating actions require explicit user approval. |
| **In-App Alert Evaluator & PromQL Rules** | **Live** | Real threshold evaluation (p95 latency, error rate, token spike, daily cost, guardrail violations, provider outage) plus synchronized `observability/prometheus-alerts.yml`. |
| **Prompt Canary & FinOps Kill-Switch** | **Interactive Simulation** | Interactive operational workflows for silent schema drift detection, canary rollback, and budget-cap downgrade tiers. |
| **Persistence** | **In-Memory (Runtime)** | Telemetry ring buffers reside in memory for zero-dependency startup; Prometheus, Loki, and Tempo persist via Docker volumes when using Docker Compose. |

---

## Quick Start (Local Node.js)

### Prerequisites
- Node.js 20+ (or Bun)

### 1. Configure Environment
```bash
cp .env.example .env
```
To run in **Demo Mode** (no API keys required):
```env
DEMO_MODE=true
```
To run in **Live Mode** with one or more real providers:
```env
DEMO_MODE=false
OPENAI_API_KEY=sk-...
GROQ_API_KEY=gsk_...
OPENROUTER_API_KEY=sk-or-v1-...
OLLAMA_BASE_URL=http://127.0.0.1:11434
```
> **Security Note:** Provider API keys are read exclusively from server environment variables (`process.env`). They are never exposed in frontend bundles, `localStorage`, API responses, traces, or logs.

### 2. Install, Test, and Run
```bash
npm install
npm test          # Runs 18 unit & integration tests (node:test + tsx)
npm run lint      # TypeScript strict check (tsc --noEmit)
npm run build     # Production Vite frontend build
npm run dev       # Starts Express + Vite dev server on http://localhost:3000
```

---

## Full Observability Stack (Docker Compose)

Launch LLMScope alongside **OpenTelemetry Collector**, **Prometheus**, **Grafana Loki**, **Grafana Tempo**, and pre-provisioned **Grafana**:

```bash
cp .env.example .env
# Edit GF_ADMIN_PASSWORD in .env before starting
docker compose up --build
```

| Service | Local URL | Purpose |
|---|---|---|
| **LLMScope App & API** | `http://localhost:3000` | Web dashboard, Playground, REST/SSE API, `/metrics` |
| **Grafana** | `http://localhost:3001` | Pre-provisioned LLMScope dashboard (`observability/grafana/dashboards/llmscope-overview.json`) |
| **Prometheus** | `http://localhost:9090` | Scrapes `llmscope:3000/metrics` and evaluates `observability/prometheus-alerts.yml` |
| **Loki** | `http://localhost:3100` | Stores redacted structured JSON logs |
| **Tempo** | `http://localhost:3200` | Stores 8-span OpenTelemetry traces |

---

## Security Controls

- **Server-Side Secrets Only**: Zero API keys in client code, browser storage, or HTTP responses.
- **Automatic Redaction**: Redacts `sk-*`, `gsk_*`, `sk-or-v1-*`, `sk-ant-*`, `Bearer` tokens, JWTs, credential key-value pairs, URL userinfo, and email PII prior to logging or OTLP export.
- **URL Validation / SSRF Protection**: Validates configured `OLLAMA_BASE_URL`, `OTEL_EXPORTER_OTLP_ENDPOINT`, and `LOKI_URL` (HTTP/HTTPS only; blocks cloud metadata IPs such as `169.254.169.254`).
- **Rate Limiting & Payload Caps**: Sliding-window rate limiting with `X-RateLimit-*` headers on inference, streaming, comparison, probe, and AI investigation routes, plus JSON body size caps (`100kb`).
- **Security Headers**: Applies `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy`.

---

## Troubleshooting

- **LIVE mode shows "UNCONFIGURED" or HTTP 503**: Set at least one of `OPENAI_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_API_KEY`, or `OLLAMA_BASE_URL` in `.env` and restart the server, or toggle Demo Mode in the top bar.
- **OTLP or Loki shows `export_degraded`**: Check `Settings → Telemetry Export & Stack Health` to see the exact delivery error count and sanitized last error message (e.g., collector unreachable when Docker Compose is not running).
- **Ollama unreachable from Docker**: Ensure Ollama is listening on `0.0.0.0:11434` and `OLLAMA_BASE_URL=http://host.docker.internal:11434`.

See [`docs/API.md`](./docs/API.md) for full REST, SSE, and Prometheus endpoint documentation.
