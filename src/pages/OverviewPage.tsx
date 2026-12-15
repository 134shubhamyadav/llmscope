import { useState } from 'react';
import {
  Activity,
  Clock,
  Coins,
  Cpu,
  AlertOctagon,
  Layers,
  Download,
  Terminal,
  ArrowUpRight,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  Zap,
  GitBranch,
  Flame,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { motion } from 'motion/react';
import { useTelemetry, type NavSection } from '../context/TelemetryContext';
import { LivePipelineConsole } from '../components/LivePipelineConsole';
import type { ProviderId, TimeRange } from '../types/telemetry';
import {
  downloadCsv,
  formatCompactNumber,
  formatCurrency,
  formatNumber,
  providerDisplayName,
} from '../utils/format';

const TOOLTIP_STYLE = {
  backgroundColor: '#111827',
  borderColor: '#263247',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#E2E8F0',
};

function MiniSparkline({ data, color }: { data: number[]; color: string }) {
  const chartData = data.map((v, i) => ({ i, v }));
  return (
    <div className="h-9 w-20 shrink-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={chartData} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <Area
            type="monotone"
            dataKey="v"
            stroke={color}
            strokeWidth={1.6}
            fill={color}
            fillOpacity={0.14}
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function OverviewPage() {
  const {
    loading,
    error,
    overview,
    settings,
    providers,
    timeRange,
    setTimeRange,
    providerFilter,
    setProviderFilter,
    modelFilter,
    setModelFilter,
    setCurrency,
    simulateIncident,
    activateAutoFailover,
    resolveIncident,
    resetDemoData,
    runLiveProbe,
    generateRcaReport,
    navigateToTrace,
    setActiveSection,
    setMetricsModalOpen,
    refreshAll,
  } = useTelemetry();

  const [costView, setCostView] = useState<'provider' | 'model'>('provider');

  const allModels = providers.flatMap((p) =>
    p.models.map((m) => ({ provider: p.id, id: m.id, name: m.name }))
  );
  const filteredModels =
    providerFilter === 'all'
      ? allModels
      : allModels.filter((m) => m.provider === providerFilter);

  if (loading && !overview) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-28 bg-[#151C2C] border border-[#263247] rounded-lg animate-pulse"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {Array.from({ length: 4 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 bg-[#151C2C] border border-[#263247] rounded-lg animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-8 text-center space-y-3">
        <p className="text-sm text-[#EF4444] font-medium">
          {error || 'Failed to load observability data.'}
        </p>
        <button
          onClick={refreshAll}
          className="px-4 py-2 text-xs font-medium bg-[#8B5CF6] text-white rounded-md hover:bg-[#7C3AED]"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  const { kpis, timeSeries, modelComparison, successVsFailure, incidentActive, incidentDetails } =
    overview;

  const usdRate = settings.usdToInrRate || 84;
  const costSeries = timeSeries.map((pt) => ({
    label: pt.label,
    OpenAI:
      settings.currency === 'INR'
        ? Math.round(pt.openaiCostUsd * usdRate * 100) / 100
        : pt.openaiCostUsd,
    Anthropic:
      settings.currency === 'INR'
        ? Math.round(pt.anthropicCostUsd * usdRate * 100) / 100
        : pt.anthropicCostUsd,
    Ollama:
      settings.currency === 'INR'
        ? Math.round(pt.ollamaCostUsd * usdRate * 100) / 100
        : pt.ollamaCostUsd,
    Total:
      settings.currency === 'INR'
        ? Math.round(pt.totalCostUsd * usdRate * 100) / 100
        : pt.totalCostUsd,
  }));

  const costByModelChart = modelComparison.map((m) => ({
    model: m.model,
    cost: settings.currency === 'INR' ? m.estimatedCostInr : m.estimatedCostUsd,
    provider: providerDisplayName(m.provider),
  }));

  const donutData = [
    { name: 'Success', value: successVsFailure.successCount, color: '#22C55E' },
    { name: 'Failed', value: successVsFailure.failureCount, color: '#EF4444' },
  ];

  const handleExportOverviewCsv = () => {
    downloadCsv(
      `llmscope-overview-${timeRange}.csv`,
      [
        'Timestamp',
        'Success Requests',
        'Failed Requests',
        'p50 Latency (ms)',
        'p95 Latency (ms)',
        'p99 Latency (ms)',
        'Input Tokens',
        'Output Tokens',
        `Total Est Cost (${settings.currency})`,
      ],
      timeSeries.map((pt) => [
        pt.timestamp,
        pt.successCount,
        pt.errorCount,
        pt.p50Ms,
        pt.p95Ms,
        pt.p99Ms,
        pt.inputTokens,
        pt.outputTokens,
        settings.currency === 'INR'
          ? (pt.totalCostUsd * usdRate).toFixed(2)
          : pt.totalCostUsd.toFixed(4),
      ])
    );
  };

  const kpiCards: Array<{
    label: string;
    value: string;
    delta: string;
    deltaPositiveGood: boolean;
    isPositive: boolean;
    sub: string;
    icon: typeof Activity;
    color: string;
    spark: number[];
    targetSection: NavSection;
  }> = [
    {
      label: 'Total Requests',
      value: formatNumber(kpis.totalRequests),
      delta: `${kpis.totalRequestsDeltaPct >= 0 ? '+' : ''}${kpis.totalRequestsDeltaPct}%`,
      deltaPositiveGood: true,
      isPositive: kpis.totalRequestsDeltaPct >= 0,
      sub: `vs prev ${timeRange}`,
      icon: Activity,
      color: '#8B5CF6',
      spark: kpis.sparklines.requests,
      targetSection: 'requests',
    },
    {
      label: 'Average Latency',
      value: `${kpis.avgLatencySec.toFixed(2)}s`,
      delta: `${kpis.avgLatencyDeltaPct >= 0 ? '+' : ''}${kpis.avgLatencyDeltaPct}%`,
      deltaPositiveGood: false,
      isPositive: kpis.avgLatencyDeltaPct <= 0,
      sub: `vs prev ${timeRange}`,
      icon: Clock,
      color: incidentActive ? '#EF4444' : '#38BDF8',
      spark: kpis.sparklines.latency,
      targetSection: 'traces',
    },
    {
      label: 'Total Tokens',
      value: formatNumber(kpis.totalTokens),
      delta: `${kpis.totalTokensDeltaPct >= 0 ? '+' : ''}${kpis.totalTokensDeltaPct}%`,
      deltaPositiveGood: true,
      isPositive: true,
      sub: `input + output`,
      icon: Layers,
      color: '#F97316',
      spark: kpis.sparklines.tokens,
      targetSection: 'analytics',
    },
    {
      label: 'Estimated AI Cost',
      value: formatCurrency(kpis.estimatedCostUsd, kpis.estimatedCostInr, settings.currency),
      delta: `${kpis.estimatedCostDeltaPct >= 0 ? '+' : ''}${kpis.estimatedCostDeltaPct}%`,
      deltaPositiveGood: false,
      isPositive: kpis.estimatedCostDeltaPct <= 10,
      sub: `illustrative est.`,
      icon: Coins,
      color: '#FACC15',
      spark: kpis.sparklines.cost,
      targetSection: 'analytics',
    },
    {
      label: 'Error Rate',
      value: `${kpis.errorRatePct.toFixed(2)}%`,
      delta: `${kpis.errorRateDeltaPct >= 0 ? '+' : ''}${kpis.errorRateDeltaPct}%`,
      deltaPositiveGood: false,
      isPositive: kpis.errorRatePct < 2.0,
      sub: incidentActive ? 'above 5% SLA' : 'within SLA',
      icon: AlertOctagon,
      color: kpis.errorRatePct > 3 ? '#EF4444' : '#22C55E',
      spark: kpis.sparklines.errorRate,
      targetSection: 'logs',
    },
    {
      label: 'Active Models',
      value: String(kpis.activeModels),
      delta: '3 providers',
      deltaPositiveGood: true,
      isPositive: true,
      sub: 'OpenAI · Claude · Llama',
      icon: Cpu,
      color: '#22C55E',
      spark: kpis.sparklines.models,
      targetSection: 'models',
    },
  ];

  return (
    <div className="space-y-6">
      {/* Active Incident Banner with Closed-Loop Auto-Failover Actions */}
      {incidentActive && incidentDetails && (
        <div className="bg-[#1B1218] border border-[#EF4444]/60 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#EF4444]">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{incidentDetails.title}</span>
            </div>
            <p className="text-xs text-slate-300">
              Affected provider: <span className="font-medium text-white">{providerDisplayName(incidentDetails.affectedProvider)}</span> · Model:{' '}
              <span className="font-mono text-white">{incidentDetails.affectedModel}</span> · Firing alerts:{' '}
              <span className="font-mono text-[#EF4444] font-semibold">{overview.activeFiringAlerts}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              onClick={() => activateAutoFailover('llama-3.1')}
              className="px-3 py-1.5 text-xs font-semibold bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B0F19] rounded-md inline-flex items-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5" />
              Auto-Failover → Local Llama 3.1 (₹0)
            </button>
            <button
              onClick={() => activateAutoFailover('gpt-4o-mini')}
              className="px-3 py-1.5 text-xs font-medium bg-[#151C2C] hover:bg-[#1B2435] text-white border border-[#38BDF8]/40 rounded-md inline-flex items-center gap-1.5"
            >
              <GitBranch className="w-3.5 h-3.5 text-[#38BDF8]" />
              Failover → GPT-4o mini
            </button>
            <button
              onClick={() => navigateToTrace(incidentDetails.failedTraceId)}
              className="px-3 py-1.5 text-xs font-medium bg-[#151C2C] hover:bg-[#1B2435] text-white border border-[#263247] rounded-md inline-flex items-center gap-1.5"
            >
              Inspect Failed Trace
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
            <button
              onClick={async () => {
                await generateRcaReport();
                setActiveSection('reliability');
              }}
              className="px-3 py-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md inline-flex items-center gap-1.5"
            >
              Generate Auto-RCA
            </button>
            <button
              onClick={resolveIncident}
              className="px-3 py-1.5 text-xs font-medium bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0F19] rounded-md inline-flex items-center gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              Resolve
            </button>
          </div>
        </div>
      )}

      {/* Circuit Breaker Active Failover Banner */}
      {!incidentActive && overview.failoverState?.active && (
        <div className="bg-[#101D26] border border-[#38BDF8]/50 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#38BDF8]">
              <GitBranch className="w-4 h-4 shrink-0" />
              <span>
                Circuit Breaker OPEN — Auto-Failover Active ({providerDisplayName(overview.failoverState.fromProvider)} →{' '}
                {providerDisplayName(overview.failoverState.toProvider)} / {overview.failoverState.toModel})
              </span>
            </div>
            <p className="text-xs text-slate-300">
              Rerouted <span className="font-mono text-white font-semibold">{formatNumber(overview.failoverState.reroutedRequests)}</span> requests ·
              Estimated savings:{' '}
              <span className="font-mono text-[#22C55E] font-semibold">
                ₹{overview.failoverState.estimatedSavingsInr.toFixed(2)}
              </span>{' '}
              · Outage alerts resolved automatically
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {overview.failoverState.latestFailoverTraceId && (
              <button
                onClick={() => navigateToTrace(overview.failoverState.latestFailoverTraceId!)}
                className="px-3 py-1.5 text-xs font-medium bg-[#151C2C] hover:bg-[#1B2435] text-white border border-[#263247] rounded-md inline-flex items-center gap-1.5"
              >
                Inspect Failover Trace
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              onClick={resolveIncident}
              className="px-3 py-1.5 text-xs font-medium bg-[#1B2435] hover:bg-[#263247] text-slate-200 border border-[#263247] rounded-md"
            >
              Close Circuit Breaker
            </button>
          </div>
        </div>
      )}

      {/* Workspace Filter & Action Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#151C2C] border border-[#263247] rounded-lg px-4 py-3">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* Mobile Time Range selector */}
          <select
            aria-label="Time range"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as TimeRange)}
            className="md:hidden h-8 px-2.5 text-xs bg-[#0B0F19] text-slate-200 border border-[#263247] rounded-md"
          >
            <option value="15m">Last 15m</option>
            <option value="1h">Last 1h</option>
            <option value="6h">Last 6h</option>
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7d</option>
          </select>

          <select
            aria-label="Filter by provider"
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value as ProviderId | 'all');
              setModelFilter('all');
            }}
            className="h-8 px-2.5 text-xs bg-[#0B0F19] text-slate-200 border border-[#263247] rounded-md focus:outline-none focus:border-[#8B5CF6]"
          >
            <option value="all">All Providers</option>
            <option value="openai">OpenAI</option>
            <option value="anthropic">Anthropic</option>
            <option value="ollama">Ollama (Local)</option>
          </select>

          <select
            aria-label="Filter by model"
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
            className="h-8 px-2.5 text-xs bg-[#0B0F19] text-slate-200 border border-[#263247] rounded-md focus:outline-none focus:border-[#8B5CF6]"
          >
            <option value="all">All Models</option>
            {filteredModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>

          <div className="flex items-center p-0.5 bg-[#0B0F19] border border-[#263247] rounded-md">
            <button
              onClick={() => setCurrency('INR')}
              className={`px-2 py-1 text-xs font-mono rounded ${
                settings.currency === 'INR'
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              INR ₹
            </button>
            <button
              onClick={() => setCurrency('USD')}
              className={`px-2 py-1 text-xs font-mono rounded ${
                settings.currency === 'USD'
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              USD $
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setMetricsModalOpen(true)}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#0B0F19] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors whitespace-nowrap"
          >
            <Terminal className="w-3.5 h-3.5 text-[#F97316]" />
            <span>Prometheus /metrics</span>
          </button>
          <button
            onClick={handleExportOverviewCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#0B0F19] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Primary Focal Anchor: Live Multi-Model Pipeline & Interactive Probe Console */}
      <LivePipelineConsole />

      {/* 6 Interactive KPI Cards (Click to drill down) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        {kpiCards.map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => setActiveSection(card.targetSection)}
              className="text-left bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] hover:border-[#8B5CF6]/60 rounded-lg p-4 flex flex-col justify-between gap-3 transition-colors group"
            >
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span className="font-medium truncate group-hover:text-slate-200 transition-colors">
                  {card.label}
                </span>
                <Icon className="w-3.5 h-3.5 shrink-0 text-slate-500 group-hover:text-[#8B5CF6] transition-colors" />
              </div>

              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <motion.div
                    key={card.value}
                    initial={{ opacity: 0.72 }}
                    animate={{ opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className="text-xl font-bold text-white font-mono tabular-nums tracking-tight truncate"
                  >
                    {card.value}
                  </motion.div>
                  <div className="flex items-center gap-1.5 mt-1 text-[11px]">
                    <span
                      className={`font-mono tabular-nums font-medium ${
                        card.isPositive ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      }`}
                    >
                      {card.delta}
                    </span>
                    <span className="text-slate-500 truncate">{card.sub}</span>
                  </div>
                </div>
                <MiniSparkline data={card.spark} color={card.color} />
              </div>
            </button>
          );
        })}
      </section>

      {/* AI-Specific SLIs & Live OpenTelemetry / Prometheus Pipeline Strip */}
      {overview.aiSlis && (
        <section className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 flex items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs text-slate-400">Time to First Token (TTFT)</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#38BDF8]">
                  {overview.aiSlis.avgTtftMs}ms
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  p95: {overview.aiSlis.p95TtftMs}ms · streaming UX SLI
                </div>
              </div>
              <Zap className="w-4 h-4 text-[#38BDF8] shrink-0" />
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 flex items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs text-slate-400">Generation Throughput</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#8B5CF6]">
                  {overview.aiSlis.avgTokensPerSec} tok/s
                </div>
                <div className="text-[11px] text-slate-500">
                  llm_output_tokens_per_second
                </div>
              </div>
              <Activity className="w-4 h-4 text-[#8B5CF6] shrink-0" />
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 flex items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs text-slate-400">Guardrail Pass Rate</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#22C55E]">
                  {overview.aiSlis.guardrailPassRatePct.toFixed(1)}%
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  {overview.aiSlis.guardrailFlaggedCount} flagged (PII / schema / refusal)
                </div>
              </div>
              <ShieldCheck className="w-4 h-4 text-[#22C55E] shrink-0" />
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 flex items-center justify-between gap-3">
              <div className="space-y-1 min-w-0">
                <div className="text-xs text-slate-400">Failed-Call Token Waste</div>
                <div className="text-lg font-bold font-mono tabular-nums text-[#F97316]">
                  {formatCompactNumber(overview.aiSlis.wastedTokens)} tok
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500">
                  Est. waste:{' '}
                  {formatCurrency(
                    overview.aiSlis.wastedCostUsd,
                    overview.aiSlis.wastedCostInr,
                    settings.currency
                  )}
                </div>
              </div>
              <Flame className="w-4 h-4 text-[#F97316] shrink-0" />
            </div>
          </div>

          {overview.pipelineStats && (
            <div className="bg-[#151C2C] border border-[#263247] rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-slate-400">
                <span className="font-semibold text-slate-200">Live Instrumentation Pipeline</span>
                <span>
                  Prometheus samples:{' '}
                  <strong className="font-mono tabular-nums text-white">
                    {formatNumber(overview.pipelineStats.prometheusObservations)}
                  </strong>
                </span>
                <span>
                  OTel spans emitted:{' '}
                  <strong className="font-mono tabular-nums text-[#8B5CF6]">
                    {formatNumber(overview.pipelineStats.otelSpansEmitted)}
                  </strong>
                </span>
                <span>
                  Guardrails checked:{' '}
                  <strong className="font-mono tabular-nums text-[#22C55E]">
                    {formatNumber(overview.pipelineStats.guardrailsEvaluated)}
                  </strong>
                </span>
                <span>
                  Secrets redacted:{' '}
                  <strong className="font-mono tabular-nums text-[#38BDF8]">
                    {formatNumber(overview.pipelineStats.logsRedacted)}
                  </strong>
                </span>
                <span>
                  Failover reroutes:{' '}
                  <strong className="font-mono tabular-nums text-[#F97316]">
                    {formatNumber(overview.pipelineStats.failoverReroutes)}
                  </strong>
                </span>
              </div>
              <button
                onClick={() => setMetricsModalOpen(true)}
                className="text-xs font-medium text-[#38BDF8] hover:underline whitespace-nowrap"
              >
                Inspect /metrics →
              </button>
            </div>
          )}
        </section>
      )}

      {/* Row 1: Request Volume Over Time & Latency Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* A. Request Volume Over Time */}
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Request Volume Over Time</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Successful vs failed inference calls · window {timeRange}
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">
              {settings.demoMode ? 'Simulated' : 'Live'}
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="successCount"
                  name="Successful"
                  stroke="#8B5CF6"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="errorCount"
                  name="Failed"
                  stroke="#EF4444"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* B. Latency Distribution (p50, p95, p99) */}
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Latency Distribution (ms)</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Percentile response times: p50 median · p95 · p99 tail latency
              </p>
            </div>
            <span className="text-xs font-mono text-slate-400">ms</span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 5, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="p50Ms"
                  name="p50"
                  stroke="#38BDF8"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="p95Ms"
                  name="p95"
                  stroke="#F97316"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="p99Ms"
                  name="p99"
                  stroke="#EF4444"
                  strokeWidth={1.8}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Row 2: Token Consumption & Cost Over Time */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* C. Token Consumption */}
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Token Consumption</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Input prompt tokens vs output completion tokens
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-slate-400">
              {formatCompactNumber(kpis.totalTokens)} total
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries} margin={{ top: 5, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={11} tickLine={false} />
                <YAxis
                  stroke="#64748B"
                  fontSize={11}
                  tickLine={false}
                  tickFormatter={(v) => formatCompactNumber(v)}
                />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="inputTokens"
                  name="Input Tokens"
                  stackId="1"
                  stroke="#38BDF8"
                  fill="#38BDF8"
                  fillOpacity={0.22}
                />
                <Area
                  type="monotone"
                  dataKey="outputTokens"
                  name="Output Tokens"
                  stackId="1"
                  stroke="#8B5CF6"
                  fill="#8B5CF6"
                  fillOpacity={0.28}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* D. Cost Over Time */}
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">
                Estimated Cost ({settings.currency})
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Illustrative inference spend breakdown
              </p>
            </div>
            <div className="flex items-center p-0.5 bg-[#0B0F19] border border-[#263247] rounded-md">
              <button
                onClick={() => setCostView('provider')}
                className={`px-2.5 py-1 text-xs rounded ${
                  costView === 'provider'
                    ? 'bg-[#1B2435] text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                By Provider
              </button>
              <button
                onClick={() => setCostView('model')}
                className={`px-2.5 py-1 text-xs rounded ${
                  costView === 'model'
                    ? 'bg-[#1B2435] text-white font-medium'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                By Model
              </button>
            </div>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              {costView === 'provider' ? (
                <AreaChart data={costSeries} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Area
                    type="monotone"
                    dataKey="OpenAI"
                    stackId="c"
                    stroke="#8B5CF6"
                    fill="#8B5CF6"
                    fillOpacity={0.25}
                  />
                  <Area
                    type="monotone"
                    dataKey="Anthropic"
                    stackId="c"
                    stroke="#F97316"
                    fill="#F97316"
                    fillOpacity={0.25}
                  />
                  <Area
                    type="monotone"
                    dataKey="Ollama"
                    stackId="c"
                    stroke="#22C55E"
                    fill="#22C55E"
                    fillOpacity={0.25}
                  />
                </AreaChart>
              ) : (
                <BarChart data={costByModelChart} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                  <XAxis dataKey="model" stroke="#64748B" fontSize={11} tickLine={false} />
                  <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Bar dataKey="cost" name={`Est. Cost (${settings.currency})`} fill="#F97316" radius={[4, 4, 0, 0]} />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Row 3: Model Performance Comparison & Request Success vs Failure Donut */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* E. Model Performance Comparison */}
        <div className="lg:col-span-2 bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-white">Model Performance Comparison</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Average vs p95 latency across GPT, Claude, and Llama models
              </p>
            </div>
            <button
              onClick={() => setActiveSection('compare')}
              className="text-xs font-medium text-[#8B5CF6] hover:text-[#A78BFA] inline-flex items-center gap-1"
            >
              Run Prompt Compare
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelComparison} margin={{ top: 5, right: 12, left: -8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                <XAxis dataKey="model" stroke="#64748B" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Bar dataKey="avgLatencyMs" name="Avg Latency (ms)" fill="#38BDF8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="p95LatencyMs" name="p95 Latency (ms)" fill="#8B5CF6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* F. Request Success vs Failure Donut */}
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-white">Request Success vs Failure</h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Observed HTTP 200 vs 4xx/5xx outcomes
            </p>
          </div>

          <div className="relative h-52 my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={78}
                  paddingAngle={2}
                  stroke="none"
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl font-bold font-mono tabular-nums text-white">
                {successVsFailure.successPct.toFixed(2)}%
              </span>
              <span className="text-[11px] text-slate-400">Success Rate</span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-[#263247] text-xs">
            <div>
              <div className="text-slate-400">Successful</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#22C55E] mt-0.5">
                {formatNumber(successVsFailure.successCount)}
              </div>
            </div>
            <div>
              <div className="text-slate-400">Failed</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#EF4444] mt-0.5">
                {formatNumber(successVsFailure.failureCount)} ({successVsFailure.failurePct.toFixed(2)}%)
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Demo Walkthrough Playbook */}
      <section className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
        <div className="space-y-0.5">
          <div className="text-slate-100 font-semibold">Interactive Demo Playbook</div>
          <p className="text-slate-400">
            Walk through a full AI reliability workflow: test guardrails, break Anthropic, auto-failover to local ₹0 Llama 3.1, and compare models.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            onClick={() => runLiveProbe({ scenario: 'pii_leak' })}
            className="px-3 py-1.5 font-medium rounded-md bg-[#1B2435] hover:bg-[#263247] text-[#FACC15] border border-[#263247] transition-colors whitespace-nowrap"
          >
            1. Test PII Guardrail
          </button>
          <button
            onClick={simulateIncident}
            disabled={incidentActive}
            className="px-3 py-1.5 font-medium rounded-md bg-[#F97316] hover:bg-[#EA580C] text-[#0B0F19] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            2. Simulate Outage
          </button>
          <button
            onClick={() => activateAutoFailover('llama-3.1')}
            disabled={!incidentActive}
            className="px-3 py-1.5 font-medium rounded-md bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B0F19] disabled:opacity-40 transition-colors whitespace-nowrap"
          >
            3. Auto-Failover (₹0)
          </button>
          <button
            onClick={() => setActiveSection('reliability')}
            className="px-3 py-1.5 font-medium rounded-md bg-[#8B5CF6] hover:bg-[#7C3AED] text-white transition-colors whitespace-nowrap"
          >
            4. Drift · Kill-Switch · Auto-RCA →
          </button>
          <button
            onClick={resetDemoData}
            className="px-3 py-1.5 font-medium rounded-md bg-[#0B0F19] hover:bg-[#1B2435] text-slate-300 border border-[#263247] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </section>
    </div>
  );
}
