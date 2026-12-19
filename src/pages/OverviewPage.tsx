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
  CheckCircle2,
  RotateCcw,
  ShieldCheck,
  Zap,
  GitBranch,
  Flame,
  KeyRound,
  Play,
  Pause,
  Radio,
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
import { AnimatePresence, motion } from 'motion/react';
import { useTelemetry, type NavSection } from '../context/TelemetryContext';
import { LivePipelineConsole } from '../components/LivePipelineConsole';
import {
  Button,
  Panel,
  PanelHeader,
  NoticeBanner,
  Select,
  SegmentedControl,
  Skeleton,
  StaggerGroup,
  StaggerItem,
  FAST_TRANSITION,
  CHART_TOOLTIP_STYLE,
  CHART_GRID_STROKE,
  CHART_AXIS_STROKE,
} from '../components/ui';
import type { Environment, ProviderId, TimeRange } from '../types/telemetry';
import {
  downloadCsv,
  formatCompactNumber,
  formatCurrency,
  formatLatencyMs,
  formatNumber,
  providerDisplayName,
} from '../utils/format';

function MiniSparkline({ data, color }: { data: number[]; color: string }) {
  const chartData = data.map((v, i) => ({ i, v }));
  return (
    <div className="h-8 w-16 sm:w-[72px] shrink-0">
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
    overview,
    settings,
    providers,
    requests,
    alertEvents,
    timeRange,
    setTimeRange,
    envFilter,
    setEnvFilter,
    providerFilter,
    setProviderFilter,
    modelFilter,
    setModelFilter,
    liveStreamEnabled,
    setLiveStreamEnabled,
    setCurrency,
    updateSettings,
    simulateIncident,
    activateFailover,
    resetIncident,
    runLiveProbe,
    generateAutomatedRca,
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
      <div className="space-y-5">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-20 w-full" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <Skeleton className="h-72 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (!overview) {
    return (
      <Panel padded className="max-w-xl mx-auto text-center space-y-3 py-10">
        <p className="text-sm text-[#EF4444] font-medium">
          Failed to connect to the LLMScope telemetry backend.
        </p>
        <p className="text-xs text-[#9BA3B5]">
          Ensure the backend server is reachable on port 3000 and retry.
        </p>
        <div className="pt-1">
          <Button variant="primary" size="md" onClick={refreshAll}>
            Retry Connection
          </Button>
        </div>
      </Panel>
    );
  }

  // Honest UNCONFIGURED state: Zero fabricated numbers when LIVE mode has no configured providers
  if (overview.dataState === 'unconfigured') {
    return (
      <div className="py-4">
        <Panel padded className="max-w-3xl mx-auto space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-[9px] bg-[#19150C] border border-[#F59E0B]/25 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4 text-[#F59E0B]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F8]">
                No Live LLM Providers Configured
              </h2>
              <p className="text-xs text-[#9BA3B5] leading-relaxed">
                LLMScope is running in <strong className="text-[#F3F4F8]">LIVE MODE</strong> with
                zero provider credentials detected on the server. To prevent misleading dashboards,
                no fabricated metrics or synthetic charts are displayed.
              </p>
            </div>
          </div>

          <div className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] p-4 font-mono text-xs text-[#C8CFDE] space-y-1.5">
            <div className="text-[#687185]">
              # Configure at least one server-side provider key in .env:
            </div>
            <div>OPENAI_API_KEY=&quot;sk-...&quot;</div>
            <div>GROQ_API_KEY=&quot;gsk_...&quot;</div>
            <div>OPENROUTER_API_KEY=&quot;sk-or-v1-...&quot;</div>
            <div>OLLAMA_BASE_URL=&quot;http://localhost:11434&quot;</div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <Button
              variant="warning"
              size="md"
              onClick={() => updateSettings({ demoMode: true })}
            >
              <Play className="w-3.5 h-3.5" />
              Switch to Demo Mode (Simulated Dataset)
            </Button>
            <Button variant="secondary" size="md" onClick={() => setActiveSection('models')}>
              Inspect Provider Status
            </Button>
            <Button variant="ghost" size="md" onClick={() => setActiveSection('playground')}>
              Open Playground
            </Button>
          </div>
        </Panel>
      </div>
    );
  }

  // Honest LIVE Empty State: Live providers configured, awaiting first real inference request
  if (overview.dataState === 'live' && overview.kpis.totalRequests === 0) {
    return (
      <div className="py-4">
        <Panel padded className="max-w-3xl mx-auto space-y-5 p-6 sm:p-8">
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-[9px] bg-[#0C1914] border border-[#22C55E]/25 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold tracking-[-0.015em] text-[#F3F4F8]">
                Live Mode Active — Awaiting First Inference Request
              </h2>
              <p className="text-xs text-[#9BA3B5] leading-relaxed">
                Configured server providers:{' '}
                <span className="font-mono text-[#22C55E]">
                  {overview.configuredLiveProviders.map(providerDisplayName).join(', ')}
                </span>
                . Send a real prompt via the Playground or{' '}
                <code className="font-mono text-[#F3F4F8]">POST /api/inference</code> to populate
                live latency, token usage, cost, traces, and structured logs.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button variant="primary" size="md" onClick={() => setActiveSection('playground')}>
              <Terminal className="w-3.5 h-3.5" />
              Open Inference Playground
            </Button>
            <Button variant="secondary" size="md" onClick={() => setActiveSection('models')}>
              Test Provider Connections
            </Button>
          </div>
        </Panel>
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
    Groq:
      settings.currency === 'INR'
        ? Math.round(pt.groqCostUsd * usdRate * 100) / 100
        : pt.groqCostUsd,
    OpenRouter:
      settings.currency === 'INR'
        ? Math.round(pt.openrouterCostUsd * usdRate * 100) / 100
        : pt.openrouterCostUsd,
    Ollama:
      settings.currency === 'INR'
        ? Math.round(pt.ollamaCostUsd * usdRate * 100) / 100
        : pt.ollamaCostUsd,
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

  const recentFailures = requests.filter((r) => r.status === 'error').slice(0, 4);
  const firingAlerts = alertEvents.filter((e) => e.status === 'firing').slice(0, 4);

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

  const kpiCells: Array<{
    label: string;
    value: string;
    sub: string;
    icon: typeof Activity;
    color: string;
    spark: number[];
    targetSection: NavSection;
  }> = [
    {
      label: 'Total Requests',
      value: formatNumber(kpis.totalRequests),
      sub: `${overview.dataState.toUpperCase()} · ${timeRange}`,
      icon: Activity,
      color: '#7C6FF7',
      spark: kpis.sparklines.requests,
      targetSection: 'requests',
    },
    {
      label: 'Average Latency',
      value: `${kpis.avgLatencySec.toFixed(2)}s`,
      sub: 'end-to-end avg',
      icon: Clock,
      color: incidentActive ? '#EF4444' : '#38BDF8',
      spark: kpis.sparklines.latency,
      targetSection: 'traces',
    },
    {
      label: 'Total Tokens',
      value: formatCompactNumber(kpis.totalTokens),
      sub: 'input + output',
      icon: Layers,
      color: '#F59E0B',
      spark: kpis.sparklines.tokens,
      targetSection: 'analytics',
    },
    {
      label: 'Estimated Cost',
      value: formatCurrency(kpis.estimatedCostUsd, kpis.estimatedCostInr, settings.currency),
      sub: 'configurable rates',
      icon: Coins,
      color: '#EAB308',
      spark: kpis.sparklines.cost,
      targetSection: 'analytics',
    },
    {
      label: 'Error Rate',
      value: `${kpis.errorRatePct.toFixed(1)}%`,
      sub: kpis.errorRatePct > 5 ? 'above 5% SLA' : 'within SLA',
      icon: AlertOctagon,
      color: kpis.errorRatePct > 3 ? '#EF4444' : '#22C55E',
      spark: kpis.sparklines.errorRate,
      targetSection: 'logs',
    },
    {
      label: 'Active Models',
      value: String(kpis.activeModels),
      sub: `${overview.providerBreakdown.filter((p) => p.requests > 0).length} active providers`,
      icon: Cpu,
      color: '#22C55E',
      spark: kpis.sparklines.models,
      targetSection: 'models',
    },
  ];

  const sliCells = [
    {
      label: 'Time to First Token (TTFT)',
      value: `${overview.aiSlis.avgTtftMs}ms`,
      sub: `p95: ${overview.aiSlis.p95TtftMs}ms`,
      valueClass: 'text-[#38BDF8]',
      icon: Zap,
      iconClass: 'text-[#38BDF8]',
    },
    {
      label: 'Generation Throughput',
      value: `${overview.aiSlis.avgTokensPerSec} tok/s`,
      sub: 'llm_tokens_per_second',
      valueClass: 'text-[#9B90FF]',
      icon: Activity,
      iconClass: 'text-[#7C6FF7]',
    },
    {
      label: 'Guardrail Pass Rate',
      value: `${overview.aiSlis.guardrailPassRatePct.toFixed(1)}%`,
      sub: `${overview.aiSlis.guardrailFlaggedCount} flagged`,
      valueClass: 'text-[#22C55E]',
      icon: ShieldCheck,
      iconClass: 'text-[#22C55E]',
    },
    {
      label: 'Failed-Call Token Waste',
      value: `${formatCompactNumber(overview.aiSlis.wastedTokens)} tok`,
      sub: formatCurrency(
        overview.aiSlis.wastedCostUsd,
        overview.aiSlis.wastedCostInr,
        settings.currency
      ),
      valueClass: 'text-[#F59E0B]',
      icon: Flame,
      iconClass: 'text-[#F59E0B]',
    },
  ];

  return (
    <StaggerGroup className="space-y-5">
      {/* Active Incident Banner */}
      <AnimatePresence initial={false}>
      {incidentActive && incidentDetails && (
        <motion.div
          key="incident-banner"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={FAST_TRANSITION}
        >
        <NoticeBanner
          tone="danger"
          title={incidentDetails.title}
          actions={
            <>
              <Button variant="primary" size="xs" onClick={() => activateFailover('ollama')}>
                <GitBranch className="w-3.5 h-3.5" />
                Failover → Ollama (₹0)
              </Button>
              <Button variant="secondary" size="xs" onClick={() => activateFailover('groq')}>
                <GitBranch className="w-3.5 h-3.5 text-[#38BDF8]" />
                Failover → Groq
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={() => navigateToTrace(incidentDetails.failedTraceId)}
              >
                Inspect Trace
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant="secondary"
                size="xs"
                onClick={async () => {
                  await generateAutomatedRca();
                  setActiveSection('reliability');
                }}
              >
                Generate RCA
              </Button>
              <Button variant="success" size="xs" onClick={resetIncident}>
                <CheckCircle2 className="w-3.5 h-3.5" />
                Resolve
              </Button>
            </>
          }
        >
          Affected provider:{' '}
          <strong className="text-[#F3F4F8]">
            {providerDisplayName(incidentDetails.affectedProvider)}
          </strong>{' '}
          · Model: <span className="font-mono text-[#F3F4F8]">{incidentDetails.affectedModel}</span>{' '}
          · Firing alerts:{' '}
          <span className="font-mono text-[#EF4444] font-semibold">
            {overview.activeFiringAlerts}
          </span>
        </NoticeBanner>
        </motion.div>
      )}

      {/* Circuit Breaker Active Failover Banner */}
      {!incidentActive && overview.failoverState?.active && (
        <motion.div
          key="failover-banner"
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={FAST_TRANSITION}
        >
        <NoticeBanner
          tone="info"
          title={`Circuit Breaker OPEN — Failover Active (${providerDisplayName(
            overview.failoverState.fromProvider
          )} → ${providerDisplayName(overview.failoverState.toProvider)} / ${
            overview.failoverState.toModel
          })`}
          actions={
            <>
              {overview.failoverState.latestFailoverTraceId && (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => navigateToTrace(overview.failoverState!.latestFailoverTraceId!)}
                >
                  Inspect Failover Trace
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              )}
              <Button variant="secondary" size="xs" onClick={resetIncident}>
                Close Circuit Breaker
              </Button>
            </>
          }
        >
          Rerouted{' '}
          <span className="font-mono text-[#F3F4F8] font-semibold">
            {formatNumber(overview.failoverState.reroutedRequests)}
          </span>{' '}
          requests · Estimated savings:{' '}
          <span className="font-mono text-[#22C55E] font-semibold">
            ₹{overview.failoverState.estimatedSavingsInr.toFixed(2)}
          </span>
        </NoticeBanner>
        </motion.div>
      )}
      </AnimatePresence>

      {/* Workspace Filter & Action Toolbar */}
      <StaggerItem>
      <div className="flex flex-wrap items-center justify-between gap-3 bg-[#11131B] border border-white/[0.08] rounded-[10px] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Select
            aria-label="Time range"
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value as TimeRange)}
            className="md:hidden"
          >
            <option value="15m">Last 15m</option>
            <option value="1h">Last 1h</option>
            <option value="6h">Last 6h</option>
            <option value="24h">Last 24h</option>
            <option value="7d">Last 7d</option>
          </Select>

          <Select
            aria-label="Filter by environment"
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value as Environment | 'all')}
          >
            <option value="all">All Environments</option>
            <option value="production">Production</option>
            <option value="staging">Staging</option>
            <option value="development">Development</option>
          </Select>

          <Select
            aria-label="Filter by provider"
            value={providerFilter}
            onChange={(e) => {
              setProviderFilter(e.target.value as ProviderId | 'all');
              setModelFilter('all');
            }}
          >
            <option value="all">All Providers</option>
            <option value="openai">OpenAI</option>
            <option value="groq">Groq</option>
            <option value="openrouter">OpenRouter</option>
            <option value="ollama">Ollama (Local)</option>
          </Select>

          <Select
            aria-label="Filter by model"
            value={modelFilter}
            onChange={(e) => setModelFilter(e.target.value)}
          >
            <option value="all">All Models</option>
            {filteredModels.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>

          <SegmentedControl
            layoutId="overview-currency-switch"
            size="xs"
            value={settings.currency}
            onChange={setCurrency}
            options={[
              { value: 'INR', label: <span className="font-mono">INR ₹</span> },
              { value: 'USD', label: <span className="font-mono">USD $</span> },
            ]}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {settings.demoMode && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setLiveStreamEnabled(!liveStreamEnabled)}
              className={
                liveStreamEnabled
                  ? 'border-[#22C55E]/30 text-[#22C55E] hover:text-[#4ADE80]'
                  : ''
              }
            >
              {liveStreamEnabled ? (
                <Pause className="w-3.5 h-3.5" />
              ) : (
                <Radio className="w-3.5 h-3.5" />
              )}
              <span>{liveStreamEnabled ? 'Pause Stream' : 'Resume Stream'}</span>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setMetricsModalOpen(true)}>
            <Terminal className="w-3.5 h-3.5 text-[#F59E0B]" />
            <span>/metrics</span>
          </Button>
          <Button variant="secondary" size="sm" onClick={handleExportOverviewCsv}>
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Export CSV</span>
          </Button>
        </div>
      </div>
      </StaggerItem>

      {/* Unified 6-Cell Hairline Metric Grid */}
      <StaggerItem>
      <section
        aria-label="Key telemetry indicators"
        className="border border-white/[0.08] rounded-[10px] overflow-hidden bg-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-px"
      >
        {kpiCells.map((cell) => {
          const Icon = cell.icon;
          return (
            <button
              key={cell.label}
              type="button"
              onClick={() => setActiveSection(cell.targetSection)}
              className="text-left bg-[#11131B] hover:bg-[#161923] active:bg-[#191D29] p-4 flex flex-col justify-between gap-3 transition-colors duration-150 group"
            >
              <div className="flex items-center justify-between gap-2 text-xs text-[#9BA3B5]">
                <span className="font-medium truncate group-hover:text-[#F3F4F8] transition-colors">
                  {cell.label}
                </span>
                <Icon className="w-3.5 h-3.5 shrink-0 text-[#687185] group-hover:text-[#9B90FF] transition-colors" />
              </div>

              <div className="flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[22px] leading-tight font-semibold text-[#F3F4F8] font-mono tabular-nums tracking-[-0.02em] truncate">
                    {cell.value}
                  </div>
                  <div className="text-[11px] text-[#687185] mt-1 truncate">{cell.sub}</div>
                </div>
                <MiniSparkline data={cell.spark} color={cell.color} />
              </div>
            </button>
          );
        })}
      </section>
      </StaggerItem>

      {/* Unified 4-Cell AI SLI Hairline Strip */}
      <StaggerItem>
      <section
        aria-label="AI service level indicators"
        className="border border-white/[0.08] rounded-[10px] overflow-hidden bg-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px"
      >
        {sliCells.map((sli) => {
          const Icon = sli.icon;
          return (
            <div
              key={sli.label}
              className="bg-[#11131B] px-4 py-3.5 flex items-center justify-between gap-3"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="text-[11px] font-medium text-[#9BA3B5] truncate">{sli.label}</div>
                <div
                  className={`text-[17px] font-semibold font-mono tabular-nums tracking-[-0.015em] ${sli.valueClass}`}
                >
                  {sli.value}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-[#687185] truncate">
                  {sli.sub}
                </div>
              </div>
              <Icon className={`w-4 h-4 shrink-0 ${sli.iconClass}`} aria-hidden="true" />
            </div>
          );
        })}
      </section>
      </StaggerItem>

      {/* Multi-Provider Topology & Interactive Probe */}
      <StaggerItem>
        <LivePipelineConsole />
      </StaggerItem>

      {/* Row 1 Charts: Volume & Latency */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel>
          <PanelHeader
            title="Request Volume Over Time"
            description={`Successful vs failed inference calls · window ${timeRange}`}
            right={
              <span className="text-[11px] font-mono text-[#687185] uppercase">
                {overview.dataState}
              </span>
            }
          />
          <div className="p-4 sm:p-5 h-[272px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="label"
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
                <Line
                  type="monotone"
                  dataKey="successCount"
                  name="Successful"
                  stroke="#7C6FF7"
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
        </Panel>

        <Panel>
          <PanelHeader
            title="Latency Percentiles (ms)"
            description="p50 median · p95 · p99 tail latency"
            right={<span className="text-[11px] font-mono text-[#687185]">ms</span>}
          />
          <div className="p-4 sm:p-5 h-[272px]">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={timeSeries} margin={{ top: 6, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="label"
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
                  stroke="#F59E0B"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="p99Ms"
                  name="p99"
                  stroke="#EF4444"
                  strokeWidth={1.75}
                  strokeDasharray="4 3"
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </section>

      {/* Row 2 Charts: Tokens & Cost by 4 Providers */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel>
          <PanelHeader
            title="Token Consumption"
            description="Input vs output tokens"
            right={
              <span className="text-[11px] font-mono tabular-nums text-[#9BA3B5]">
                {formatCompactNumber(kpis.totalTokens)} total
              </span>
            }
          />
          <div className="p-4 sm:p-5 h-[272px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={timeSeries} margin={{ top: 6, right: 10, left: -10, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                <XAxis
                  dataKey="label"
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
                  tickFormatter={(v) => formatCompactNumber(v)}
                />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#9BA3B5' }} />
                <Area
                  type="monotone"
                  dataKey="inputTokens"
                  name="Input Tokens"
                  stackId="1"
                  stroke="#38BDF8"
                  fill="#38BDF8"
                  fillOpacity={0.18}
                />
                <Area
                  type="monotone"
                  dataKey="outputTokens"
                  name="Output Tokens"
                  stackId="1"
                  stroke="#7C6FF7"
                  fill="#7C6FF7"
                  fillOpacity={0.24}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={`Estimated Cost (${settings.currency})`}
            description="OpenAI · Groq · OpenRouter · Ollama"
            right={
              <SegmentedControl
                layoutId="overview-cost-view"
                size="xs"
                value={costView}
                onChange={setCostView}
                options={[
                  { value: 'provider', label: 'By Provider' },
                  { value: 'model', label: 'By Model' },
                ]}
              />
            }
          />
          <div className="p-4 sm:p-5 h-[272px]">
            <ResponsiveContainer width="100%" height="100%">
              {costView === 'provider' ? (
                <AreaChart data={costSeries} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
                  <XAxis
                    dataKey="label"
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
                  <Area
                    type="monotone"
                    dataKey="OpenAI"
                    stackId="c"
                    stroke="#7C6FF7"
                    fill="#7C6FF7"
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="Groq"
                    stackId="c"
                    stroke="#38BDF8"
                    fill="#38BDF8"
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="OpenRouter"
                    stackId="c"
                    stroke="#F59E0B"
                    fill="#F59E0B"
                    fillOpacity={0.22}
                  />
                  <Area
                    type="monotone"
                    dataKey="Ollama"
                    stackId="c"
                    stroke="#22C55E"
                    fill="#22C55E"
                    fillOpacity={0.22}
                  />
                </AreaChart>
              ) : (
                <BarChart
                  data={costByModelChart}
                  margin={{ top: 6, right: 10, left: -14, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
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
                    dataKey="cost"
                    name={`Est. Cost (${settings.currency})`}
                    fill="#F59E0B"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </Panel>
      </section>

      {/* Row 3: Model Comparison + Outcome Donut */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <Panel className="lg:col-span-2">
          <PanelHeader
            title="Model Performance Comparison"
            description="Average vs p95 latency across active models"
            right={
              <button
                type="button"
                onClick={() => setActiveSection('compare')}
                className="text-xs font-medium text-[#9B90FF] hover:text-[#B8B0FF] inline-flex items-center gap-1 transition-colors"
              >
                Compare Models
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            }
          />
          <div className="p-4 sm:p-5 h-[264px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={modelComparison}
                margin={{ top: 6, right: 10, left: -10, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke={CHART_GRID_STROKE} vertical={false} />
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
                  dataKey="avgLatencyMs"
                  name="Avg Latency (ms)"
                  fill="#38BDF8"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="p95LatencyMs"
                  name="p95 Latency (ms)"
                  fill="#7C6FF7"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel className="flex flex-col justify-between">
          <PanelHeader
            title="Request Outcome Split"
            description="HTTP 200 vs 4xx/5xx outcomes"
          />

          <div className="relative h-48 px-4 my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={56}
                  outerRadius={74}
                  paddingAngle={2}
                  stroke="none"
                >
                  {donutData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-[22px] font-semibold font-mono tabular-nums text-[#F3F4F8] tracking-[-0.02em]">
                {successVsFailure.successPct.toFixed(1)}%
              </span>
              <span className="text-[11px] text-[#9BA3B5]">Success</span>
            </div>
          </div>

          <div className="grid grid-cols-2 divide-x divide-white/[0.075] border-t border-white/[0.075] bg-[#0D0F16]/60 text-xs">
            <div className="px-4 py-3">
              <div className="text-[#9BA3B5]">Successful</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#22C55E] mt-0.5">
                {formatNumber(successVsFailure.successCount)}
              </div>
            </div>
            <div className="px-4 py-3">
              <div className="text-[#9BA3B5]">Failed</div>
              <div className="font-mono tabular-nums text-sm font-semibold text-[#EF4444] mt-0.5">
                {formatNumber(successVsFailure.failureCount)}
              </div>
            </div>
          </div>
        </Panel>
      </section>

      {/* Operational Signals Row: Recent Failures + Active Alerts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel>
          <PanelHeader
            title="Recent Failures"
            right={
              <button
                type="button"
                onClick={() => setActiveSection('requests')}
                className="text-xs font-medium text-[#38BDF8] hover:underline"
              >
                All Requests →
              </button>
            }
          />
          {recentFailures.length === 0 ? (
            <div className="px-5 py-6 text-xs text-[#687185]">
              No failed requests in the current window.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {recentFailures.map((req) => (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => navigateToTrace(req.traceId)}
                  className="w-full px-5 py-3 text-left hover:bg-white/[0.025] transition-colors flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-mono text-[#E2E6F0] truncate">
                      {providerDisplayName(req.provider)} · {req.model}
                    </div>
                    <div className="text-[11px] text-[#EF4444] truncate mt-0.5">
                      HTTP {req.httpStatus} · {req.errorType || 'error'}
                    </div>
                  </div>
                  <span className="font-mono tabular-nums text-[#9BA3B5] shrink-0">
                    {formatLatencyMs(req.latencyMs)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </Panel>

        <Panel>
          <PanelHeader
            title="Active Alerts"
            right={
              <button
                type="button"
                onClick={() => setActiveSection('alerts')}
                className="text-xs font-medium text-[#38BDF8] hover:underline"
              >
                Alert Rules →
              </button>
            }
          />
          {firingAlerts.length === 0 ? (
            <div className="px-5 py-6 text-xs text-[#22C55E]">
              All alert rules are currently clear.
            </div>
          ) : (
            <div className="divide-y divide-white/[0.06]">
              {firingAlerts.map((ev) => (
                <div key={ev.id} className="px-5 py-3 text-xs space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[#F3F4F8] truncate">{ev.ruleName}</span>
                    <span className="font-mono text-[11px] uppercase text-[#EF4444] shrink-0">
                      {ev.severity}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#9BA3B5]">{ev.message}</div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </section>

      {/* Demo Playbook only shown in Demo Mode */}
      {settings.demoMode && (
        <Panel padded className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-0.5">
            <div className="text-[13px] font-semibold text-[#F3F4F8]">Demo Mode Walkthrough</div>
            <p className="text-xs text-[#9BA3B5]">
              Test PII guardrails, simulate an OpenRouter timeout outage, engage circuit-breaker
              failover, and inspect AI or deterministic RCA.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => runLiveProbe({ scenario: 'pii_leak' })}
            >
              1. PII Guardrail
            </Button>
            <Button
              variant="warning"
              size="sm"
              onClick={simulateIncident}
              disabled={incidentActive}
            >
              2. Simulate Outage
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => activateFailover('ollama')}
              disabled={!incidentActive}
              className="border-[#38BDF8]/30 text-[#38BDF8]"
            >
              3. Failover → Ollama
            </Button>
            <Button variant="primary" size="sm" onClick={() => setActiveSection('reliability')}>
              4. Reliability &amp; RCA →
            </Button>
            <Button variant="ghost" size="sm" onClick={resetIncident}>
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </Button>
          </div>
        </Panel>
      )}
    </StaggerGroup>
  );
}
