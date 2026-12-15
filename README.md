# LLMScope — Multi-Model AI Observability Platform

> **Monitor. Compare. Diagnose.**  
> Built for **Grafana & Friends Mumbai — Track 4: Observability for AI: Monitoring an LLM-Powered Application**.

LLMScope is an open-source, free-tier-friendly observability platform for monitoring multi-model LLM applications across **OpenAI**, **Anthropic**, and local **Ollama** runtimes. It combines a dark developer SaaS interface with genuine **OpenTelemetry**, **Prometheus**, **Grafana Loki**, **Grafana Tempo**, and **Grafana** integration—plus a deterministic **DEMO MODE** that requires zero paid API keys.

---

## Key Capabilities

- **Overview Dashboard**: 6 KPI cards with sparklines + 6 interactive Recharts views (Request Volume, p50/p95/p99 Latency Distribution, Token Consumption, Cost by Provider/Model, Model Performance Comparison, Success vs Failure Donut).
- **Multi-Model Management**: Manage OpenAI, Anthropic, and Ollama models, test live server-side connectivity, toggle models, and register custom models without exposing credentials to the browser.
- **Multi-Model Comparison Workbench**: Dispatch one prompt across 2–3 models, compare latency, tokens, illustrative cost, and observed reliability, and jump directly to each run's OpenTelemetry trace.
- **Request Monitoring**: Searchable, sortable, filterable request explorer with timing breakdowns, token accounting, redacted metadata, and CSV export.
- **Distributed Tracing (Tempo View)**: 5-span waterfall (`User Request → Application Processing → LLM Provider Request → Response Processing → Final Response`) highlighting slow and failed spans with full OTel attributes.
- **Structured Logs (Loki View)**: Correlated `DEBUG`/`INFO`/`WARN`/`ERROR` log stream with automatic secret redaction (`[REDACTED]`) and one-click links to requests and traces.
- **Alert Management**: Configurable alert rules across latency, error rate, token bursts, daily cost thresholds, and provider timeouts with in-app notifications.
- **Cost Analytics**: INR (default) and USD tracking powered by an editable, clearly labeled illustrative Pricing Registry.
- **Hackathon Demo Controls**: One-click **Simulate Incident**, **Resolve Incident**, and **Reset Demo Data** for repeatable live presentations.

---

## Project Structure

```text
├── server.ts                          # Express + Vite server, REST API & /metrics endpoint
├── server/
│   ├── alerts/evaluator.ts            # Alert threshold evaluation engine
│   ├── demo/generator.ts              # Deterministic Mulberry32 DEMO MODE dataset generator
│   ├── observability/
│   │   ├── metrics.ts                 # Prometheus counters & histograms (prom-client)
│   │   ├── tracing.ts                 # OpenTelemetry SDK tracer + OTLP/HTTP exporter
│   │   └── logger.ts                  # Structured redacted logger + optional Loki push
│   ├── pricing/registry.ts            # Configurable illustrative model pricing registry
│   ├── providers/adapters.ts          # Optional OpenAI, Anthropic & Ollama server adapters
│   ├── security/redactor.ts           # API key, Bearer token, password redaction & validation
│   └── store.ts                       # Telemetry state & overview aggregation
├── src/
│   ├── components/                    # Layout shell, Docs modal, Prometheus /metrics modal
│   ├── context/TelemetryContext.tsx   # Frontend telemetry state & API client
│   ├── pages/                         # Overview, Models, Compare, Requests, Traces, Logs, Alerts, Analytics, Settings
│   ├── types/telemetry.ts             # Shared TypeScript telemetry interfaces
│   └── utils/format.ts                # Formatting & CSV export helpers
├── observability/
│   ├── otel-collector-config.yaml     # OpenTelemetry Collector pipeline
│   ├── prometheus.yml                 # Prometheus scrape config for /metrics
│   ├── loki-config.yaml               # Grafana Loki config
│   ├── tempo.yaml                     # Grafana Tempo OTLP trace backend config
│   └── grafana/
│       ├── provisioning/              # Auto-provisioned Prometheus, Loki, Tempo datasources
│       └── dashboards/llmscope-overview.json
├── docker-compose.yml                 # Complete local observability stack
├── Dockerfile
├── docs/API.md                        # REST & Prometheus API reference
└── .env.example
```

---

## Quick Start (Standalone / DEMO MODE — Zero Paid API Keys)

```bash
# 1. Install dependencies
npm install

# 2. Copy environment template (DEMO_MODE=true by default)
cp .env.example .env

# 3. Start full-stack dev server (Frontend + Backend + /metrics on port 3000)
npm run dev
```

Open:
- **LLMScope Dashboard**: `http://localhost:3000`
- **Live Prometheus Metrics**: `http://localhost:3000/metrics`
- **Health & Stack Status**: `http://localhost:3000/api/health`

---

## Enabling Optional Live LLM Providers

Provider credentials are read strictly from server-side environment variables and are **never** sent to frontend code or stored in `localStorage`.

Edit `.env`:
```env
DEMO_MODE=false
OPENAI_API_KEY=sk-...
ANTHROPIC_API_KEY=sk-ant-...
OLLAMA_BASE_URL=http://127.0.0.1:11434
```
Restart the server and click **Test Connection** on the **Models** page to verify live connectivity.

---

## Running the Full Grafana Observability Stack (Docker Compose)

To run LLMScope alongside OpenTelemetry Collector, Prometheus, Loki, Tempo, and Grafana locally:

```bash
docker compose up -d --build
```

### Accessing Services
| Service | URL | Notes |
| --- | --- | --- |
| **LLMScope App & API** | `http://localhost:3000` | Web UI + REST API |
| **Prometheus Metrics** | `http://localhost:3000/metrics` | Scraped every 10s by Prometheus |
| **Prometheus UI** | `http://localhost:9090` | Query `llm_requests_total`, `llm_request_duration_seconds_bucket` |
| **Grafana** | `http://localhost:3001` | Login: `admin` / `admin` (Dashboard auto-provisioned under **LLMScope**) |
| **Loki** | `http://localhost:3100` | Structured redacted logs |
| **Tempo** | `http://localhost:3200` | OTLP distributed traces |

### Verifying End-to-End Observability
1. **Verify Metrics**: Open `http://localhost:9090` and query `sum by (provider, model) (llm_requests_total)` or `histogram_quantile(0.95, sum by (le) (rate(llm_request_duration_seconds_bucket[5m])))`.
2. **Trigger an Incident**: Click **Simulate Incident** in LLMScope's top bar to generate 504 timeouts, latency spikes, ERROR logs, and failed OTel spans.
3. **Verify Logs in Grafana**: Open Grafana Explore → **Loki** → `{service=~"llmscope.*"}` and click any derived `TraceID` link.
4. **Verify Traces in Grafana**: Open Grafana Explore → **Tempo** → search service `llmscope-backend` to inspect the 5-span waterfall.

---

## Security Practices

- API keys and provider endpoints live exclusively in server-side `process.env`.
- Outbound structured logs automatically redact API keys, Bearer tokens, Authorization headers, and passwords.
- Prompts are summarized/omitted by default (`logPromptsEnabled: false`) to avoid leaking sensitive payloads into logs.
- All external provider calls enforce timeouts (`AbortSignal.timeout`), HTTP 429 rate-limit handling, and safe error responses.
- See [docs/API.md](./docs/API.md) for full endpoint details.
