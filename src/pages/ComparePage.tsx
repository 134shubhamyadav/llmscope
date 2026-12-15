import { useState } from 'react';
import {
  Play,
  Download,
  Info,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Trophy,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useTelemetry } from '../context/TelemetryContext';
import type { ComparisonRun, ProviderId } from '../types/telemetry';
import {
  downloadCsv,
  formatCurrency,
  formatDateTime,
  formatLatencyMs,
  providerDisplayName,
} from '../utils/format';

const PRESET_PROMPTS = [
  'Explain how distributed tracing works in microservices.',
  'Design a Prometheus alerting strategy for an LLM gateway experiencing p95 tail latency.',
  'Summarize best practices for redacting PII and API keys from OpenTelemetry logs.',
];

const TOOLTIP_STYLE = {
  backgroundColor: '#111827',
  borderColor: '#263247',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#E2E8F0',
};

export function ComparePage() {
  const {
    providers,
    settings,
    comparisonHistory,
    refreshAll,
    pushToast,
    navigateToTrace,
  } = useTelemetry();

  const availableModels = providers.flatMap((p) =>
    p.models.map((m) => ({
      provider: p.id,
      model: m.id,
      name: m.name,
      providerName: p.name,
    }))
  );

  const [selectedKeys, setSelectedKeys] = useState<string[]>([
    'openai:gpt-4o',
    'anthropic:claude-3-5-sonnet',
    'ollama:llama-3.1',
  ]);
  const [prompt, setPrompt] = useState(PRESET_PROMPTS[0]);
  const [running, setRunning] = useState(false);
  const [activeRun, setActiveRun] = useState<ComparisonRun | null>(null);

  const displayedRun = activeRun || comparisonHistory[0] || null;

  const toggleModel = (key: string) => {
    setSelectedKeys((prev) => {
      if (prev.includes(key)) {
        if (prev.length <= 2) {
          pushToast({
            title: 'Minimum 2 models required',
            description: 'Keep at least 2 models selected for comparison.',
            tone: 'warning',
          });
          return prev;
        }
        return prev.filter((k) => k !== key);
      }
      if (prev.length >= 3) {
        pushToast({
          title: 'Maximum 3 models',
          description: 'Select up to 3 models per comparison run.',
          tone: 'warning',
        });
        return prev;
      }
      return [...prev, key];
    });
  };

  const handleRunComparison = async () => {
    if (!prompt.trim()) {
      pushToast({ title: 'Enter a prompt first', tone: 'warning' });
      return;
    }
    setRunning(true);
    try {
      const modelsPayload = selectedKeys.map((k) => {
        const [provider, model] = k.split(':');
        return { provider: provider as ProviderId, model };
      });
      const res = await fetch('/api/compare/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim(), models: modelsPayload }),
      });
      if (!res.ok) {
        const err = await res.json();
        pushToast({ title: 'Comparison failed', description: err.error, tone: 'error' });
        return;
      }
      const data = await res.json();
      setActiveRun(data.run);
      await refreshAll();
      pushToast({
        title: 'Comparison Completed',
        description: `Recorded ${data.run.results.length} OpenTelemetry traces and Prometheus metrics.`,
        tone: 'success',
      });
    } finally {
      setRunning(false);
    }
  };

  const handleExportHistoryCsv = () => {
    const rows: Array<Array<string | number>> = [];
    for (const run of comparisonHistory) {
      for (const r of run.results) {
        rows.push([
          run.id,
          run.timestamp,
          run.mode,
          run.prompt,
          r.provider,
          r.model,
          r.status,
          r.latencyMs,
          r.inputTokens,
          r.outputTokens,
          settings.currency === 'INR' ? r.estimatedCostInr : r.estimatedCostUsd,
          r.traceId,
        ]);
      }
    }
    downloadCsv(
      'llmscope-model-comparisons.csv',
      [
        'Run ID',
        'Timestamp',
        'Mode',
        'Prompt',
        'Provider',
        'Model',
        'Status',
        'Latency (ms)',
        'Input Tokens',
        'Output Tokens',
        `Est Cost (${settings.currency})`,
        'Trace ID',
      ],
      rows
    );
  };

  const chartData =
    displayedRun?.results.map((r) => ({
      model: r.model,
      latencyMs: r.latencyMs,
      inputTokens: r.inputTokens,
      outputTokens: r.outputTokens,
      cost: settings.currency === 'INR' ? r.estimatedCostInr : r.estimatedCostUsd,
    })) || [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Multi-Model Comparison Workbench</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Dispatch one prompt across 2–3 models and compare latency, tokens, cost, and observed reliability
          </p>
        </div>
        <div className="text-xs font-mono text-[#F97316]">
          {settings.demoMode
            ? 'DEMO MODE · Simulated deterministic responses'
            : 'LIVE MODE · Configured server providers'}
        </div>
      </div>

      {/* Prompt & Model Selection Panel */}
      <section className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-slate-200">
              1. Select 2 or 3 Models ({selectedKeys.length}/3 selected)
            </span>
            <span className="text-slate-500">Click to toggle selection</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableModels.map((item) => {
              const key = `${item.provider}:${item.model}`;
              const selected = selectedKeys.includes(key);
              return (
                <button
                  key={key}
                  onClick={() => toggleModel(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white'
                      : 'bg-[#0B0F19] border-[#263247] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span>{item.name}</span>
                  <span className="text-slate-500 ml-1.5 font-normal">
                    · {providerDisplayName(item.provider)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label htmlFor="compare-prompt" className="font-medium text-slate-200">
              2. Common Prompt
            </label>
            <div className="flex flex-wrap items-center gap-2">
              {PRESET_PROMPTS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className="text-[11px] text-[#38BDF8] hover:underline"
                >
                  Preset #{idx + 1}
                </button>
              ))}
            </div>
          </div>
          <textarea
            id="compare-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a prompt to test across the selected models..."
            className="w-full p-3 text-sm bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs text-slate-400 max-w-2xl">
            <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <span>
              Comparison measures operational telemetry only (latency, token usage, illustrative cost,
              and error rate). Output quality evaluation requires a separate domain rubric or human
              eval harness.
            </span>
          </div>
          <button
            onClick={handleRunComparison}
            disabled={running}
            className="h-9 px-4 inline-flex items-center gap-2 text-xs font-semibold text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-md transition-colors disabled:opacity-60 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running Comparison…' : 'Run Comparison'}
          </button>
        </div>
      </section>

      {/* Active Comparison Results */}
      {displayedRun && (
        <>
          {/* 5 Operational Summary Metrics */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              { label: 'Fastest Model', value: displayedRun.summary.fastestModel, accent: 'text-[#38BDF8]' },
              { label: 'Lowest Est. Cost', value: displayedRun.summary.lowestCostModel, accent: 'text-[#22C55E]' },
              { label: 'Lowest Error Rate', value: displayedRun.summary.lowestErrorRateModel, accent: 'text-[#22C55E]' },
              { label: 'Highest Reliability', value: displayedRun.summary.highestReliabilityModel, accent: 'text-[#8B5CF6]' },
              { label: 'Best Perf-Cost Trade-off', value: displayedRun.summary.bestTradeoffModel, accent: 'text-[#F97316]' },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-[#151C2C] border border-[#263247] rounded-lg p-3.5 space-y-1"
              >
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{item.label}</span>
                  <Trophy className="w-3 h-3 text-slate-500" />
                </div>
                <div className={`font-mono text-sm font-semibold truncate ${item.accent}`}>
                  {item.value}
                </div>
              </div>
            ))}
          </section>

          {/* Side-by-Side Result Cards */}
          <section
            className={`grid grid-cols-1 ${
              displayedRun.results.length === 2 ? 'lg:grid-cols-2' : 'lg:grid-cols-3'
            } gap-4`}
          >
            {displayedRun.results.map((res) => (
              <div
                key={`${res.provider}-${res.model}-${res.requestId}`}
                className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#263247]">
                    <div>
                      <div className="text-sm font-semibold text-white">{res.model}</div>
                      <div className="text-xs text-slate-400">
                        {providerDisplayName(res.provider)} ·{' '}
                        {res.source === 'demo' ? 'Simulated' : 'Live API'}
                      </div>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-medium ${
                        res.status === 'success' ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      }`}
                    >
                      {res.status === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <XCircle className="w-3.5 h-3.5" />
                      )}
                      <span>{res.status === 'success' ? 'OK' : 'Error'}</span>
                    </div>
                  </div>

                  {/* Metrics Grid */}
                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <div className="text-slate-500">Response Latency</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#38BDF8] mt-0.5">
                        {formatLatencyMs(res.latencyMs)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Estimated Cost</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#FACC15] mt-0.5">
                        {formatCurrency(res.estimatedCostUsd, res.estimatedCostInr, settings.currency)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Input / Output Tokens</div>
                      <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                        {res.inputTokens} / {res.outputTokens}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500">Observed Reliability</div>
                      <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                        {res.observedReliabilityPct.toFixed(1)}% ({res.observedErrorRatePct}% err)
                      </div>
                    </div>
                  </div>

                  {/* Response Preview or Error */}
                  <div className="pt-2">
                    <div className="text-[11px] text-slate-500 mb-1">Response Preview</div>
                    <div className="p-3 bg-[#0B0F19] border border-[#263247] rounded-md text-xs text-slate-300 leading-relaxed min-h-[88px]">
                      {res.status === 'error' ? (
                        <span className="text-[#EF4444] font-mono">{res.errorMessage}</span>
                      ) : (
                        res.responsePreview
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#263247] text-[11px]">
                  <span className="font-mono text-slate-500 truncate max-w-[160px]">
                    {res.requestId}
                  </span>
                  <button
                    onClick={() => navigateToTrace(res.traceId)}
                    className="inline-flex items-center gap-1 text-[#8B5CF6] hover:text-[#A78BFA] font-medium"
                  >
                    Inspect Trace
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </div>
            ))}
          </section>

          {/* Visual Comparison Charts */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Latency Comparison (ms)</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                    <XAxis dataKey="model" stroke="#64748B" fontSize={11} tickLine={false} />
                    <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Bar dataKey="latencyMs" name="Latency (ms)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-3">
              <h3 className="text-sm font-semibold text-white">Token Output Comparison</h3>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                    <XAxis dataKey="model" stroke="#64748B" fontSize={11} tickLine={false} />
                    <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                    <Tooltip contentStyle={TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                    <Bar dataKey="inputTokens" name="Input Tokens" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="outputTokens" name="Output Tokens" fill="#F97316" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </section>
        </>
      )}

      {/* Comparison History Table */}
      <section className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-[#263247] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Comparison History</h3>
            <p className="text-xs text-slate-400">Click any past run to inspect its full metrics</p>
          </div>
          <button
            onClick={handleExportHistoryCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#0B0F19] hover:bg-[#1B2435] border border-[#263247] rounded-md"
          >
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            Export CSV
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#111827] text-slate-400 border-b border-[#263247]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Prompt</th>
                <th className="px-4 py-2.5 font-medium">Models Tested</th>
                <th className="px-4 py-2.5 font-medium">Fastest</th>
                <th className="px-4 py-2.5 font-medium">Lowest Cost</th>
                <th className="px-4 py-2.5 font-medium">Mode</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263247]">
              {comparisonHistory.map((run) => (
                <tr
                  key={run.id}
                  onClick={() => setActiveRun(run)}
                  className={`cursor-pointer transition-colors ${
                    displayedRun?.id === run.id
                      ? 'bg-[#1B2435]'
                      : 'hover:bg-[#1B2435]/50'
                  }`}
                >
                  <td className="px-4 py-2.5 font-mono tabular-nums text-slate-300 whitespace-nowrap">
                    {formatDateTime(run.timestamp)}
                  </td>
                  <td className="px-4 py-2.5 text-slate-200 max-w-md truncate">{run.prompt}</td>
                  <td className="px-4 py-2.5 font-mono text-slate-300 whitespace-nowrap">
                    {run.results.map((r) => r.model).join(', ')}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#38BDF8] whitespace-nowrap">
                    {run.summary.fastestModel}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#22C55E] whitespace-nowrap">
                    {run.summary.lowestCostModel}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-slate-400 uppercase whitespace-nowrap">
                    {run.mode}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
