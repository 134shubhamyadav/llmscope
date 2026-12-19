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
  Sparkles,
  Terminal,
  Bot,
  Info,
  ShieldAlert,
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
import {
  Button,
  EmptyState,
  Input,
  NoticeBanner,
  PageHeader,
  Panel,
  PanelHeader,
  Select,
  Skeleton,
  TabBar,
  TabPanelTransition,
  CHART_TOOLTIP_STYLE,
  CHART_GRID_STROKE,
  CHART_AXIS_STROKE,
} from '../components/ui';
import type { ProviderId } from '../types/telemetry';
import { formatDateTime, formatLatencyMs, formatNumber, providerDisplayName } from '../utils/format';

type ReliabilityTab = 'investigator' | 'canary' | 'finops' | 'rca';

export function ReliabilityPage() {
  const {
    reliability,
    providers,
    triggerPromptDrift,
    rollbackPromptCanary,
    promotePromptCanary,
    updateFinOpsPolicy,
    triggerRunawayAgent,
    resetFinOpsKillSwitch,
    generateAutomatedRca,
    investigateIncidentWithAI,
    activateFailover,
    resetIncident,
    navigateToTrace,
    navigateToRequest,
    pushToast,
  } = useTelemetry();

  const [activeTab, setActiveTab] = useState<ReliabilityTab>('investigator');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const tabOrder: ReliabilityTab[] = ['investigator', 'canary', 'finops', 'rca'];
  const handleTabChange = (next: ReliabilityTab) => {
    setTabDirection(tabOrder.indexOf(next) >= tabOrder.indexOf(activeTab) ? 1 : -1);
    setActiveTab(next);
  };
  const [busy, setBusy] = useState<string | null>(null);
  const [budgetDraft, setBudgetDraft] = useState<string>('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [focusQuestion, setFocusQuestion] = useState('');
  const [selectedProvider, setSelectedProvider] = useState<ProviderId | 'auto'>('auto');

  if (!reliability) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-52 w-full" />
      </div>
    );
  }

  const { canary, finops, latestRca, latestAiInvestigation } = reliability;
  const currentBudgetInput = budgetDraft !== '' ? budgetDraft : String(finops.hourlyBudgetCapInr);
  const configuredLive = providers.filter((p) => p.credentialsConfigured);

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

  const handleApproveAction = async (
    key?: 'activate_failover' | 'rollback_canary' | 'reset_incident'
  ) => {
    if (!key) return;
    if (key === 'activate_failover') {
      await runAction('approve_fo', () => activateFailover('ollama'));
    } else if (key === 'rollback_canary') {
      await runAction('approve_rb', rollbackPromptCanary);
    } else if (key === 'reset_incident') {
      await runAction('approve_rs', resetIncident);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Reliability, FinOps & Incident Investigation"
        description="AI-assisted telemetry investigation, prompt canary drift detection, FinOps budget kill-switch, and deterministic RCA."
      />

      <TabBar<ReliabilityTab>
        layoutId="reliability-tabs"
        value={activeTab}
        onChange={handleTabChange}
        tabs={[
          { id: 'investigator', label: 'AI Investigator', icon: Bot },
          {
            id: 'canary',
            label: 'Prompt Canary',
            icon: GitBranch,
            alert: canary.silentDriftDetected,
          },
          {
            id: 'finops',
            label: 'FinOps Kill-Switch',
            icon: Flame,
            alert: finops.runawayLoopActive,
          },
          { id: 'rca', label: 'Deterministic RCA', icon: FileText },
        ]}
      />

      <TabPanelTransition tabKey={activeTab} direction={tabDirection}>
      {/* TAB 1: AI-ASSISTED INCIDENT INVESTIGATOR */}
      {activeTab === 'investigator' && (
        <div className="space-y-5">
          <Panel padded className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F8]">
                  <Bot className="w-4 h-4 text-[#9B90FF]" />
                  <span>AI-Powered Incident Investigation</span>
                </div>
                <p className="text-xs text-[#9BA3B5] max-w-2xl leading-relaxed">
                  Inspects real sanitized telemetry (failed requests, correlated traces, redacted
                  logs, and active alerts). Strictly separates observed facts from root-cause
                  hypotheses and requires manual approval before any state-changing action.
                </p>
              </div>
              <span
                className={`text-xs font-mono ${
                  configuredLive.length > 0 ? 'text-[#22C55E]' : 'text-[#F59E0B]'
                }`}
              >
                {configuredLive.length > 0
                  ? `Live AI Ready (${configuredLive.map((p) => p.name).join(', ')})`
                  : 'No Live Key · Deterministic Fallback'}
              </span>
            </div>

            <div className="flex flex-col md:flex-row gap-2.5">
              <Input
                type="text"
                value={focusQuestion}
                onChange={(e) => setFocusQuestion(e.target.value)}
                placeholder="Optional focus (e.g. Why did p95 latency spike or which provider is throwing 504s?)"
                className="flex-1 h-9"
              />
              <Select
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value as ProviderId | 'auto')}
                className="h-9"
              >
                <option value="auto">Auto-select configured provider</option>
                {providers.map((p) => (
                  <option key={p.id} value={p.id} disabled={!p.credentialsConfigured}>
                    {p.name} {p.credentialsConfigured ? '(Live)' : '(Unconfigured)'}
                  </option>
                ))}
              </Select>
              <Button
                variant="primary"
                size="md"
                loading={busy === 'ai_inv'}
                disabled={busy !== null}
                onClick={() =>
                  runAction('ai_inv', () =>
                    investigateIncidentWithAI({
                      preferredProvider:
                        selectedProvider === 'auto' ? undefined : selectedProvider,
                      focusQuestion: focusQuestion.trim() || undefined,
                    })
                  )
                }
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy === 'ai_inv' ? 'Investigating…' : 'Investigate Telemetry'}
              </Button>
            </div>
          </Panel>

          {latestAiInvestigation ? (
            <Panel>
              <PanelHeader
                title={
                  <span className="inline-flex flex-wrap items-center gap-2.5">
                    <span>Investigation Report ({latestAiInvestigation.id})</span>
                    <span className="text-xs font-mono font-normal text-[#38BDF8]">
                      {latestAiInvestigation.mode === 'ai_live'
                        ? `${latestAiInvestigation.providerUsed} / ${latestAiInvestigation.modelUsed}`
                        : 'Deterministic Telemetry Correlator'}
                    </span>
                  </span>
                }
                description={
                  <span className="font-mono">
                    Generated {formatDateTime(latestAiInvestigation.generatedAt)}
                  </span>
                }
                right={
                  <div className="text-xs font-mono text-[#9BA3B5]">
                    Confidence:{' '}
                    <span
                      className={`uppercase font-semibold ${
                        latestAiInvestigation.confidenceLevel === 'high'
                          ? 'text-[#22C55E]'
                          : latestAiInvestigation.confidenceLevel === 'medium'
                            ? 'text-[#F59E0B]'
                            : 'text-[#9BA3B5]'
                      }`}
                    >
                      {latestAiInvestigation.confidenceLevel}
                    </span>
                  </div>
                }
              />

              <div className="p-5 space-y-5">
                <p className="text-sm text-[#F3F4F8] leading-relaxed">
                  {latestAiInvestigation.summary}
                </p>

                <div className="p-3 bg-[#090A0F] border border-white/[0.08] rounded-[8px] flex items-start gap-2 text-xs text-[#9BA3B5]">
                  <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" />
                  <span>{latestAiInvestigation.disclaimer}</span>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] p-4 space-y-2.5">
                    <div className="text-[11px] font-semibold text-[#22C55E] uppercase tracking-[0.06em]">
                      Observed Facts (Verified Telemetry)
                    </div>
                    <ul className="text-xs text-[#C8CFDE] space-y-1.5 list-disc list-inside">
                      {latestAiInvestigation.observedSymptoms.map((s, idx) => (
                        <li key={idx} className="leading-relaxed">
                          {s}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] p-4 space-y-2.5">
                    <div className="text-[11px] font-semibold text-[#F59E0B] uppercase tracking-[0.06em]">
                      Suspected Root Cause (Hypothesis)
                    </div>
                    <p className="text-xs text-[#E2E6F0] leading-relaxed">
                      {latestAiInvestigation.suspectedRootCause}
                    </p>
                  </div>
                </div>

                {/* Evidence Links */}
                {latestAiInvestigation.relevantEvidence.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#F3F4F8]">
                      Supporting Evidence ({latestAiInvestigation.relevantEvidence.length})
                    </div>
                    <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-[8px] bg-[#090A0F]">
                      {latestAiInvestigation.relevantEvidence.map((ev, idx) => (
                        <div
                          key={idx}
                          className="px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div className="min-w-0">
                            <span className="font-mono uppercase text-[11px] text-[#38BDF8] mr-2">
                              [{ev.type}]
                            </span>
                            <span className="text-[#E2E6F0]">{ev.detail}</span>
                          </div>
                          {ev.type === 'trace' && (
                            <button
                              type="button"
                              onClick={() => navigateToTrace(ev.referenceId)}
                              className="text-[11px] font-mono text-[#9B90FF] hover:underline inline-flex items-center gap-1 shrink-0"
                            >
                              {ev.referenceId.slice(0, 14)}…
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                          {ev.type === 'request' && (
                            <button
                              type="button"
                              onClick={() => navigateToRequest(ev.referenceId)}
                              className="text-[11px] font-mono text-[#38BDF8] hover:underline inline-flex items-center gap-1 shrink-0"
                            >
                              {ev.referenceId}
                              <ArrowUpRight className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Approval-Gated Recommended Actions */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#F3F4F8]">
                    Recommended Actions (Human Approval Required for State Changes)
                  </div>
                  <div className="space-y-2">
                    {latestAiInvestigation.recommendedActions.map((act, idx) => (
                      <div
                        key={idx}
                        className="p-3 bg-[#090A0F] border border-white/[0.08] rounded-[8px] flex flex-wrap items-center justify-between gap-3 text-xs"
                      >
                        <div className="text-[#E2E6F0] leading-relaxed flex-1">
                          {idx + 1}. {act.action}
                        </div>
                        {act.requiresApproval && act.suggestedActionKey && (
                          <Button
                            variant="warning"
                            size="xs"
                            disabled={busy !== null}
                            onClick={() => handleApproveAction(act.suggestedActionKey)}
                          >
                            Approve &amp; Execute
                          </Button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </Panel>
          ) : (
            <Panel>
              <EmptyState
                icon={Bot}
                title="No incident investigation run yet"
                description='Click "Investigate Telemetry" above to correlate recent failures, traces, redacted logs, and firing alerts into an evidence-backed root-cause report.'
              />
            </Panel>
          )}
        </div>
      )}

      {/* TAB 2: SILENT HTTP-200 DRIFT & PROMPT CANARY MONITOR */}
      {activeTab === 'canary' && (
        <div className="space-y-5">
          {canary.silentDriftDetected ? (
            <NoticeBanner
              tone="danger"
              title={`Silent AI Failure Detected — HTTP 200 OK (${canary.versions.canary.http200Pct}%), JSON Schema Validity Dropped to ${canary.versions.canary.jsonSchemaValidPct}%`}
              actions={
                <Button
                  variant="success"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => runAction('rollback', rollbackPromptCanary)}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Rollback to v1.2-stable
                </Button>
              }
            >
              <ul className="space-y-0.5 list-disc list-inside mt-1">
                {canary.driftReasons.map((reason) => (
                  <li key={reason}>{reason}</li>
                ))}
              </ul>
            </NoticeBanner>
          ) : (
            <NoticeBanner
              tone="success"
              title={`Production Prompt Healthy · Active: ${canary.activeProductionVersion}`}
              actions={
                <>
                  <Button
                    variant="warning"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => runAction('drift', triggerPromptDrift)}
                  >
                    <GitBranch className="w-3.5 h-3.5" />
                    Simulate Canary Drift
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => runAction('promote', promotePromptCanary)}
                  >
                    Promote v1.3-canary
                  </Button>
                </>
              }
            >
              {canary.lastActionSummary}
            </NoticeBanner>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {[canary.versions.stable, canary.versions.canary].map((ver) => {
              const degraded = ver.version === 'v1.3-canary' && canary.silentDriftDetected;
              return (
                <Panel
                  key={ver.version}
                  className={degraded ? 'border-[#EF4444]/45' : ''}
                >
                  <div className="px-5 py-4 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        {degraded && <ShieldAlert className="w-4 h-4 text-[#EF4444]" />}
                        <h3 className="text-sm font-semibold text-[#F3F4F8] font-mono">
                          {ver.version}
                        </h3>
                        <span className="text-xs font-mono text-[#9BA3B5]">
                          · {ver.trafficSharePct}% traffic
                        </span>
                      </div>
                      <p className="text-xs text-[#9BA3B5] mt-1">{ver.systemPromptSummary}</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-[#687185] shrink-0">
                      {formatNumber(ver.requests)} reqs
                    </span>
                  </div>

                  <div className="bg-white/[0.06] grid grid-cols-3 gap-px border-t border-white/[0.075] text-xs">
                    <div className="bg-[#0D0F16] px-4 py-3">
                      <div className="text-[#687185]">HTTP 200</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#22C55E] mt-0.5">
                        {ver.http200Pct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bg-[#0D0F16] px-4 py-3">
                      <div className="text-[#687185]">Schema Valid</div>
                      <div
                        className={`font-mono tabular-nums text-base font-semibold mt-0.5 ${
                          ver.jsonSchemaValidPct < 90 ? 'text-[#EF4444]' : 'text-[#38BDF8]'
                        }`}
                      >
                        {ver.jsonSchemaValidPct.toFixed(1)}%
                      </div>
                    </div>
                    <div className="bg-[#0D0F16] px-4 py-3">
                      <div className="text-[#687185]">Cost / Valid</div>
                      <div className="font-mono tabular-nums text-base font-semibold text-[#F3F4F8] mt-0.5">
                        ₹{ver.costPerValidResponseInr.toFixed(3)}
                      </div>
                    </div>
                  </div>
                </Panel>
              );
            })}
          </div>

          <Panel>
            <PanelHeader
              title="HTTP 200 OK vs JSON Schema Validity (%)"
              description="Traditional HTTP monitors stay green even when semantic output formatting regresses"
            />
            <div className="p-4 sm:p-5 h-64">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={canary.history} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={CHART_GRID_STROKE}
                    vertical={false}
                  />
                  <XAxis
                    dataKey="label"
                    stroke={CHART_AXIS_STROKE}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    domain={[40, 100]}
                    stroke={CHART_AXIS_STROKE}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                  <Legend wrapperStyle={{ fontSize: '12px', color: '#9BA3B5' }} />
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
                    strokeWidth={2.25}
                    dot={{ r: 3.5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </Panel>
        </div>
      )}

      {/* TAB 3: RUNAWAY AGENT DETECTOR & FINOPS BUDGET KILL-SWITCH */}
      {activeTab === 'finops' && (
        <div className="space-y-5">
          <NoticeBanner
            tone={
              finops.activeTier === 'tier2_local_zero_killswitch'
                ? 'info'
                : finops.runawayLoopActive
                  ? 'danger'
                  : 'success'
            }
            title={finops.activeRoutingLabel}
            actions={
              <>
                <Button
                  variant="warning"
                  size="sm"
                  disabled={busy !== null}
                  onClick={() => runAction('runaway', triggerRunawayAgent)}
                >
                  <Flame className="w-3.5 h-3.5" />
                  Simulate Runaway Loop
                </Button>
                {(finops.activeTier !== 'nominal' || finops.runawayLoopActive) && (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => runAction('resetFinops', resetFinOpsKillSwitch)}
                  >
                    Restore Nominal
                  </Button>
                )}
              </>
            }
          >
            {finops.runawayLoopActive
              ? `Runaway agent "${finops.runawayAgentName}" detected (${finops.duplicatePromptStreak} duplicate retries).`
              : 'Monitoring hourly spend and duplicate prompt streaks against budget cap.'}
          </NoticeBanner>

          {/* Unified 4-Cell Hairline FinOps Strip */}
          <section className="border border-white/[0.08] rounded-[10px] overflow-hidden bg-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px">
            <div className="bg-[#11131B] px-4 py-4 space-y-1">
              <div className="text-xs text-[#9BA3B5]">Current Hourly Burn</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F3F4F8]">
                ₹{finops.currentHourlyBurnInr.toFixed(2)}/hr
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#687185]">
                {finops.budgetUtilizationPct.toFixed(1)}% of ₹{finops.hourlyBudgetCapInr}/hr
              </div>
            </div>
            <div className="bg-[#11131B] px-4 py-4 space-y-1">
              <div className="text-xs text-[#9BA3B5]">Prevented Spend</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#22C55E]">
                ₹{finops.preventedSpendInr.toFixed(2)}
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[#687185]">
                {formatNumber(finops.downgradedRequests)} downgraded
              </div>
            </div>
            <div className="bg-[#11131B] px-4 py-4 space-y-1">
              <div className="text-xs text-[#9BA3B5]">Duplicate Streak</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F59E0B]">
                {finops.duplicatePromptStreak}
              </div>
              <div className="text-[11px] text-[#687185] truncate">
                {finops.runawayAgentName || 'Nominal'}
              </div>
            </div>
            <div className="bg-[#11131B] px-4 py-4 space-y-1">
              <div className="text-xs text-[#9BA3B5]">Projected 24h Run Rate</div>
              <div className="text-[22px] font-semibold font-mono tabular-nums text-[#38BDF8]">
                ₹{finops.projectedDailyBurnInr.toFixed(0)}/day
              </div>
              <div className="text-[11px] font-mono text-[#687185]">
                llm_budget_utilization_ratio
              </div>
            </div>
          </section>

          <Panel>
            <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.075]">
              <div className="flex flex-wrap items-center gap-2.5">
                <label className="text-xs text-[#C8CFDE] font-medium">Hourly Cap (₹):</label>
                <Input
                  type="number"
                  min={20}
                  max={50000}
                  value={currentBudgetInput}
                  onChange={(e) => setBudgetDraft(e.target.value)}
                  className="w-28 h-8 font-mono tabular-nums"
                />
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    runAction('cap', async () => {
                      await updateFinOpsPolicy({ hourlyBudgetCapInr: Number(currentBudgetInput) });
                      setBudgetDraft('');
                    })
                  }
                >
                  Save Cap
                </Button>
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  runAction('toggleAuto', () =>
                    updateFinOpsPolicy({ autoDowngradeEnabled: !finops.autoDowngradeEnabled })
                  )
                }
                className={
                  finops.autoDowngradeEnabled
                    ? 'bg-[#0C1914] border-[#22C55E]/35 text-[#22C55E]'
                    : ''
                }
              >
                Auto-Downgrade: {finops.autoDowngradeEnabled ? 'Enabled' : 'Manual Only'}
              </Button>
            </div>

            {finops.recentEvents.length > 0 && (
              <div className="divide-y divide-white/[0.06]">
                {finops.recentEvents.slice(0, 5).map((ev) => (
                  <div
                    key={ev.id}
                    className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-medium text-[#F3F4F8]">{ev.action}</div>
                      <div className="text-[11px] text-[#9BA3B5] mt-0.5">
                        {ev.reason} · {formatDateTime(ev.timestamp)}
                      </div>
                    </div>
                    <span className="font-mono tabular-nums text-[#22C55E] font-medium">
                      +₹{ev.savedInr.toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* TAB 4: DETERMINISTIC TRACE-TO-POSTMORTEM */}
      {activeTab === 'rca' && (
        <div className="space-y-5">
          <Panel padded className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#F3F4F8]">
                <FileText className="w-4 h-4 text-[#9B90FF]" />
                <span>Deterministic Trace-to-Postmortem Engine (Zero LLM Calls)</span>
              </div>
              <p className="text-xs text-[#9BA3B5]">
                Correlates OpenTelemetry spans, Prometheus PromQL queries, and Loki logs locally
                without external model calls.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                variant="primary"
                size="sm"
                loading={busy === 'rca'}
                disabled={busy !== null}
                onClick={() => runAction('rca', generateAutomatedRca)}
              >
                <Sparkles className="w-3.5 h-3.5" />
                {busy === 'rca' ? 'Analyzing…' : 'Generate Deterministic RCA'}
              </Button>
              {latestRca && (
                <>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleCopy('rca-md', latestRca.markdown, 'Markdown RCA')}
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === 'rca-md' ? 'Copied' : 'Copy MD'}
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={handleDownloadMarkdown}
                    className="text-[#38BDF8]"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download .md
                  </Button>
                </>
              )}
            </div>
          </Panel>

          {!latestRca ? (
            <Panel>
              <EmptyState
                icon={FileText}
                title="No deterministic postmortem generated yet"
                description="Generate an automated RCA report correlating traces, logs, and PromQL queries locally."
                action={
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => runAction('rca', generateAutomatedRca)}
                  >
                    Generate RCA Now
                  </Button>
                }
              />
            </Panel>
          ) : (
            <Panel>
              <PanelHeader
                title={
                  <span className="inline-flex items-center gap-2">
                    {latestRca.severity === 'critical' ? (
                      <AlertTriangle className="w-4 h-4 text-[#EF4444]" />
                    ) : latestRca.severity === 'warning' ? (
                      <AlertTriangle className="w-4 h-4 text-[#F59E0B]" />
                    ) : (
                      <CheckCircle2 className="w-4 h-4 text-[#22C55E]" />
                    )}
                    <span>{latestRca.title}</span>
                  </span>
                }
                description={
                  <span className="font-mono">
                    {latestRca.id} · {formatDateTime(latestRca.generatedAt)} ·{' '}
                    {providerDisplayName(latestRca.rootCauseSpan.affectedProvider as ProviderId)} /{' '}
                    {latestRca.rootCauseSpan.affectedModel}
                  </span>
                }
                right={
                  <span className="text-xs font-mono uppercase font-semibold text-[#38BDF8]">
                    {latestRca.severity}
                  </span>
                }
              />

              <div className="p-5 space-y-5">
                <p className="text-sm text-[#E2E6F0] leading-relaxed">
                  {latestRca.executiveSummary}
                </p>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-[#F3F4F8]">Correlated Traces</div>
                    <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-[8px] bg-[#090A0F]">
                      {latestRca.correlatedTraces.map((tr) => (
                        <button
                          key={tr.traceId}
                          type="button"
                          onClick={() => navigateToTrace(tr.traceId)}
                          className="w-full px-3.5 py-2.5 text-left hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="font-mono text-[#E2E6F0] truncate">
                            {tr.traceId.slice(0, 16)}… · {tr.model}
                          </span>
                          <span className="font-mono tabular-nums text-[#38BDF8] shrink-0">
                            {formatLatencyMs(tr.durationMs)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[#F3F4F8]">
                      <Terminal className="w-3.5 h-3.5 text-[#F59E0B]" />
                      <span>Verification PromQL Queries</span>
                    </div>
                    <div className="space-y-2">
                      {latestRca.promqlQueries.map((pq, idx) => (
                        <div
                          key={pq.title}
                          className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] p-3 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-[#C8CFDE] font-medium">{pq.title}</span>
                            <button
                              type="button"
                              onClick={() => handleCopy(`pq-${idx}`, pq.query, 'PromQL')}
                              className="text-[#38BDF8] hover:underline font-medium"
                            >
                              {copiedId === `pq-${idx}` ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <pre className="text-[11px] font-mono text-[#F59E0B] whitespace-pre-wrap break-all">
                            {pq.query}
                          </pre>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </Panel>
          )}
        </div>
      )}
      </TabPanelTransition>
    </div>
  );
}
