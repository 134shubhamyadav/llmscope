# Track 4 — Kickoff & Implementation Playbook (`grafanamumbai/llm-observability-starter`)

Event: **Observability Hackathon 2026 — Grafana & Friends Mumbai (Saturday, 19 Dec 2026)**
Starter repo: `https://github.com/grafanamumbai/llm-observability-starter`

---

## 1. GitHub Setup (Do NOT open PRs to `grafanamumbai/*`)

### A. Push THIS LLMScope repo to your own GitHub
Use the **GitHub** button provided in chat to export/sync LLMScope to your personal GitHub account as your reference/bonus control plane.

### B. Fork & Clone the Official Track 4 Starter Repo at Kickoff
1. Open `https://github.com/grafanamumbai/llm-observability-starter` in browser and click **Fork** → create under your team/personal account.
2. Clone **your fork** (never push to upstream):
   ```bash
   git clone https://github.com/<YOUR_USERNAME>/llm-observability-starter.git
   cd llm-observability-starter
   cp .env.example .env
   ```
3. Boot the offline stack (`LLM_MODE=mock`):
   ```bash
   # If you hit TLS proxy certificate errors during build:
   # DOCKER_BUILDKIT=0 docker compose build
   docker compose up --build -d
   ```
4. Read `PROBLEM_STATEMENT.md` immediately and verify endpoints:
   - Customer Support AI + MCP Docs: `http://localhost:8000/docs`
   - Grafana (`otel-lgtm`): `http://localhost:3000` (`admin` / `admin`)
5. Generate baseline traffic:
   ```bash
   uv run python demo/demo/traffic.py --requests 100 --interval 0.2
   ```

---

## 2. Port These 5 Deliverables Into Your Fork (100-Mark Rubric)

1. **Instrumentation & PII Redaction (20 pts)**
   - Copy `docs/track4-starter-kit/python_otel_snippets.py` into your starter app (adapt imports/module path).
   - Call `setup_telemetry(app)` on FastAPI startup so `FastAPIInstrumentor`, `HTTPXClientInstrumentor`, `PIIRedactingSpanProcessor`, and `PIIRedactingTraceLogFilter` activate.
   - Wrap RAG retrieval in `rag.retrieve` span (`rag.top_k`, `rag.docs_returned`, `rag.top_score`, `rag.collection`), prompt construction in `prompt.build` (`gen_ai.prompt.version`), LLM inference in `gen_ai.chat` (`gen_ai.system`, `gen_ai.request.model`, `gen_ai.usage.*`, `llm.ttft_ms`, `llm.silent_failure`), and MCP HTTP calls in `mcp.tool.call` (`mcp.tool.name`, `mcp.attempt`).

2. **Distributed Tracing & Log Linking (20 pts)**
   - Verify outbound calls from `/agent` → `/mcp/tools/*` pass W3C `traceparent` headers (automatic via `HTTPXClientInstrumentor`, or call `inject_traceparent_headers()`).
   - Ensure logs output JSON with `trace_id` and `span_id`, and confirm Loki datasource has `derivedFields` regex `"trace_id":"([a-f0-9]+)"` linking to Tempo.
   - Test PII prompt with `alice@example.com`, `+91 9876543210`, and `ABCDE1234F` — confirm **only `[REDACTED_EMAIL]`, `[REDACTED_PHONE]`, `[REDACTED_PAN]`** show in Tempo & Loki.

3. **Bounded Metrics, Cost USD/INR & Exemplars (20 pts)**
   - Expose `/metrics` via `render_metrics_response(request.headers.get("accept", ""))` so Prometheus scrapes OpenMetrics **with `trace_id` Exemplars**.
   - Ensure Prometheus runs with `--enable-feature=exemplar-storage` and Grafana's Prometheus datasource sets `exemplarTraceIdDestinations` (`trace_id` → Tempo).
   - Audit `/metrics` to confirm **zero** `user_id`, `session_id`, `prompt`, `trace_id`, or `request_id` labels.

4. **Quality-Aware `tail_sampling` & Unified Alerting (20 pts)**
   - Replace/merge `docker/otel-lgtm/otelcol-config.yaml` with `docs/track4-starter-kit/otelcol-config.yaml`.
   - Import the 4 rules from `observability/prometheus-alerts.yml` (`llmscope_track4_ai_quality_alerts`):
     - `LLMSilentHttp200FailureSpike`
     - `RAGPoorRetrievalQuality`
     - `MCPToolRetryLoop`
     - `LLMPromptV2Regression`

5. **Grafana Dashboards & `mcp-grafana` Live Demo (20 pts)**
   - In Grafana (`http://localhost:3000`, `admin`/`admin`), go to **Administration → Users and access → Service accounts → Add service account** (Viewer/Admin role) → **Add token**.
   - Paste token into `docs/track4-starter-kit/mcp-grafana.json` (in your MCP client config, e.g., Claude Desktop / Cursor / VS Code MCP settings).
   - Test 3 live prompts before judging:
     1. *"Which alerts are currently firing and which `prompt_version` is affected?"*
     2. *"Find the slowest `/agent` trace in Tempo in the last 10 minutes and tell me which MCP tool retried."*
     3. *"Show correlated Loki logs for that `trace_id` and confirm no email, phone, or PAN leaked."*

---

## 3. 2-Minute Judging Table Demo Script

1. **Show healthy baseline**: Point out `v1` vs `v2`, USD/INR cost, bounded labels, and `tail_sampling` cutting healthy trace noise to 20%.
2. **Send PII probe**: Query with fake email + phone + PAN → open Tempo & Loki → show `[REDACTED_*]`.
3. **Inject fault**: Trigger silent HTTP 200 failure / MCP retry loop / `v2` regression → alert fires in Unified Alerting.
4. **Click Exemplar dot** on latency/TTFT chart → jump directly to the single connected Tempo waterfall (`/agent` → `rag.retrieve` → `gen_ai.chat` → `mcp.tool.call` → `/mcp/tools/*`).
5. **Jump to Loki logs** via `trace_id` link and run **`mcp-grafana`** live to summarize root cause.
