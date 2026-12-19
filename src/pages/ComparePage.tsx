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
import {
  Button,
  PageHeader,
  Panel,
  PanelHeader,
  Textarea,
  CHART_TOOLTIP_STYLE,
  CHART_GRID_STROKE,
  CHART_AXIS_STROKE,
} from '../components/ui';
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
    'openai:gpt-4o-mini',
    'groq:llama-3.3-70b-versatile',
    'ollama:llama3.1',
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
    <div className="space-y-5">
      <PageHeader
        title="Multi-Model Comparison Workbench"
        description="Dispatch one prompt across 2–3 models and compare latency, tokens, cost, and observed reliability."
        actions={
          <span
            className={`text-xs font-mono ${
              settings.demoMode ? 'text-[#F59E0B]' : 'text-[#22C55E]'
            }`}
          >
            {settings.demoMode
              ? 'DEMO MODE · Simulated deterministic responses'
              : 'LIVE MODE · Configured server providers'}
          </span>
        }
      />

      {/* Prompt & Model Selection Panel */}
      <Panel padded className="space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium text-[#E2E6F0]">
              1. Select 2 or 3 Models ({selectedKeys.length}/3 selected)
            </span>
            <span className="text-[#687185]">Click to toggle selection</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {availableModels.map((item) => {
              const key = `${item.provider}:${item.model}`;
              const selected = selectedKeys.includes(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => toggleModel(key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-[7px] border transition-colors whitespace-nowrap ${
                    selected
                      ? 'bg-[#7C6FF7]/15 border-[#7C6FF7]/60 text-[#F3F4F8]'
                      : 'bg-[#0B0D13] border-white/[0.08] text-[#9BA3B5] hover:text-[#F3F4F8] hover:border-white/[0.15]'
                  }`}
                >
                  <span>{item.name}</span>
                  <span className="text-[#687185] ml-1.5 font-normal">
                    · {providerDisplayName(item.provider)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <label htmlFor="compare-prompt" className="font-medium text-[#E2E6F0]">
              2. Common Prompt
            </label>
            <div className="flex flex-wrap items-center gap-3">
              {PRESET_PROMPTS.map((preset, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPrompt(preset)}
                  className="text-[11px] font-medium text-[#38BDF8] hover:underline"
                >
                  Preset #{idx + 1}
                </button>
              ))}
            </div>
          </div>
          <Textarea
            id="compare-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Enter a prompt to test across the selected models…"
            className="w-full text-[13px]"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-start gap-2 text-xs text-[#9BA3B5] max-w-2xl">
            <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
            <span>
              Comparison measures operational telemetry only (latency, token usage, illustrative
              cost, and error rate). Output quality evaluation requires a separate domain rubric or
              human eval harness.
            </span>
          </div>
          <Button
            variant="primary"
            size="md"
            loading={running}
            disabled={running}
            onClick={handleRunComparison}
          >
            <Play className="w-3.5 h-3.5" />
            {running ? 'Running Comparison…' : 'Run Comparison'}
          </Button>
        </div>
      </Panel>

      {/* Active Comparison Results */}
      {displayedRun && (
        <>
          {/* Unified 5-Cell Hairline Operational Summary Strip */}
          <section className="border border-white/[0.08] rounded-[10px] overflow-hidden bg-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-px">
            {[
              {
                label: 'Fastest Model',
                value: displayedRun.summary.fastestModel,
                accent: 'text-[#38BDF8]',
              },
              {
                label: 'Lowest Est. Cost',
                value: displayedRun.summary.lowestCostModel,
                accent: 'text-[#22C55E]',
              },
              {
                label: 'Lowest Error Rate',
                value: displayedRun.summary.lowestErrorRateModel,
                accent: 'text-[#22C55E]',
              },
              {
                label: 'Highest Reliability',
                value: displayedRun.summary.highestReliabilityModel,
                accent: 'text-[#9B90FF]',
              },
              {
                label: 'Best Perf-Cost Trade-off',
                value: displayedRun.summary.bestTradeoffModel,
                accent: 'text-[#F59E0B]',
              },
            ].map((item) => (
              <div key={item.label} className="bg-[#11131B] px-4 py-3.5 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#9BA3B5]">
                  <span>{item.label}</span>
                  <Trophy className="w-3 h-3 text-[#687185]" />
                </div>
                <div className={`font-mono text-[13px] font-semibold truncate ${item.accent}`}>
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
              <Panel
                key={`${res.provider}-${res.model}-${res.requestId}`}
                className="flex flex-col justify-between"
              >
                <div>
                  <div className="px-5 py-3.5 bg-[#0D0F16]/80 border-b border-white/[0.075] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold font-mono text-[#F3F4F8] truncate">
                        {res.model}
                      </div>
                      <div className="text-[11px] text-[#9BA3B5] mt-0.5">
                        {providerDisplayName(res.provider)} ·{' '}
                        {res.source === 'demo' ? 'Simulated' : 'Live API'}
                      </div>
                    </div>
                    <div
                      className={`inline-flex items-center gap-1 text-xs font-medium shrink-0 ${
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
                  <div className="bg-white/[0.06] grid grid-cols-2 gap-px border-b border-white/[0.075] text-xs">
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185]">Response Latency</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#38BDF8] mt-0.5">
                        {formatLatencyMs(res.latencyMs)}
                        {res.ttftMs > 0 && (
                          <span className="text-[11px] font-normal text-[#9BA3B5] ml-1">
                            (TTFT {res.ttftMs}ms)
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185]">Estimated Cost</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-[#EAB308] mt-0.5">
                        {formatCurrency(
                          res.estimatedCostUsd,
                          res.estimatedCostInr,
                          settings.currency
                        )}
                      </div>
                    </div>
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185]">
                        In / Out Tokens{' '}
                        <span className="text-[10px] font-mono text-[#687185]">
                          ({res.usageSource})
                        </span>
                      </div>
                      <div className="font-mono tabular-nums text-[#E2E6F0] mt-0.5">
                        {res.inputTokens} / {res.outputTokens}
                      </div>
                    </div>
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185]">Observed Reliability</div>
                      <div className="font-mono tabular-nums text-[#E2E6F0] mt-0.5">
                        {res.observedReliabilityPct.toFixed(1)}% ({res.observedErrorRatePct}% err)
                      </div>
                    </div>
                  </div>

                  {/* Response Preview or Error */}
                  <div className="p-4">
                    <div className="text-[11px] text-[#687185] mb-1.5">Response Preview</div>
                    <div className="p-3 bg-[#090A0F] border border-white/[0.075] rounded-[7px] text-xs text-[#C8CFDE] leading-relaxed min-h-[88px]">
                      {res.status === 'error' ? (
                        <span className="text-[#EF4444] font-mono">{res.errorMessage}</span>
                      ) : (
                        res.responsePreview
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 bg-[#0D0F16]/60 border-t border-white/[0.075] flex items-center justify-between text-[11px]">
                  <span className="font-mono text-[#687185] truncate max-w-[160px]">
                    {res.requestId}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateToTrace(res.traceId)}
                    className="inline-flex items-center gap-1 text-[#9B90FF] hover:text-[#B8B0FF] font-medium transition-colors"
                  >
                    Inspect Trace
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>
              </Panel>
            ))}
          </section>

          {/* Visual Comparison Charts */}
          <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Panel>
              <PanelHeader title="Latency Comparison (ms)" />
              <div className="p-4 sm:p-5 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_GRID_STROKE}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="model"
                      stroke={CHART_AXIS_STROKE}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke={CHART_AXIS_STROKE}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Bar
                      dataKey="latencyMs"
                      name="Latency (ms)"
                      fill="#38BDF8"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>

            <Panel>
              <PanelHeader title="Token Output Comparison" />
              <div className="p-4 sm:p-5 h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      stroke={CHART_GRID_STROKE}
                      vertical={false}
                    />
                    <XAxis
                      dataKey="model"
                      stroke={CHART_AXIS_STROKE}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      stroke={CHART_AXIS_STROKE}
                      fontSize={11}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#9BA3B5' }} />
                    <Bar
                      dataKey="inputTokens"
                      name="Input Tokens"
                      fill="#7C6FF7"
                      radius={[4, 4, 0, 0]}
                    />
                    <Bar
                      dataKey="outputTokens"
                      name="Output Tokens"
                      fill="#F59E0B"
                      radius={[4, 4, 0, 0]}
                    />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Panel>
          </section>
        </>
      )}

      {/* Comparison History Table */}
      <Panel>
        <PanelHeader
          title="Comparison History"
          description="Click any past run to inspect its full metrics"
          right={
            <Button variant="secondary" size="sm" onClick={handleExportHistoryCsv}>
              <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
              Export CSV
            </Button>
          }
        />

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0D0F16] text-[#9BA3B5] border-b border-white/[0.075]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Timestamp</th>
                <th className="px-4 py-2.5 font-medium">Prompt</th>
                <th className="px-4 py-2.5 font-medium">Models Tested</th>
                <th className="px-4 py-2.5 font-medium">Fastest</th>
                <th className="px-4 py-2.5 font-medium">Lowest Cost</th>
                <th className="px-4 py-2.5 font-medium">Mode</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {comparisonHistory.map((run) => (
                <tr
                  key={run.id}
                  onClick={() => setActiveRun(run)}
                  className={`cursor-pointer transition-colors ${
                    displayedRun?.id === run.id ? 'bg-white/[0.045]' : 'hover:bg-white/[0.025]'
                  }`}
                >
                  <td className="px-4 py-2.5 font-mono tabular-nums text-[#9BA3B5] whitespace-nowrap">
                    {formatDateTime(run.timestamp)}
                  </td>
                  <td className="px-4 py-2.5 text-[#E2E6F0] max-w-md truncate">{run.prompt}</td>
                  <td className="px-4 py-2.5 font-mono text-[#C8CFDE] whitespace-nowrap">
                    {run.results.map((r) => r.model).join(', ')}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#38BDF8] whitespace-nowrap">
                    {run.summary.fastestModel}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#22C55E] whitespace-nowrap">
                    {run.summary.lowestCostModel}
                  </td>
                  <td className="px-4 py-2.5 font-mono text-[#687185] uppercase whitespace-nowrap">
                    {run.mode}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
