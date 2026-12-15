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
import type { LLMRequestRecord, ProviderId } from '../types/telemetry';
import { formatLatencyMs, formatNumber, providerDisplayName } from '../utils/format';

const MODEL_OPTIONS: Array<{ provider: ProviderId; model: string; label: string }> = [
  { provider: 'openai', model: 'gpt-4o-mini', label: 'OpenAI · gpt-4o-mini' },
  { provider: 'openai', model: 'gpt-4o', label: 'OpenAI · gpt-4o' },
  { provider: 'anthropic', model: 'claude-3-5-sonnet', label: 'Anthropic · claude-3-5-sonnet' },
  { provider: 'ollama', model: 'llama-3.1', label: 'Ollama · llama-3.1 (Local ₹0)' },
];

export function LivePipelineConsole() {
  const {
    overview,
    requests,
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
      anthropic: { requests: 0, avgLatencyMs: 0, errorRatePct: 0, costInr: 0 },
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
      ? '#FACC15'
      : activeIsFailover
        ? '#38BDF8'
        : activeProvider === 'openai'
          ? '#8B5CF6'
          : activeProvider === 'anthropic'
            ? '#F97316'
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
        provider: scenario === 'timeout_spike' ? 'anthropic' : prov,
        model: scenario === 'timeout_spike' ? 'claude-3-5-sonnet' : mod,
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
    openai: 56,
    anthropic: 138,
    ollama: 220,
  };

  const targetY = providerY[activeProvider];

  return (
    <section className="grid grid-cols-1 xl:grid-cols-12 gap-4">
      {/* Left 7 cols: Interactive Live Routing Topology */}
      <div className="xl:col-span-7 bg-[#151C2C] border border-[#263247] rounded-lg p-5 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-white">
              Live Multi-Model Routing Topology
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Click any provider node to filter dashboard · watch live requests traverse guardrails &amp; OTel
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs">
            {providerFilter !== 'all' && (
              <button
                onClick={() => {
                  setProviderFilter('all');
                  setModelFilter('all');
                }}
                className="text-[#38BDF8] hover:underline font-medium"
              >
                Clear filter ({providerDisplayName(providerFilter)})
              </button>
            )}
            <button
              onClick={() => setLiveStreamEnabled(!liveStreamEnabled)}
              className={`h-7 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                liveStreamEnabled
                  ? 'bg-[#0F241A] border-[#22C55E]/40 text-[#22C55E]'
                  : 'bg-[#0B0F19] border-[#263247] text-slate-400 hover:text-white'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${liveStreamEnabled ? 'animate-pulse' : ''}`} />
              <span>{liveStreamEnabled ? 'Streaming Live' : 'Stream Paused'}</span>
            </button>
          </div>
        </div>

        {/* SVG Interactive Architecture Canvas */}
        <div className="relative bg-[#0B0F19] border border-[#263247] rounded-md p-3 overflow-x-auto">
          <svg
            viewBox="0 0 700 276"
            className="w-full min-w-[540px] h-[248px] select-none"
            role="img"
            aria-label="Live LLM routing topology from client through LLMScope gateway to OpenAI, Anthropic, and Ollama"
          >
            {/* Subtle structural grid lines */}
            <defs>
              <pattern id="topo-grid" width="28" height="28" patternUnits="userSpaceOnUse">
                <path
                  d="M 28 0 L 0 0 0 28"
                  fill="none"
                  stroke="#1B2435"
                  strokeWidth="0.7"
                />
              </pattern>
            </defs>
            <rect width="700" height="276" fill="url(#topo-grid)" rx="4" />

            {/* Connection Paths: Client -> Gateway */}
            <path
              d="M 116 138 L 194 138"
              stroke="#334155"
              strokeWidth="2"
              fill="none"
            />

            {/* Connection Paths: Gateway -> Providers */}
            <path
              d="M 326 138 C 362 138, 362 56, 398 56"
              stroke={providerFilter === 'openai' ? '#8B5CF6' : '#334155'}
              strokeWidth={providerFilter === 'openai' ? '2.5' : '1.8'}
              fill="none"
            />
            <path
              d="M 326 138 L 398 138"
              stroke={
                incidentActive
                  ? '#EF4444'
                  : failoverActive
                    ? '#475569'
                    : providerFilter === 'anthropic'
                      ? '#F97316'
                      : '#334155'
              }
              strokeWidth={incidentActive ? '2.5' : '1.8'}
              strokeDasharray={failoverActive ? '5 4' : undefined}
              fill="none"
            />
            <path
              d="M 326 138 C 362 138, 362 220, 398 220"
              stroke={
                failoverActive && failoverTarget === 'ollama'
                  ? '#38BDF8'
                  : providerFilter === 'ollama'
                    ? '#22C55E'
                    : '#334155'
              }
              strokeWidth={failoverActive && failoverTarget === 'ollama' ? '2.5' : '1.8'}
              fill="none"
            />

            {/* Failover Circuit-Breaker Arc if Active */}
            {failoverActive && (
              <path
                d={
                  failoverTarget === 'ollama'
                    ? 'M 468 164 C 468 190, 442 190, 442 194'
                    : 'M 468 112 C 468 86, 442 86, 442 82'
                }
                stroke="#38BDF8"
                strokeWidth="2"
                strokeDasharray="4 3"
                fill="none"
              />
            )}

            {/* Connection Paths: Providers -> Telemetry Sink */}
            <path
              d="M 548 56 C 574 56, 574 138, 594 138"
              stroke="#334155"
              strokeWidth="1.6"
              fill="none"
            />
            <path
              d="M 548 138 L 594 138"
              stroke={incidentActive ? '#EF4444' : '#334155'}
              strokeWidth="1.6"
              strokeDasharray={failoverActive ? '4 4' : undefined}
              fill="none"
            />
            <path
              d="M 548 220 C 574 220, 574 138, 594 138"
              stroke={failoverActive && failoverTarget === 'ollama' ? '#38BDF8' : '#334155'}
              strokeWidth="1.6"
              fill="none"
            />

            {/* Animated Live Telemetry Packets traversing the route */}
            {livePulseCount > 0 && (
              <g key={`pulse-${livePulseCount}`}>
                {/* Leg 1: App -> Gateway */}
                <motion.circle
                  r="4"
                  fill={pulseColor}
                  initial={{ cx: 116, cy: 138, opacity: 1 }}
                  animate={{ cx: 194, cy: 138, opacity: [1, 1, 0] }}
                  transition={{ duration: 0.35, ease: 'easeOut' }}
                />
                {/* Leg 2: Gateway -> Active Provider */}
                <motion.circle
                  r="4.5"
                  fill={pulseColor}
                  initial={{ cx: 326, cy: 138, opacity: 0 }}
                  animate={{
                    cx: [326, 362, 398],
                    cy: [138, (138 + targetY) / 2, targetY],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{ duration: 0.45, delay: 0.25, ease: 'easeOut' }}
                />
                {/* Leg 3: Provider -> OTel / Guardrails */}
                <motion.circle
                  r="4"
                  fill={pulseColor}
                  initial={{ cx: 548, cy: targetY, opacity: 0 }}
                  animate={{
                    cx: [548, 574, 594],
                    cy: [targetY, (targetY + 138) / 2, 138],
                    opacity: [0, 1, 1, 0],
                  }}
                  transition={{ duration: 0.4, delay: 0.62, ease: 'easeOut' }}
                />
              </g>
            )}

            {/* Node 1: AI Applications */}
            <g transform="translate(14, 108)">
              <rect
                width="102"
                height="60"
                rx="6"
                fill="#151C2C"
                stroke="#263247"
                strokeWidth="1.2"
              />
              <text x="12" y="25" fill="#F8FAFC" fontSize="11" fontWeight="600">
                AI Apps
              </text>
              <text x="12" y="42" fill="#94A3B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                RAG · Agents
              </text>
            </g>

            {/* Node 2: LLMScope Gateway */}
            <g transform="translate(194, 98)">
              <rect
                width="132"
                height="80"
                rx="6"
                fill="#1B2435"
                stroke={failoverActive ? '#38BDF8' : '#8B5CF6'}
                strokeWidth="1.5"
              />
              <text x="12" y="24" fill="#FFFFFF" fontSize="11.5" fontWeight="700">
                LLMScope Proxy
              </text>
              <text x="12" y="42" fill="#94A3B8" fontSize="9.5">
                Router + Guardrails
              </text>
              <text
                x="12"
                y="62"
                fill={failoverActive ? '#38BDF8' : '#22C55E'}
                fontSize="9.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {failoverActive ? 'CB: FAILOVER' : 'CB: CLOSED'}
              </text>
            </g>

            {/* Node 3A: OpenAI */}
            <g
              transform="translate(398, 26)"
              onClick={() => handleToggleProviderNode('openai')}
              className="cursor-pointer"
            >
              <rect
                width="150"
                height="60"
                rx="6"
                fill={providerFilter === 'openai' ? '#1E1B3A' : '#151C2C'}
                stroke={
                  activeProvider === 'openai' && livePulseCount > 0
                    ? '#8B5CF6'
                    : providerFilter === 'openai'
                      ? '#8B5CF6'
                      : '#263247'
                }
                strokeWidth={providerFilter === 'openai' ? '1.8' : '1.2'}
              />
              <text x="12" y="22" fill="#F8FAFC" fontSize="11" fontWeight="600">
                OpenAI · GPT-4o
              </text>
              <text x="12" y="38" fill="#94A3B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {formatLatencyMs(providerStatsMap.openai.avgLatencyMs)} · {formatNumber(providerStatsMap.openai.requests)} req
              </text>
              <text x="12" y="52" fill="#8B5CF6" fontSize="9" fontFamily="JetBrains Mono, monospace">
                {failoverActive && failoverTarget === 'openai' ? 'FAILOVER TARGET' : 'NOMINAL'}
              </text>
            </g>

            {/* Node 3B: Anthropic */}
            <g
              transform="translate(398, 108)"
              onClick={() => handleToggleProviderNode('anthropic')}
              className="cursor-pointer"
            >
              <rect
                width="150"
                height="60"
                rx="6"
                fill={
                  incidentActive
                    ? '#29151B'
                    : providerFilter === 'anthropic'
                      ? '#2A1D15'
                      : '#151C2C'
                }
                stroke={
                  incidentActive
                    ? '#EF4444'
                    : failoverActive
                      ? '#475569'
                      : activeProvider === 'anthropic' && livePulseCount > 0
                        ? '#F97316'
                        : '#263247'
                }
                strokeWidth={incidentActive ? '1.8' : '1.2'}
              />
              <text x="12" y="22" fill="#F8FAFC" fontSize="11" fontWeight="600">
                Anthropic · Claude
              </text>
              <text x="12" y="38" fill="#94A3B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {formatLatencyMs(providerStatsMap.anthropic.avgLatencyMs)} · {formatNumber(providerStatsMap.anthropic.requests)} req
              </text>
              <text
                x="12"
                y="52"
                fill={incidentActive ? '#EF4444' : failoverActive ? '#38BDF8' : '#F97316'}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {incidentActive
                  ? '504 TIMEOUT SPIKE'
                  : failoverActive
                    ? 'CIRCUIT BYPASSED'
                    : 'NOMINAL'}
              </text>
            </g>

            {/* Node 3C: Ollama Local */}
            <g
              transform="translate(398, 190)"
              onClick={() => handleToggleProviderNode('ollama')}
              className="cursor-pointer"
            >
              <rect
                width="150"
                height="60"
                rx="6"
                fill={
                  failoverActive && failoverTarget === 'ollama'
                    ? '#0F222D'
                    : providerFilter === 'ollama'
                      ? '#10241A'
                      : '#151C2C'
                }
                stroke={
                  failoverActive && failoverTarget === 'ollama'
                    ? '#38BDF8'
                    : activeProvider === 'ollama' && livePulseCount > 0
                      ? '#22C55E'
                      : '#263247'
                }
                strokeWidth={failoverActive && failoverTarget === 'ollama' ? '1.8' : '1.2'}
              />
              <text x="12" y="22" fill="#F8FAFC" fontSize="11" fontWeight="600">
                Ollama · Llama 3.1
              </text>
              <text x="12" y="38" fill="#94A3B8" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {formatLatencyMs(providerStatsMap.ollama.avgLatencyMs)} · Local ₹0
              </text>
              <text
                x="12"
                y="52"
                fill={failoverActive && failoverTarget === 'ollama' ? '#38BDF8' : '#22C55E'}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {failoverActive && failoverTarget === 'ollama'
                  ? 'ACTIVE FAILOVER (₹0)'
                  : 'LOCAL FREE-TIER'}
              </text>
            </g>

            {/* Node 4: Grafana / OTel Sink */}
            <g transform="translate(594, 98)">
              <rect
                width="94"
                height="80"
                rx="6"
                fill="#151C2C"
                stroke="#263247"
                strokeWidth="1.2"
              />
              <text x="10" y="25" fill="#F8FAFC" fontSize="10.5" fontWeight="600">
                OTel Stack
              </text>
              <text x="10" y="42" fill="#F97316" fontSize="9" fontFamily="JetBrains Mono, monospace">
                Prom · /metrics
              </text>
              <text x="10" y="56" fill="#8B5CF6" fontSize="9" fontFamily="JetBrains Mono, monospace">
                Tempo · Spans
              </text>
              <text x="10" y="70" fill="#38BDF8" fontSize="9" fontFamily="JetBrains Mono, monospace">
                Loki · Logs
              </text>
            </g>
          </svg>
        </div>

        {/* Last Captured Event Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
          <div className="flex items-center gap-2 min-w-0">
            <Activity className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
            {lastLiveEvent ? (
              <span className="truncate">
                Last captured:{' '}
                <strong className="font-mono text-white">{lastLiveEvent.model}</strong> ·{' '}
                <span className="font-mono tabular-nums text-slate-200">
                  {formatLatencyMs(lastLiveEvent.latencyMs)}
                </span>{' '}
                ·{' '}
                <span
                  className={
                    lastLiveEvent.status === 'error'
                      ? 'text-[#EF4444] font-medium'
                      : lastLiveEvent.guardrail?.status === 'flagged'
                        ? 'text-[#FACC15] font-medium'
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
              <span>Waiting for next telemetry packet...</span>
            )}
          </div>
          {lastLiveEvent && (
            <button
              onClick={() => navigateToTrace(lastLiveEvent.traceId)}
              className="text-[#8B5CF6] hover:text-[#A78BFA] font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              Inspect Trace
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Right 5 cols: Interactive Live Probe & Incoming Tail */}
      <div className="xl:col-span-5 bg-[#151C2C] border border-[#263247] rounded-lg p-5 flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Interactive Probe &amp; Live Tail</h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Send a prompt or fire a guardrail/stress test directly into the pipeline
              </p>
            </div>
          </div>

          {/* Prompt + Model Dispatch Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              executeProbe('normal');
            }}
            className="space-y-2"
          >
            <div className="flex gap-2">
              <input
                type="text"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Type any prompt to trace live (free demo / local Ollama)..."
                className="flex-1 min-w-0 h-8 px-3 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]"
              />
              <button
                type="submit"
                disabled={probing !== null}
                className="h-8 px-3 bg-[#8B5CF6] hover:bg-[#7C3AED] text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{probing === 'normal' ? 'Sending...' : 'Send'}</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <select
                aria-label="Select target model for probe"
                value={selectedTarget}
                onChange={(e) => setSelectedTarget(e.target.value)}
                className="h-7 px-2 text-[11px] font-mono bg-[#0B0F19] border border-[#263247] rounded text-slate-200 focus:outline-none focus:border-[#8B5CF6]"
              >
                {MODEL_OPTIONS.map((opt) => (
                  <option key={`${opt.provider}:${opt.model}`} value={`${opt.provider}:${opt.model}`}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => executeProbe('pii_leak')}
                disabled={probing !== null}
                className="h-7 px-2 text-[11px] font-medium bg-[#0B0F19] hover:bg-[#1B2435] text-[#FACC15] border border-[#263247] rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Lock className="w-3 h-3" />
                <span>PII Test</span>
              </button>

              <button
                type="button"
                onClick={() => executeProbe('prompt_injection')}
                disabled={probing !== null}
                className="h-7 px-2 text-[11px] font-medium bg-[#0B0F19] hover:bg-[#1B2435] text-[#F97316] border border-[#263247] rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <ShieldAlert className="w-3 h-3" />
                <span>Injection</span>
              </button>

              <button
                type="button"
                onClick={() => executeProbe('timeout_spike')}
                disabled={probing !== null}
                className="h-7 px-2 text-[11px] font-medium bg-[#0B0F19] hover:bg-[#1B2435] text-[#EF4444] border border-[#263247] rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Flame className="w-3 h-3" />
                <span>504 Timeout</span>
              </button>

              <button
                type="button"
                onClick={() => executeProbe('traffic_burst')}
                disabled={probing !== null}
                className="h-7 px-2 text-[11px] font-medium bg-[#0B0F19] hover:bg-[#1B2435] text-[#38BDF8] border border-[#263247] rounded inline-flex items-center gap-1 transition-colors whitespace-nowrap"
              >
                <Zap className="w-3 h-3" />
                <span>Burst ×8</span>
              </button>
            </div>
          </form>

          {/* Latest Probe Output Strip */}
          {lastProbeResult && (
            <motion.div
              key={lastProbeResult.request.id}
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18 }}
              className="bg-[#0B0F19] border border-[#263247] rounded-md px-3 py-2 text-xs space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[11px] text-[#38BDF8] truncate">
                  {lastProbeResult.request.id} · {lastProbeResult.request.model} ·{' '}
                  {formatLatencyMs(lastProbeResult.request.latencyMs)}
                </span>
                <button
                  onClick={() => navigateToTrace(lastProbeResult.request.traceId)}
                  className="text-[11px] font-medium text-[#8B5CF6] hover:underline whitespace-nowrap shrink-0"
                >
                  View 6-Span Trace →
                </button>
              </div>
              <p className="text-[11px] text-slate-300 line-clamp-2 leading-relaxed">
                {lastProbeResult.preview}
              </p>
            </motion.div>
          )}
        </div>

        {/* Real-time Incoming Request Tail */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="font-medium text-slate-300">Live Incoming Requests</span>
            <span className="font-mono tabular-nums">Click row to inspect trace</span>
          </div>

          <div className="divide-y divide-[#263247]/70 border border-[#263247] rounded-md bg-[#0B0F19] overflow-hidden">
            <AnimatePresence initial={false}>
              {liveTail.map((req) => {
                const isErr = req.status === 'error';
                const isFlagged = req.guardrail?.status === 'flagged';
                return (
                  <motion.button
                    key={req.id}
                    initial={{ opacity: 0, y: -10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.18 }}
                    onClick={() => navigateToTrace(req.traceId)}
                    className="w-full px-3 py-2 text-left hover:bg-[#151C2C] transition-colors flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isErr ? (
                        <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                      ) : isFlagged ? (
                        <ShieldAlert className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                      ) : req.failoverFrom ? (
                        <GitBranch className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E] shrink-0" />
                      )}
                      <span className="font-mono text-slate-100 truncate">{req.model}</span>
                      {req.failoverFrom && (
                        <span className="text-[10px] font-mono text-[#38BDF8] shrink-0">
                          REROUTED
                        </span>
                      )}
                      {isFlagged && !isErr && (
                        <span className="text-[10px] font-mono text-[#FACC15] shrink-0">
                          FLAG
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-3 font-mono tabular-nums text-[11px] shrink-0">
                      <span className={isErr ? 'text-[#EF4444]' : 'text-slate-300'}>
                        {formatLatencyMs(req.latencyMs)}
                      </span>
                      <span className="text-slate-500 hidden sm:inline w-14 text-right">
                        {req.tokensPerSec > 0 ? `${req.tokensPerSec} t/s` : 'timeout'}
                      </span>
                    </div>
                  </motion.button>
                );
              })}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </section>
  );
}
