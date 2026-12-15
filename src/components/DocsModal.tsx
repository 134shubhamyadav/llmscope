import { X, Terminal, Layers, ShieldCheck, ExternalLink } from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';

export function DocsModal() {
  const { docsOpen, setDocsOpen, setMetricsModalOpen } = useTelemetry();

  if (!docsOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-3xl max-h-[86vh] overflow-y-auto bg-[#151C2C] border border-[#263247] rounded-lg shadow-2xl">
        <div className="sticky top-0 flex items-center justify-between px-6 py-4 bg-[#111827] border-b border-[#263247]">
          <div>
            <h2 className="text-base font-semibold text-white">
              LLMScope Observability Architecture & Local Setup
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              OpenTelemetry · Prometheus · Grafana Loki · Grafana Tempo · Docker Compose
            </p>
          </div>
          <button
            onClick={() => setDocsOpen(false)}
            className="p-2 text-slate-400 hover:text-white hover:bg-[#1B2435] rounded-md transition-colors"
            aria-label="Close documentation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 text-sm text-slate-300">
          <section className="space-y-2">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Layers className="w-4 h-4 text-[#8B5CF6]" />
              <h3>How LLMScope Telemetry Flows</h3>
            </div>
            <p className="text-slate-400 leading-relaxed">
              Every inference call (or simulated DEMO MODE event) passes through the Node.js
              instrumentation layer, emitting low-cardinality Prometheus metrics at{' '}
              <code className="font-mono text-xs text-[#38BDF8]">/metrics</code>, an OpenTelemetry
              5-span distributed trace tree exported via OTLP/HTTP to Tempo, and redacted JSON
              structured logs correlated by <code className="font-mono text-xs text-[#38BDF8]">trace_id</code>{' '}
              and <code className="font-mono text-xs text-[#38BDF8]">request_id</code> for Loki.
            </p>
            <div className="pt-1">
              <button
                onClick={() => {
                  setDocsOpen(false);
                  setMetricsModalOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-md transition-colors"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Inspect Live /metrics Endpoint
              </button>
            </div>
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2 text-white font-semibold">
              <Terminal className="w-4 h-4 text-[#F97316]" />
              <h3>Running the Full Grafana Stack Locally (Docker Compose)</h3>
            </div>
            <p className="text-slate-400 text-xs">
              Cloud preview sandboxes run LLMScope in standalone mode. To run Prometheus, Loki,
              Tempo, OpenTelemetry Collector, and Grafana alongside the app on your laptop:
            </p>
            <pre className="p-4 bg-[#0B0F19] border border-[#263247] rounded-md font-mono text-xs text-slate-200 overflow-x-auto leading-relaxed">
{`# 1. Copy environment template (DEMO_MODE=true needs zero paid API keys)
cp .env.example .env

# 2. Start LLMScope + OpenTelemetry Collector + Prometheus + Loki + Tempo + Grafana
docker compose up -d --build

# 3. Access services locally
# LLMScope UI & API:     http://localhost:3000
# Prometheus /metrics:   http://localhost:3000/metrics
# Prometheus UI:         http://localhost:9090
# Grafana Dashboard:     http://localhost:3001  (admin / admin)`}
            </pre>
          </section>

          <section className="space-y-2">
            <div className="flex items-center gap-2 text-white font-semibold">
              <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
              <h3>Zero-Secret Frontend & Optional Provider Keys</h3>
            </div>
            <p className="text-slate-400 text-xs leading-relaxed">
              API credentials (<code className="font-mono text-slate-200">OPENAI_API_KEY</code>,{' '}
              <code className="font-mono text-slate-200">ANTHROPIC_API_KEY</code>,{' '}
              <code className="font-mono text-slate-200">OLLAMA_BASE_URL</code>) are read strictly
              from server-side environment variables and never exposed to browser storage or client
              bundles. Outbound logs automatically scrub Bearer tokens, API keys, and passwords.
            </p>
          </section>

          <section className="pt-2 border-t border-[#263247] flex items-center justify-between text-xs text-slate-400">
            <span>Grafana & Friends Mumbai · Track 4: Observability for AI</span>
            <button
              onClick={() => setDocsOpen(false)}
              className="px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#1B2435] hover:bg-[#263247] rounded-md transition-colors"
            >
              Close
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
