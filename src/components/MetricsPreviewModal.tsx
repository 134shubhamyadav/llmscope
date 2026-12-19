import { useEffect, useState } from 'react';
import { RefreshCw, Copy, Check } from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import { Button, Modal, SegmentedControl } from './ui';

export function MetricsPreviewModal() {
  const { metricsModalOpen, setMetricsModalOpen } = useTelemetry();
  const [rawMetrics, setRawMetrics] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [scope, setScope] = useState<'llm' | 'all'>('llm');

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

  const displayedText =
    scope === 'llm'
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
    <Modal
      open={metricsModalOpen}
      onClose={() => setMetricsModalOpen(false)}
      title={
        <span>
          Live Prometheus Exposition Format (
          <span className="font-mono text-[#F59E0B]">GET /metrics</span>)
        </span>
      }
      description="Low-cardinality counters and histograms exported via prom-client for Prometheus scraping"
      maxWidth="max-w-4xl"
    >
      <div className="flex flex-col">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 border-b border-white/[0.075] bg-[#11131B]">
          <SegmentedControl
            layoutId="metrics-scope-switch"
            size="xs"
            value={scope}
            onChange={setScope}
            options={[
              { value: 'llm', label: 'LLM Metrics Only (llm_*)' },
              { value: 'all', label: 'All Metrics (incl. Node runtime)' },
            ]}
          />

          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={loadMetrics}>
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </Button>
            <Button variant="primary" size="sm" onClick={handleCopy}>
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Output'}
            </Button>
          </div>
        </div>

        <div className="p-5 bg-[#090A0F] overflow-x-auto max-h-[60vh]">
          <pre className="font-mono text-xs text-[#C8CFDE] leading-relaxed whitespace-pre">
            {loading ? 'Loading /metrics payload…' : displayedText || '# No metrics recorded yet.'}
          </pre>
        </div>
      </div>
    </Modal>
  );
}
