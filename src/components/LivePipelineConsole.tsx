import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Send,
  ShieldAlert,
  Lock,
  Flame,
  Zap,
  ArrowUpRight,
  GitBranch,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Radio,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import { Button, Input, Panel, PanelHeader, Select, StreamingWaveIndicator } from './ui';
import type { LLMRequestRecord, ProviderId } from '../types/telemetry';
import { formatLatencyMs, formatNumber, providerDisplayName } from '../utils/format';

const MODEL_OPTIONS: Array<{ provider: ProviderId; model: string; label: string }> = [
  { provider: 'openai', model: 'gpt-4o-mini', label: 'OpenAI · gpt-4o-mini' },
  { provider: 'groq', model: 'llama-3.3-70b-versatile', label: 'Groq · llama-3.3-70b-versatile' },
  { provider: 'openrouter', model: 'openai/gpt-4o-mini', label: 'OpenRouter · openai/gpt-4o-mini' },
  { provider: 'ollama', model: 'llama3.1', label: 'Ollama · llama3.1 (Local ₹0)' },
];

export function LivePipelineConsole() {
  const {
    overview,
    requests,
    settings,
    providerFilter,
    setProviderFilter,
    setModelFilter,
    liveStreamEnabled,
    setLiveStreamEnabled,
    lastLiveEvent,
    livePulseCount,
    runLiveProbe,
    navigateToTrace,
  } = useTelemetry();

  const [prompt, setPrompt] = useState('');
  const [selectedTarget, setSelectedTarget] = useState('openai:gpt-4o-mini');
  const [probing, setProbing] = useState<string | null>(null);
  const [lastProbeResult, setLastProbeResult] = useState<{
    request: LLMRequestRecord;
    preview: string;
    scenario: string;
  } | null>(null);

  const incidentActive = overview?.incidentActive || false;
  const failoverActive = overview?.failoverState?.active || false;
  const failoverTarget = overview?.failoverState?.toProvider || 'ollama';

  const providerStatsMap = useMemo(() => {
    const map: Record<
      ProviderId,
      { requests: number; avgLatencyMs: number; errorRatePct: number; costInr: number }
    > = {
      openai: { requests: 0, avgLatencyMs: 0, errorRatePct: 0, costInr: 0 },
      groq: { requests: 0, avgLatencyMs: 0, errorRatePct: 0, costInr: 0 },
      openrouter: { requests: 0, avgLatencyMs: 0, errorRatePct: 0, costInr: 0 },
      ollama: { requests: 0, avgLatencyMs: 0, errorRatePct: 0, costInr: 0 },
    };
    for (const item of overview?.providerBreakdown || []) {
      map[item.provider] = {
        requests: item.requests,
        avgLatencyMs: item.avgLatencyMs,
        errorRatePct: item.errorRatePct,
        costInr: item.costInr,
      };
    }
    return map;
  }, [overview]);

  const activeProvider: ProviderId = lastLiveEvent?.provider || 'openai';
  const activeIsError = lastLiveEvent?.status === 'error';
  const activeIsFlagged = lastLiveEvent?.guardrail?.status === 'flagged';
  const activeIsFailover = Boolean(lastLiveEvent?.failoverFrom);

  const pulseColor = activeIsError
    ? '#EF4444'
    : activeIsFlagged
      ? '#F59E0B'
      : activeIsFailover
        ? '#38BDF8'
        : activeProvider === 'openai'
          ? '#7C6FF7'
          : activeProvider === 'groq'
            ? '#38BDF8'
            : activeProvider === 'openrouter'
              ? '#F59E0B'
              : '#22C55E';

  const handleToggleProviderNode = (pid: ProviderId) => {
    if (providerFilter === pid) {
      setProviderFilter('all');
      setModelFilter('all');
    } else {
      setProviderFilter(pid);
      setModelFilter('all');
    }
  };

  const executeProbe = async (
    scenario: 'normal' | 'pii_leak' | 'prompt_injection' | 'timeout_spike' | 'traffic_burst'
  ) => {
    setProbing(scenario);
    try {
      const [prov, mod] = selectedTarget.split(':') as [ProviderId, string];
      const res = await runLiveProbe({
        prompt: scenario === 'normal' ? prompt : undefined,
        provider: scenario === 'timeout_spike' ? 'openrouter' : prov,
        model: scenario === 'timeout_spike' ? 'openai/gpt-4o-mini' : mod,
        scenario,
      });
      if (res && res.requests.length > 0) {
        setLastProbeResult({
          request: res.requests[0],
          preview: res.responsePreview,
          scenario: res.scenario,
        });
        if (scenario === 'normal') setPrompt('');
      }
    } finally {
      setProbing(null);
    }
  };

  const liveTail = requests.slice(0, 5);

  const providerY: Record<ProviderId, number> = {
    openai: 44,
    groq: 108,
    openrouter: 172,
    ollama: 236,
  };

  const targetY = providerY[activeProvider];

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left 7 cols: Interactive Multi-Provider Routing Topology */}
      <Panel className="xl:col-span-7 flex flex-col justify-between">
        <PanelHeader
          title="Multi-Provider Routing Topology"
          description="Click any provider node to filter dashboard · OpenAI, Groq, OpenRouter, and Ollama"
          right={
            <div className="flex items-center gap-2.5 text-xs">
              {providerFilter !== 'all' && (
                <button
                  type="button"
                  onClick={() => {
                    setProviderFilter('all');
                    setModelFilter('all');
                  }}
                  className="text-[#38BDF8] hover:underline font-medium"
                >
                  Clear ({providerDisplayName(providerFilter)})
                </button>
              )}
              {settings.demoMode ? (
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => setLiveStreamEnabled(!liveStreamEnabled)}
                  className={
                    liveStreamEnabled
                      ? 'bg-[#0C1914] border-[#22C55E]/35 text-[#22C55E] hover:bg-[#10241C]'
                      : ''
                  }
                >
                  <Radio className="w-3 h-3" />
                  <span>{liveStreamEnabled ? 'Demo Stream Active' : 'Stream Paused'}</span>
                </Button>
              ) : (
                <span className="font-mono text-[11px] text-[#22C55E]">LIVE CAPTURE</span>
              )}
            </div>
          }
        />

        {/* SVG Interactive Architecture Canvas */}
        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
          <div className="relative bg-[#090A0F] border border-white/[0.075] rounded-[8px] p-3 overflow-x-auto">
            <svg
              viewBox="0 0 700 284"
              className="w-full min-w-[540px] h-[254px] select-none"
              role="img"
              aria-label="Multi-provider LLM routing topology through LLMScope gateway to OpenAI, Groq, OpenRouter, and Ollama"
            >
              <defs>
                <pattern id="topo-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                  <path
                    d="M 28 0 L 0 0 0 28"
                    fill="none"
                    stroke="rgba(255,255,255,0.035)"
                    strokeWidth="0.7"
                  />
                </pattern>
              </defs>
              <rect width="700" height="284" fill="url(#topo-grid)" rx="6" />

              {/* Client -> Gateway */}
              <path
                d="M 112 142 L 190 142"
                stroke="rgba(255,255,255,0.18)"
                strokeWidth="1.8"
                fill="none"
              />

              {/* Gateway -> 4 Providers */}
              <path
                d="M 322 142 C 358 142, 358 44, 394 44"
                stroke={providerFilter === 'openai' ? '#7C6FF7' : 'rgba(255,255,255,0.16)'}
                strokeWidth={providerFilter === 'openai' ? '2.4' : '1.5'}
                fill="none"
              />
              <path
                d="M 322 142 C 358 142, 358 108, 394 108"
                stroke={providerFilter === 'groq' ? '#38BDF8' : 'rgba(255,255,255,0.16)'}
                strokeWidth={providerFilter === 'groq' ? '2.4' : '1.5'}
                fill="none"
              />
              <path
                d="M 322 142 C 358 142, 358 172, 394 172"
                stroke={
                  incidentActive
                    ? '#EF4444'
                    : failoverActive
                      ? 'rgba(255,255,255,0.12)'
                      : providerFilter === 'openrouter'
                        ? '#F59E0B'
                        : 'rgba(255,255,255,0.16)'
                }
                strokeWidth={incidentActive ? '2.4' : '1.5'}
                strokeDasharray={failoverActive ? '5 4' : undefined}
                fill="none"
              />
              <path
                d="M 322 142 C 358 142, 358 236, 394 236"
                stroke={
                  failoverActive && failoverTarget === 'ollama'
                    ? '#38BDF8'
                    : providerFilter === 'ollama'
                      ? '#22C55E'
                      : 'rgba(255,255,255,0.16)'
                }
                strokeWidth={failoverActive && failoverTarget === 'ollama' ? '2.4' : '1.5'}
                fill="none"
              />

              {/* Providers -> OTel Stack */}
              {[44, 108, 172, 236].map((yPos, idx) => (
                <path
                  key={idx}
                  d={`M 548 ${yPos} C 574 ${yPos}, 574 142, 594 142`}
                  stroke={idx === 2 && incidentActive ? '#EF4444' : 'rgba(255,255,255,0.15)'}
                  strokeWidth="1.4"
                  fill="none"
                />
              ))}

              {/* Animated packet when a real or demo request arrives */}
              {livePulseCount > 0 && (
                <g key={`pulse-${livePulseCount}`}>
                  <motion.circle
                    r="3.8"
                    fill={pulseColor}
                    initial={{ cx: 112, cy: 142, opacity: 1 }}
                    animate={{ cx: 190, cy: 142, opacity: [1, 1, 0] }}
                    transition={{ duration: 0.35, ease: 'easeOut' }}
                  />
                  <motion.circle
                    r="4.2"
                    fill={pulseColor}
                    initial={{ cx: 322, cy: 142, opacity: 0 }}
                    animate={{
                      cx: [322, 358, 394],
                      cy: [142, (142 + targetY) / 2, targetY],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{ duration: 0.45, delay: 0.25, ease: 'easeOut' }}
                  />
                  <motion.circle
                    r="3.8"
                    fill={pulseColor}
                    initial={{ cx: 548, cy: targetY, opacity: 0 }}
                    animate={{
                      cx: [548, 574, 594],
                      cy: [targetY, (targetY + 142) / 2, 142],
                      opacity: [0, 1, 1, 0],
                    }}
                    transition={{ duration: 0.4, delay: 0.62, ease: 'easeOut' }}
                  />
                </g>
              )}

              {/* Node 1: Clients */}
              <g transform="translate(12, 112)">
                <rect
                  width="100"
                  height="60"
                  rx="7"
                  fill="#11131B"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="1.1"
                />
                <text x="12" y="26" fill="#F3F4F8" fontSize="11" fontWeight="600">
                  AI Clients
                </text>
                <text
                  x="12"
                  y="43"
                  fill="#9BA3B5"
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  API · Playground
                </text>
              </g>

              {/* Node 2: LLMScope Gateway */}
              <g transform="translate(190, 102)">
                <rect
                  width="132"
                  height="80"
                  rx="7"
                  fill="#151824"
                  stroke={failoverActive ? '#38BDF8' : '#7C6FF7'}
                  strokeWidth="1.5"
                />
                <text x="12" y="25" fill="#F3F4F8" fontSize="11.5" fontWeight="700">
                  LLMScope Core
                </text>
                <text x="12" y="43" fill="#9BA3B5" fontSize="9.5">
                  Router · Guardrails
                </text>
                <text
                  x="12"
                  y="63"
                  fill={failoverActive ? '#38BDF8' : '#22C55E'}
                  fontSize="9.5"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {failoverActive ? 'CB: FAILOVER' : 'CB: CLOSED'}
                </text>
              </g>

              {/* 4 Provider Nodes */}
              {(
                [
                  {
                    id: 'openai' as ProviderId,
                    y: 18,
                    title: 'OpenAI',
                    accent: '#7C6FF7',
                    sub: 'GPT-4o / mini',
                  },
                  {
                    id: 'groq' as ProviderId,
                    y: 82,
                    title: 'Groq LPU',
                    accent: '#38BDF8',
                    sub: 'Llama 3.3 70B',
                  },
                  {
                    id: 'openrouter' as ProviderId,
                    y: 146,
                    title: 'OpenRouter',
                    accent: '#F59E0B',
                    sub: 'Unified Gateway',
                  },
                  {
                    id: 'ollama' as ProviderId,
                    y: 210,
                    title: 'Ollama Local',
                    accent: '#22C55E',
                    sub: 'Llama 3.1 (₹0)',
                  },
                ]
              ).map((node) => {
                const st = providerStatsMap[node.id];
                const isSelected = providerFilter === node.id;
                const isIncNode = node.id === 'openrouter' && incidentActive;
                const isFoTarget = failoverActive && failoverTarget === node.id;
                return (
                  <g
                    key={node.id}
                    transform={`translate(394, ${node.y})`}
                    onClick={() => handleToggleProviderNode(node.id)}
                    className="cursor-pointer"
                  >
                    <rect
                      width="154"
                      height="52"
                      rx="7"
                      fill={isIncNode ? '#231015' : isSelected ? '#19172E' : '#11131B'}
                      stroke={
                        isIncNode
                          ? '#EF4444'
                          : isFoTarget
                            ? '#38BDF8'
                            : isSelected
                              ? node.accent
                              : 'rgba(255,255,255,0.1)'
                      }
                      strokeWidth={isIncNode || isSelected || isFoTarget ? '1.6' : '1.1'}
                    />
                    <text x="11" y="19" fill="#F3F4F8" fontSize="10.5" fontWeight="600">
                      {node.title} · {node.sub}
                    </text>
                    <text
                      x="11"
                      y="34"
                      fill="#9BA3B5"
                      fontSize="9.2"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {formatLatencyMs(st.avgLatencyMs)} · {formatNumber(st.requests)} req
                    </text>
                    <text
                      x="11"
                      y="46"
                      fill={isIncNode ? '#EF4444' : isFoTarget ? '#38BDF8' : node.accent}
                      fontSize="8.5"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      {isIncNode
                        ? '504 TIMEOUT SPIKE'
                        : isFoTarget
                          ? 'FAILOVER TARGET'
                          : `${st.errorRatePct.toFixed(1)}% ERR`}
                    </text>
                  </g>
                );
              })}

              {/* Node 4: OTel Stack */}
              <g transform="translate(594, 102)">
                <rect
                  width="94"
                  height="80"
                  rx="7"
                  fill="#11131B"
                  stroke="rgba(255,255,255,0.1)"
                  strokeWidth="1.1"
                />
                <text x="10" y="24" fill="#F3F4F8" fontSize="10.5" fontWeight="600">
                  OTel Stack
                </text>
                <text
                  x="10"
                  y="41"
                  fill="#F59E0B"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Prom · /metrics
                </text>
                <text
                  x="10"
                  y="55"
                  fill="#9B90FF"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Tempo · 8-Span
                </text>
                <text
                  x="10"
                  y="69"
                  fill="#38BDF8"
                  fontSize="9"
                  fontFamily="JetBrains Mono, monospace"
                >
                  Loki · Redacted
                </text>
              </g>
            </svg>
          </div>

          {/* Last Captured Event Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9BA3B5] pt-0.5">
            <div className="flex items-center gap-2 min-w-0">
              <Activity className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
              {lastLiveEvent ? (
                <span className="truncate">
                  Last captured:{' '}
                  <strong className="font-mono text-[#F3F4F8]">{lastLiveEvent.model}</strong> ·{' '}
                  <span className="font-mono tabular-nums text-[#E2E6F0]">
                    {formatLatencyMs(lastLiveEvent.latencyMs)}
                  </span>{' '}
                  ·{' '}
                  <span
                    className={
                      lastLiveEvent.status === 'error'
                        ? 'text-[#EF4444] font-medium'
                        : lastLiveEvent.guardrail?.status === 'flagged'
                          ? 'text-[#F59E0B] font-medium'
                          : 'text-[#22C55E] font-medium'
                    }
                  >
                    {lastLiveEvent.status === 'error'
                      ? `HTTP ${lastLiveEvent.httpStatus}`
                      : lastLiveEvent.guardrail?.status === 'flagged'
                        ? 'Guardrail Flagged'
                        : '200 OK'}
                  </span>
                </span>
              ) : (
                <span>
                  {settings.demoMode
                    ? 'Waiting for next demo stream packet…'
                    : 'Send a live request from Playground or quick probe to observe telemetry.'}
                </span>
              )}
            </div>
            {lastLiveEvent && (
              <button
                type="button"
                onClick={() => navigateToTrace(lastLiveEvent.traceId)}
                className="text-[#9B90FF] hover:text-[#B8B0FF] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
              >
                Inspect Trace
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </Panel>

      {/* Right 5 cols: Quick Probe & Incoming Tail */}
      <Panel className="xl:col-span-5 flex flex-col justify-between">
        <PanelHeader
          title="Quick Probe & Recent Requests"
          description="Dispatch a prompt or guardrail test into the 8-span telemetry pipeline"
          right={
            probing ? (
              <span className="inline-flex items-center gap-2 text-[11px] font-mono text-[#9B90FF]">
                <StreamingWaveIndicator color="#7C6FF7" />
                <span>Dispatching…</span>
              </span>
            ) : undefined
          }
        />

        <div className="p-4 flex-1 flex flex-col justify-between gap-4">
          <div className="space-y-3">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                executeProbe('normal');
              }}
              className="space-y-2.5"
            >
              <div className="flex gap-2">
                <Input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Type a prompt to trace through the selected provider…"
                  className="flex-1 min-w-0 h-8"
                />
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={probing === 'normal'}
                  disabled={probing !== null}
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{probing === 'normal' ? 'Sending' : 'Send'}</span>
                </Button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Select
                  aria-label="Select target model for probe"
                  value={selectedTarget}
                  onChange={(e) => setSelectedTarget(e.target.value)}
                  className="h-7 text-[11px] font-mono"
                >
                  {MODEL_OPTIONS.map((opt) => (
                    <option
                      key={`${opt.provider}:${opt.model}`}
                      value={`${opt.provider}:${opt.model}`}
                    >
                      {opt.label}
                    </option>
                  ))}
                </Select>

                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => executeProbe('pii_leak')}
                  disabled={probing !== null}
                  className="text-[#F59E0B]"
                >
                  <Lock className="w-3 h-3" />
                  <span>PII Test</span>
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="xs"
                  onClick={() => executeProbe('prompt_injection')}
                  disabled={probing !== null}
                  className="text-[#FB923C]"
                >
                  <ShieldAlert className="w-3 h-3" />
                  <span>Injection</span>
                </Button>

                {settings.demoMode && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => executeProbe('timeout_spike')}
                      disabled={probing !== null}
                      className="text-[#EF4444]"
                    >
                      <Flame className="w-3 h-3" />
                      <span>504 Timeout</span>
                    </Button>

                    <Button
                      type="button"
                      variant="secondary"
                      size="xs"
                      onClick={() => executeProbe('traffic_burst')}
                      disabled={probing !== null}
                      className="text-[#38BDF8]"
                    >
                      <Zap className="w-3 h-3" />
                      <span>Burst ×8</span>
                    </Button>
                  </>
                )}
              </div>
            </form>

            {lastProbeResult && (
              <motion.div
                key={lastProbeResult.request.id}
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.16 }}
                className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] px-3 py-2.5 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[#38BDF8] truncate">
                    {lastProbeResult.request.id} · {lastProbeResult.request.model} ·{' '}
                    {formatLatencyMs(lastProbeResult.request.latencyMs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => navigateToTrace(lastProbeResult.request.traceId)}
                    className="text-[11px] font-medium text-[#9B90FF] hover:underline whitespace-nowrap shrink-0"
                  >
                    8-Span Trace →
                  </button>
                </div>
                <p className="text-[11px] text-[#C8CFDE] line-clamp-2 leading-relaxed">
                  {lastProbeResult.preview}
                </p>
              </motion.div>
            )}
          </div>

          {/* Incoming Request Tail */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] text-[#687185]">
              <span className="font-medium text-[#9BA3B5]">Recent Requests</span>
              <span className="font-mono">Click row to inspect trace</span>
            </div>

            <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-[8px] bg-[#090A0F] overflow-hidden">
              {liveTail.length === 0 ? (
                <div className="p-4 text-center text-xs text-[#687185]">
                  No requests recorded in this mode yet.
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {liveTail.map((req) => {
                    const isErr = req.status === 'error';
                    const isFlagged = req.guardrail?.status === 'flagged';
                    return (
                      <motion.button
                        key={req.id}
                        type="button"
                        initial={{ opacity: 0, y: -6 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        transition={{ duration: 0.15 }}
                        onClick={() => navigateToTrace(req.traceId)}
                        className="w-full px-3 py-2 text-left hover:bg-white/[0.03] transition-colors flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {isErr ? (
                            <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                          ) : isFlagged ? (
                            <ShieldAlert className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                          ) : req.failoverFrom ? (
                            <GitBranch className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                          )}
                          <span className="font-mono text-[#E2E6F0] truncate">{req.model}</span>
                          <span className="text-[10px] font-mono text-[#687185] uppercase shrink-0">
                            {req.source}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                          <span className={isErr ? 'text-[#EF4444]' : 'text-[#C8CFDE]'}>
                            {formatLatencyMs(req.latencyMs)}
                          </span>
                          <span className="text-[#687185] hidden sm:inline w-14 text-right">
                            {req.tokensPerSec > 0 ? `${req.tokensPerSec} t/s` : 'err'}
                          </span>
                        </div>
                      </motion.button>
                    );
                  })}
                </AnimatePresence>
              )}
            </div>
          </div>
        </div>
      </Panel>
    </section>
  );
}
