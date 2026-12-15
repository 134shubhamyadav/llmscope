import { useEffect, useState } from 'react';
import { X, RefreshCw, Copy, Check } from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';

export function MetricsPreviewModal() {
  const { metricsModalOpen, setMetricsModalOpen } = useTelemetry();
  const [rawMetrics, setRawMetrics] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [onlyCustom, setOnlyCustom] = useState(true);

  const loadMetrics = async () => {
    setLoading(true);
    try {
      const res = await fetch('/metrics');
      const txt = await res.text();
      setRawMetrics(txt);
    } catch {
      setRawMetrics('# Error fetching /metrics from backend');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (metricsModalOpen) {
      loadMetrics();
    }
  }, [metricsModalOpen]);

  if (!metricsModalOpen) return null;

  const displayedText = onlyCustom
    ? rawMetrics
        .split('\n')
        .filter(
          (line) =>
            line.startsWith('# HELP llm_') ||
            line.startsWith('# TYPE llm_') ||
            line.startsWith('llm_')
        )
        .join('\n')
    : rawMetrics;

  const handleCopy = () => {
    navigator.clipboard?.writeText(displayedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-4xl max-h-[86vh] flex flex-col bg-[#151C2C] border border-[#263247] rounded-lg shadow-2xl">
        <div className="flex items-center justify-between px-6 py-4 bg-[#111827] border-b border-[#263247]">
          <div>
            <h2 className="text-base font-semibold text-white">
              Live Prometheus Exposition Format (<span className="font-mono text-[#F97316]">GET /metrics</span>)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Low-cardinality counters and histograms exported via prom-client for Prometheus scraping
            </p>
          </div>
          <button
            onClick={() => setMetricsModalOpen(false)}
            className="p-2 text-slate-400 hover:text-white hover:bg-[#1B2435] rounded-md transition-colors"
            aria-label="Close metrics modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b border-[#263247] bg-[#151C2C]">
          <div className="flex items-center gap-1 p-1 bg-[#0B0F19] border border-[#263247] rounded-md">
            <button
              onClick={() => setOnlyCustom(true)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                onlyCustom
                  ? 'bg-[#1B2435] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              LLM Metrics Only (llm_*)
            </button>
            <button
              onClick={() => setOnlyCustom(false)}
              className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                !onlyCustom
                  ? 'bg-[#1B2435] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              All Metrics (incl. Node runtime)
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={loadMetrics}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#1B2435] hover:bg-[#263247] border border-[#263247] rounded-md transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-md transition-colors"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Output'}
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-auto p-5 bg-[#0B0F19]">
          <pre className="font-mono text-xs text-slate-300 leading-relaxed whitespace-pre">
            {loading ? 'Loading /metrics payload…' : displayedText || '# No metrics recorded yet.'}
          </pre>
        </div>
      </div>
    </div>
  );
}
