import { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Flame,
  GitBranch,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Terminal,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useTelemetry } from '../context/TelemetryContext';
import { formatDateTime, formatLatencyMs, formatNumber } from '../utils/format';

const TOOLTIP_STYLE = {
  backgroundColor: '#111827',
  borderColor: '#263247',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#E2E8F0',
};

type ReliabilityTab = 'canary' | 'finops' | 'rca';

export function ReliabilityPage() {
  const {
    reliability,
    deployPromptCanary,
    rollbackPromptCanary,
    updateFinOpsPolicy,
    simulateRunawayAgentLoop,
    applyFinOpsDowngrade,
    generateRcaReport,
    navigateToTrace,
    pushToast,
  } = useTelemetry();

  const [activeTab, setActiveTab] = useState<ReliabilityTab>('canary');
  const [busy, setBusy] = useState<string | null>(null);
  const [budgetDraft, setBudgetDraft] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!reliability) {
    return (
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-8 text-center text-xs text-slate-400">
        Loading AI Reliability &amp; FinOps engine...
      </div>
    );
  }

  const { canary, finops, latestRca } = reliability;
  const currentBudgetInput = budgetDraft !== '' ? budgetDraft : String(finops.hourlyBudgetCapInr);

  const runAction = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
    } finally {
      setBusy(null);
    }
  };

  const handleCopy = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      pushToast({ title: `Copied ${label} to clipboard`, tone: 'info' });
      setTimeout(() => setCopiedId((cur) => (cur === id ? null : cur)), 2000);
    } catch {
      pushToast({ title: 'Clipboard unavailable in browser', tone: 'warning' });
    }
  };

  const handleDownloadMarkdown = () => {
    if (!latestRca) return;
    const blob = new Blob([latestRca.markdown], { type: 'text/markdown;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `llmscope-${latestRca.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header & Section Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">
            AI Reliability, FinOps &amp; Auto-RCA
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Catch silent HTTP-200 prompt drift, auto-downgrade runaway AI agent loops, and generate deterministic trace postmortems (₹0)
          </p>
        </div>

        <div className="flex items-center p-0.5 bg-[#151C2C] border border-[#263247] rounded-md">
          <button
            onClick={() => setActiveTab('canary')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'canary'
                ? 'bg-[#1B2435] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            1. Silent Drift Canary
            {canary.silentDriftDetected && (
              <span className="ml-1.5 font-mono text-[#EF4444]">!</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('finops')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'finops'
                ? 'bg-[#1B2435] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            2. FinOps Kill-Switch
            {finops.runawayLoopActive && (
              <span className="ml-1.5 font-mono text-[#F97316]">!</span>
            )}
          </button>
          <button
            onClick={() => setActiveTab('rca')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              activeTab === 'rca'
                ? 'bg-[#1B2435] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            3. Auto-RCA Postmortem
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: SILENT HTTP-200 DRIFT & PROMPT CANARY MONITOR                  */}
      {/* ===================================================================== */}
      {activeTab === 'canary' && (
        <div className="space-y-5">
          {/* Silent Drift Alert Callout */}
          {canary.silentDriftDetected ? (
            <div className="bg-[#1B1218] border border-[#EF4444]/60 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#EF4444]">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  <span>
                    Silent AI Failure Detected — HTTP 200 OK is Green ({canary.versions.canary.http200Pct}%), but Output Quality Collapsed
                  </span>
                </div>
                <ul className="text-xs text-slate-300 space-y-0.5 list-disc list-inside">
                  {canary.driftReasons.map((reason) => (
                    <li key={reason}>{reason}</li>
                  ))}
                </ul>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => runAction('rollback', rollbackPromptCanary)}
                  disabled={busy !== null}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0F19] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  1-Click Rollback to v1.2-stable
                </button>
                <button
                  onClick={() => {
                    setActiveTab('rca');
                    runAction('rca', generateRcaReport);
                  }}
                  className="px-3 py-2 text-xs font-medium bg-[#151C2C] hover:bg-[#1B2435] text-white border border-[#263247] rounded-md whitespace-nowrap"
                >
                  Generate Drift RCA →
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-[#101F18] border border-[#22C55E]/40 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#22C55E]">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>Production Prompt Healthy · 100% on v1.2-stable</span>
                </div>
                <p className="text-xs text-slate-300">{canary.lastActionSummary}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  onClick={() => runAction('deploy50', () => deployPromptCanary(50))}
                  disabled={busy !== null}
                  className="px-3.5 py-2 text-xs font-semibold bg-[#F97316] hover:bg-[#EA580C] text-[#0B0F19] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  Deploy v1.3-canary (50% Split)
                </button>
                <button
                  onClick={() => runAction('deploy100', () => deployPromptCanary(100))}
                  disabled={busy !== null}
                  className="px-3 py-2 text-xs font-medium bg-[#151C2C] hover:bg-[#1B2435] text-slate-200 border border-[#263247] rounded-md whitespace-nowrap"
                >
                  Promote 100% Canary
                </button>
              </div>
            </div>
          )}

          {/* Side-by-Side Prompt Version Cards */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[canary.versions.stable, canary.versions.canary].map((ver) => {
              const isCanary = ver.version === 'v1.3-canary';
              const degraded = isCanary && canary.silentDriftDetected;
              return (
                <div
                  key={ver.version}
                  className={`bg-[#151C2C] border rounded-lg p-5 space-y-4 ${
                    degraded ? 'border-[#EF4444]/60' : 'border-[#263247]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-white font-mono">
                          {ver.version}
                        </h3>
                        <span
                          className={`text-xs font-mono ${
                            degraded
                              ? 'text-[#EF4444]'
                              : ver.trafficSharePct > 0
                                ? 'text-[#22C55E]'
                                : 'text-slate-500'
                          }`}
                        >
                          · {ver.trafficSharePct}% traffic
                        </span>
                      </div>
                      <p className="text-xs text-slate-400 mt-1">{ver.systemPromptSummary}</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-slate-400 shrink-0">
                      {formatNumber(ver.requests)} reqs
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-3 border-t border-[#263247] text-xs">
                    <div>
                      <div className="text-slate-400">HTTP 200 OK</div>
                      <div className="font-mono tabular-nums text-base font-bold text-[#22C55E] mt-0.5">
                        {ver.http200Pct.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">JSON Schema Valid</div>
                      <div
                        className={`font-mono tabular-nums text-base font-bold mt-0.5 ${
                          ver.jsonSchemaValidPct < 90 ? 'text-[#EF4444]' : 'text-[#38BDF8]'
                        }`}
                      >
                        {ver.jsonSchemaValidPct.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Cost / Valid Resp</div>
                      <div
                        className={`font-mono tabular-nums text-base font-bold mt-0.5 ${
                          ver.costPerValidResponseInr > 0.08 ? 'text-[#F97316]' : 'text-white'
                        }`}
                      >
                        ₹{ver.costPerValidResponseInr.toFixed(3)}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Avg Output Tokens</div>
                      <div
                        className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${
                          ver.avgOutputTokens > 350 ? 'text-[#FACC15]' : 'text-slate-200'
                        }`}
                      >
                        {ver.avgOutputTokens} tok
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Refusal Rate</div>
                      <div
                        className={`font-mono tabular-nums text-sm font-semibold mt-0.5 ${
                          ver.refusalRatePct > 3 ? 'text-[#EF4444]' : 'text-slate-200'
                        }`}
                      >
                        {ver.refusalRatePct.toFixed(1)}%
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-400">Avg Latency</div>
                      <div className="font-mono tabular-nums text-sm font-semibold text-slate-200 mt-0.5">
                        {formatLatencyMs(ver.avgLatencyMs)}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Dual-Line Proof Chart: HTTP 200 vs Semantic Validity */}
          <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Why Traditional APM Misses AI Outages: HTTP 200 OK vs JSON Schema Validity (%)
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Exported to Prometheus as <code className="font-mono text-slate-300">llm_prompt_schema_validity_ratio</code> and{' '}
                  <code className="font-mono text-slate-300">llm_cost_per_valid_response_inr</code>
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canary.canarySplitPct === 0 ? (
                  <button
                    onClick={() => runAction('deploy50', () => deployPromptCanary(50))}
                    disabled={busy !== null}
                    className="h-8 px-3 text-xs font-medium bg-[#1B2435] hover:bg-[#263247] text-[#F97316] border border-[#263247] rounded-md"
                  >
                    Trigger Canary Drift
                  </button>
                ) : (
                  <button
                    onClick={() => runAction('rollback', rollbackPromptCanary)}
                    disabled={busy !== null}
                    className="h-8 px-3 text-xs font-medium bg-[#22C55E] hover:bg-[#16A34A] text-[#0B0F19] rounded-md"
                  >
                    Rollback Canary
                  </button>
                )}
              </div>
            </div>

            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={canary.history} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                  <XAxis dataKey="label" stroke="#64748B" fontSize={11} tickLine={false} />
                  <YAxis domain={[40, 100]} stroke="#64748B" fontSize={11} tickLine={false} />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Line
                    type="monotone"
                    dataKey="http200Pct"
                    name="HTTP 200 OK (%)"
                    stroke="#22C55E"
                    strokeWidth={2}
                    dot={{ r: 3 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="schemaValidPct"
                    name="JSON Schema Valid (%)"
                    stroke="#EF4444"
                    strokeWidth={2.5}
                    dot={{ r: 3.5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: RUNAWAY AGENT DETECTOR & FINOPS BUDGET KILL-SWITCH             */}
      {/* ===================================================================== */}
      {activeTab === 'finops' && (
        <div className="space-y-5">
          {/* Top Status & Action Banner */}
          <div
            className={`border rounded-lg p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
              finops.activeTier === 'tier2_local_zero_killswitch'
                ? 'bg-[#101D26] border-[#38BDF8]/50'
                : finops.runawayLoopActive
                  ? 'bg-[#1B1218] border-[#EF4444]/60'
                  : 'bg-[#151C2C] border-[#263247]'
            }`}
          >
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                {finops.activeTier === 'tier2_local_zero_killswitch' ? (
                  <ShieldCheck className="w-4 h-4 text-[#38BDF8]" />
                ) : finops.runawayLoopActive ? (
                  <Flame className="w-4 h-4 text-[#EF4444]" />
                ) : (
                  <Zap className="w-4 h-4 text-[#22C55E]" />
                )}
                <span>Active Policy: {finops.activeRoutingLabel}</span>
              </div>
              <p className="text-xs text-slate-300">
                {finops.runawayLoopActive
                  ? `Runaway agent "${finops.runawayAgentName}" detected (${finops.duplicatePromptStreak} duplicate high-context retries).`
                  : 'Watching hourly INR burn rate and repeated prompt loops across all agents.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => runAction('runaway', simulateRunawayAgentLoop)}
                disabled={busy !== null}
                className="px-3.5 py-2 text-xs font-semibold bg-[#F97316] hover:bg-[#EA580C] text-[#0B0F19] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Flame className="w-3.5 h-3.5" />
                Simulate Runaway Agent Loop
              </button>
              {finops.activeTier !== 'tier2_local_zero_killswitch' && (
                <button
                  onClick={() =>
                    runAction('killswitch', () =>
                      applyFinOpsDowngrade('tier2_local_zero_killswitch')
                    )
                  }
                  disabled={busy !== null}
                  className="px-3 py-2 text-xs font-semibold bg-[#38BDF8] hover:bg-[#0EA5E9] text-[#0B0F19] rounded-md whitespace-nowrap"
                >
                  Engage ₹0 Kill-Switch
                </button>
              )}
              {(finops.activeTier !== 'nominal' || finops.runawayLoopActive) && (
                <button
                  onClick={() => runAction('nominal', () => applyFinOpsDowngrade('nominal'))}
                  disabled={busy !== null}
                  className="px-3 py-2 text-xs font-medium bg-[#1B2435] hover:bg-[#263247] text-slate-200 border border-[#263247] rounded-md whitespace-nowrap"
                >
                  Restore Nominal
                </button>
              )}
            </div>
          </div>

          {/* 4 FinOps KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-400">Current Hourly Burn</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  finops.budgetUtilizationPct > 100
                    ? 'text-[#EF4444]'
                    : finops.budgetUtilizationPct > 75
                      ? 'text-[#FACC15]'
                      : 'text-white'
                }`}
              >
                ₹{finops.currentHourlyBurnInr.toFixed(2)}/hr
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                {finops.budgetUtilizationPct.toFixed(1)}% of ₹{finops.hourlyBudgetCapInr}/hr cap
              </div>
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-400">Prevented Spend (Saved)</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#22C55E]">
                ₹{finops.preventedSpendInr.toFixed(2)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-slate-500">
                {formatNumber(finops.downgradedRequests)} requests stepped down
              </div>
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-400">Loop Detection Streak</div>
              <div
                className={`text-xl font-bold font-mono tabular-nums ${
                  finops.duplicatePromptStreak > 5 ? 'text-[#F97316]' : 'text-slate-200'
                }`}
              >
                {finops.duplicatePromptStreak} dupes
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {finops.runawayAgentName || 'No runaway agent active'}
              </div>
            </div>

            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
              <div className="text-xs text-slate-400">Projected 24h Run Rate</div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#38BDF8]">
                ₹{finops.projectedDailyBurnInr.toFixed(0)}/day
              </div>
              <div className="text-[11px] text-slate-500">
                llm_finops_hourly_burn_inr × 24
              </div>
            </div>
          </div>

          {/* Budget Cap Controls + 3-Tier Step-Down Ladder */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Budget Guardrail Configuration</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Configure when LLMScope automatically downgrades flagship models
                </p>
              </div>

              <div className="space-y-3">
                <div className="space-y-1.5">
                  <label className="text-xs text-slate-300 font-medium block">
                    Hourly Budget Cap (INR ₹/hr)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      min={20}
                      max={50000}
                      value={currentBudgetInput}
                      onChange={(e) => setBudgetDraft(e.target.value)}
                      className="flex-1 h-8 px-3 text-xs font-mono bg-[#0B0F19] border border-[#263247] rounded-md text-white focus:outline-none focus:border-[#8B5CF6]"
                    />
                    <button
                      onClick={() =>
                        runAction('cap', async () => {
                          await updateFinOpsPolicy({
                            hourlyBudgetCapInr: Number(currentBudgetInput),
                          });
                          setBudgetDraft('');
                        })
                      }
                      disabled={busy !== null}
                      className="h-8 px-3 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
                    >
                      Save Cap
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-slate-400">Hourly Budget Utilization</span>
                    <span
                      className={
                        finops.budgetUtilizationPct > 100
                          ? 'text-[#EF4444] font-semibold'
                          : 'text-slate-200'
                      }
                    >
                      {finops.budgetUtilizationPct.toFixed(1)}%
                    </span>
                  </div>
                  <div className="h-2.5 bg-[#0B0F19] border border-[#263247] rounded overflow-hidden">
                    <div
                      className={`h-full transition-all duration-300 ${
                        finops.budgetUtilizationPct > 100
                          ? 'bg-[#EF4444]'
                          : finops.budgetUtilizationPct > 75
                            ? 'bg-[#FACC15]'
                            : 'bg-[#22C55E]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(3, finops.budgetUtilizationPct))}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between pt-3 border-t border-[#263247]">
                  <div>
                    <div className="text-xs font-medium text-white">Auto-Downgrade Kill-Switch</div>
                    <div className="text-[11px] text-slate-400">
                      Automatically route runaway loops to Local Llama 3.1 (₹0)
                    </div>
                  </div>
                  <button
                    onClick={() =>
                      runAction('toggleAuto', () =>
                        updateFinOpsPolicy({
                          autoDowngradeEnabled: !finops.autoDowngradeEnabled,
                        })
                      )
                    }
                    className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                      finops.autoDowngradeEnabled
                        ? 'bg-[#0F241A] border-[#22C55E]/40 text-[#22C55E]'
                        : 'bg-[#0B0F19] border-[#263247] text-slate-400'
                    }`}
                  >
                    {finops.autoDowngradeEnabled ? 'Enabled' : 'Manual Only'}
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-white">Automatic Model Step-Down Ladder</h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Click any tier to enforce immediately — tracked via{' '}
                  <code className="font-mono text-slate-300">llm_finops_policy_actions_total</code>
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {[
                  {
                    id: 'nominal' as const,
                    title: 'Tier 0 · Nominal',
                    models: 'GPT-4o / Claude 3.5',
                    rule: '< 80% budget cap',
                    cost: 'Standard API rates',
                    accent: '#22C55E',
                  },
                  {
                    id: 'tier1_downgraded_mini' as const,
                    title: 'Tier 1 · Economy',
                    models: 'OpenAI gpt-4o-mini',
                    rule: '80% – 100% cap',
                    cost: '~85% spend reduction',
                    accent: '#FACC15',
                  },
                  {
                    id: 'tier2_local_zero_killswitch' as const,
                    title: 'Tier 2 · Kill-Switch',
                    models: 'Ollama llama-3.1',
                    rule: '> 100% cap or Loop',
                    cost: '₹0 local inference',
                    accent: '#38BDF8',
                  },
                ].map((tier) => {
                  const active = finops.activeTier === tier.id;
                  return (
                    <button
                      key={tier.id}
                      type="button"
                      onClick={() => runAction(tier.id, () => applyFinOpsDowngrade(tier.id))}
                      disabled={busy !== null}
                      className={`text-left p-3.5 rounded-md border transition-colors space-y-2 ${
                        active
                          ? 'bg-[#1B2435] border-[#38BDF8]'
                          : 'bg-[#0B0F19] border-[#263247] hover:bg-[#1B2435]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-white">{tier.title}</span>
                        {active && (
                          <span className="text-[10px] font-mono font-semibold text-[#38BDF8]">
                            ACTIVE
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-mono" style={{ color: tier.accent }}>
                        {tier.models}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Trigger: {tier.rule} · {tier.cost}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Policy Audit Trail */}
              <div className="pt-2 border-t border-[#263247] space-y-2">
                <div className="text-xs font-medium text-slate-300">Recent FinOps Policy Actions</div>
                {finops.recentEvents.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No policy downgrades triggered yet. Click &ldquo;Simulate Runaway Agent Loop&rdquo; to watch the kill-switch fire automatically.
                  </p>
                ) : (
                  <div className="divide-y divide-[#263247] border border-[#263247] rounded-md bg-[#0B0F19]">
                    {finops.recentEvents.slice(0, 4).map((ev) => (
                      <div
                        key={ev.id}
                        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-medium text-slate-100">{ev.action}</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {ev.reason} · {formatDateTime(ev.timestamp)}
                          </div>
                        </div>
                        <span className="font-mono tabular-nums font-semibold text-[#22C55E] shrink-0">
                          +₹{ev.savedInr.toFixed(2)} saved
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: AUTOMATED TRACE-TO-POSTMORTEM (DETERMINISTIC ZERO-LLM RCA)     */}
      {/* ===================================================================== */}
      {activeTab === 'rca' && (
        <div className="space-y-5">
          {/* Action Header */}
          <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <FileText className="w-4 h-4 text-[#8B5CF6]" />
                <span>Deterministic Trace-to-Postmortem Engine (Zero Paid LLM Calls)</span>
              </div>
              <p className="text-xs text-slate-400">
                Inspects live OpenTelemetry spans, Prometheus counters, Loki logs, canary drift, and FinOps savings to generate a complete SRE RCA in milliseconds.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                onClick={() => runAction('rca', generateRcaReport)}
                disabled={busy !== null}
                className="px-3.5 py-2 text-xs font-semibold bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy === 'rca' ? 'Analyzing Spans...' : 'Generate Live Incident RCA'}
              </button>
              {latestRca && (
                <>
                  <button
                    onClick={() => handleCopy('rca-md', latestRca.markdown, 'Markdown RCA')}
                    className="px-3 py-2 text-xs font-medium bg-[#1B2435] hover:bg-[#263247] text-slate-200 border border-[#263247] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === 'rca-md' ? 'Copied' : 'Copy MD'}
                  </button>
                  <button
                    onClick={handleDownloadMarkdown}
                    className="px-3 py-2 text-xs font-medium bg-[#0B0F19] hover:bg-[#1B2435] text-[#38BDF8] border border-[#263247] rounded-md inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .md
                  </button>
                </>
              )}
            </div>
          </div>

          {!latestRca ? (
            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-10 text-center space-y-3">
              <p className="text-sm text-slate-300 font-medium">
                No postmortem generated yet for the current session.
              </p>
              <p className="text-xs text-slate-400 max-w-lg mx-auto">
                Trigger an incident (Anthropic Outage, Silent Canary Drift, or Runaway Agent Loop) — or audit the current healthy baseline — and click Generate Live Incident RCA.
              </p>
              <button
                onClick={() => runAction('rca', generateRcaReport)}
                className="px-4 py-2 text-xs font-semibold bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
              >
                Generate RCA Now
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Executive Summary Card */}
              <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      {latestRca.severity === 'critical' ? (
                        <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
                      ) : latestRca.severity === 'warning' ? (
                        <AlertTriangle className="w-4 h-4 text-[#FACC15]" />
                      ) : (
                        <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                      )}
                      <h3 className="text-base font-semibold text-white">{latestRca.title}</h3>
                    </div>
                    <div className="text-xs font-mono text-slate-400">
                      {latestRca.id} · Generated {formatDateTime(latestRca.generatedAt)} · Scope:{' '}
                      {latestRca.rootCauseSpan.affectedProvider} / {latestRca.rootCauseSpan.affectedModel}
                    </div>
                  </div>
                  <span
                    className={`text-xs font-mono font-semibold uppercase ${
                      latestRca.severity === 'critical'
                        ? 'text-[#EF4444]'
                        : latestRca.severity === 'warning'
                          ? 'text-[#FACC15]'
                          : 'text-[#22C55E]'
                    }`}
                  >
                    {latestRca.severity}
                  </span>
                </div>

                <p className="text-sm text-slate-200 leading-relaxed">
                  {latestRca.executiveSummary}
                </p>

                {/* Bottleneck Span Attribution Bar */}
                <div className="bg-[#0B0F19] border border-[#263247] rounded-md p-3.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-slate-300 font-medium">
                      OTel Bottleneck Span:{' '}
                      <code className="font-mono text-[#F97316]">
                        {latestRca.rootCauseSpan.spanName}
                      </code>
                    </span>
                    <span className="font-mono tabular-nums text-slate-400">
                      {latestRca.rootCauseSpan.shareOfDurationPct}% of trace · avg{' '}
                      {formatLatencyMs(latestRca.rootCauseSpan.avgDurationMs)} · Proxy overhead{' '}
                      {latestRca.rootCauseSpan.gatewayOverheadPct}%
                    </span>
                  </div>
                  <div className="h-2.5 bg-[#151C2C] rounded overflow-hidden flex">
                    <div
                      className="bg-[#F97316]"
                      style={{ width: `${latestRca.rootCauseSpan.shareOfDurationPct}%` }}
                    />
                    <div
                      className="bg-[#38BDF8]"
                      style={{ width: `${latestRca.rootCauseSpan.gatewayOverheadPct}%` }}
                    />
                  </div>
                </div>

                {/* Impact Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 text-xs">
                  <div className="bg-[#0B0F19] border border-[#263247] rounded-md p-3">
                    <div className="text-slate-400">Error Rate / p95</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-white mt-1">
                      {latestRca.impactMetrics.errorRatePct.toFixed(2)}% ·{' '}
                      {formatLatencyMs(latestRca.impactMetrics.p95LatencyMs)}
                    </div>
                  </div>
                  <div className="bg-[#0B0F19] border border-[#263247] rounded-md p-3">
                    <div className="text-slate-400">Schema Validity</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-[#38BDF8] mt-1">
                      {latestRca.impactMetrics.schemaValidityPct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="bg-[#0B0F19] border border-[#263247] rounded-md p-3">
                    <div className="text-slate-400">Failed-Call Waste</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-[#F97316] mt-1">
                      {formatNumber(latestRca.impactMetrics.wastedTokens)} tok (₹
                      {latestRca.impactMetrics.wastedCostInr.toFixed(2)})
                    </div>
                  </div>
                  <div className="bg-[#0B0F19] border border-[#263247] rounded-md p-3">
                    <div className="text-slate-400">Prevented Spend</div>
                    <div className="font-mono tabular-nums text-sm font-bold text-[#22C55E] mt-1">
                      ₹{latestRca.impactMetrics.preventedSpendInr.toFixed(2)}
                    </div>
                  </div>
                </div>
              </div>

              {/* Correlated Traces + PromQL Verification Queries */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-3">
                  <h3 className="text-sm font-semibold text-white">
                    Correlated OpenTelemetry Evidence
                  </h3>
                  <div className="divide-y divide-[#263247] border border-[#263247] rounded-md bg-[#0B0F19]">
                    {latestRca.correlatedTraces.map((tr) => (
                      <button
                        key={tr.traceId}
                        onClick={() => navigateToTrace(tr.traceId)}
                        className="w-full px-3 py-2.5 text-left hover:bg-[#151C2C] transition-colors flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-mono text-slate-100 truncate">
                            {tr.traceId.slice(0, 16)}… · {tr.model}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{tr.reason}</div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 font-mono tabular-nums">
                          <span
                            className={
                              tr.status === 'ERROR' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                            }
                          >
                            {formatLatencyMs(tr.durationMs)}
                          </span>
                          <ArrowUpRight className="w-3.5 h-3.5 text-[#8B5CF6]" />
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="pt-2 space-y-1.5">
                    <div className="text-xs font-medium text-slate-300">Recommended Remediation</div>
                    <ol className="text-xs text-slate-300 space-y-1.5 list-decimal list-inside">
                      {latestRca.remediationSteps.map((step) => (
                        <li key={step} className="leading-relaxed">
                          {step}
                        </li>
                      ))}
                    </ol>
                  </div>
                </div>

                <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <Terminal className="w-4 h-4 text-[#F97316]" />
                    <h3 className="text-sm font-semibold text-white">
                      Grafana Verification PromQL Queries
                    </h3>
                  </div>
                  <div className="space-y-3">
                    {latestRca.promqlQueries.map((pq, idx) => (
                      <div
                        key={pq.title}
                        className="bg-[#0B0F19] border border-[#263247] rounded-md p-3 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="text-slate-300 font-medium">{pq.title}</span>
                          <button
                            onClick={() => handleCopy(`pq-${idx}`, pq.query, 'PromQL query')}
                            className="text-[11px] text-[#38BDF8] hover:underline inline-flex items-center gap-1"
                          >
                            <Copy className="w-3 h-3" />
                            {copiedId === `pq-${idx}` ? 'Copied' : 'Copy'}
                          </button>
                        </div>
                        <pre className="text-[11px] font-mono text-[#F97316] whitespace-pre-wrap break-all">
                          {pq.query}
                        </pre>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
