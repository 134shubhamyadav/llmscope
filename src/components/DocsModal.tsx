import { Terminal, Layers, ShieldCheck, ExternalLink } from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import { Button, Modal } from './ui';

export function DocsModal() {
  const { docsModalOpen, setDocsModalOpen, setMetricsModalOpen } = useTelemetry();

  return (
    <Modal
      open={docsModalOpen}
      onClose={() => setDocsModalOpen(false)}
      title="LLMScope Observability Architecture & Local Setup"
      description="OpenTelemetry (8-Span) · Prometheus · Grafana Loki · Grafana Tempo · Docker Compose"
      maxWidth="max-w-3xl"
    >
      <div className="p-6 space-y-6 text-sm text-[#C8CFDE]">
        <section className="space-y-2">
          <div className="flex items-center gap-2 text-[#F3F4F8] font-semibold text-[13px]">
            <Layers className="w-4 h-4 text-[#9B90FF]" />
            <h3>How LLMScope Telemetry Flows</h3>
          </div>
          <p className="text-[#9BA3B5] leading-relaxed text-xs">
            Every inference request passes through the server-side instrumentation layer, emitting
            low-cardinality Prometheus metrics at{' '}
            <code className="font-mono text-[#38BDF8]">/metrics</code>, an 8-span OpenTelemetry
            distributed trace tree exported via OTLP/HTTP to Tempo (with export failure health
            tracking), and secret-redacted JSON structured logs correlated by{' '}
            <code className="font-mono text-[#38BDF8]">trace_id</code> and{' '}
            <code className="font-mono text-[#38BDF8]">request_id</code> for Loki.
          </p>
          <div className="pt-1">
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                setDocsModalOpen(false);
                setMetricsModalOpen(true);
              }}
            >
              <ExternalLink className="w-3.5 h-3.5" />
              Inspect Live /metrics Endpoint
            </Button>
          </div>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-2 text-[#F3F4F8] font-semibold text-[13px]">
            <Terminal className="w-4 h-4 text-[#F59E0B]" />
            <h3>Running the Full Grafana Stack Locally (Docker Compose)</h3>
          </div>
          <p className="text-[#9BA3B5] text-xs">
            To run Prometheus, Loki, Tempo, OpenTelemetry Collector, and Grafana alongside LLMScope
            locally:
          </p>
          <pre className="p-4 bg-[#090A0F] border border-white/[0.08] rounded-[8px] font-mono text-xs text-[#E2E6F0] overflow-x-auto leading-relaxed">
{`# 1. Copy environment template and optionally add live provider keys
cp .env.example .env

# 2. Start LLMScope + OpenTelemetry Collector + Prometheus + Loki + Tempo + Grafana
docker compose up -d --build

# 3. Access local endpoints
# LLMScope UI & API:     http://localhost:3000
# Prometheus /metrics:   http://localhost:3000/metrics
# Prometheus UI:         http://localhost:9090
# Grafana Dashboard:     http://localhost:3001  (configure GF_ADMIN_USER / GF_ADMIN_PASSWORD in .env)`}
          </pre>
        </section>

        <section className="space-y-2">
          <div className="flex items-center gap-2 text-[#F3F4F8] font-semibold text-[13px]">
            <ShieldCheck className="w-4 h-4 text-[#22C55E]" />
            <h3>Zero-Secret Frontend &amp; Live Provider Credentials</h3>
          </div>
          <p className="text-[#9BA3B5] text-xs leading-relaxed">
            Provider keys (<code className="font-mono text-[#E2E6F0]">OPENAI_API_KEY</code>,{' '}
            <code className="font-mono text-[#E2E6F0]">GROQ_API_KEY</code>,{' '}
            <code className="font-mono text-[#E2E6F0]">OPENROUTER_API_KEY</code>, and optional{' '}
            <code className="font-mono text-[#E2E6F0]">OLLAMA_BASE_URL</code>) are read strictly
            from server-side environment variables and never sent to the browser or saved in
            localStorage. Structured logs automatically redact API keys, Bearer tokens, JWTs, and
            emails.
          </p>
        </section>

        <section className="pt-3 border-t border-white/[0.075] flex items-center justify-between text-xs text-[#9BA3B5]">
          <span>LLMScope · Multi-Provider AI Observability &amp; FinOps</span>
          <Button variant="secondary" size="sm" onClick={() => setDocsModalOpen(false)}>
            Close
          </Button>
        </section>
      </div>
    </Modal>
  );
}
