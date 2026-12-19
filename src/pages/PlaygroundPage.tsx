import React, { useMemo, useState } from 'react';
import {
  Play,
  Square,
  ExternalLink,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Terminal,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  FAST_TRANSITION,
  Input,
  NoticeBanner,
  PageHeader,
  Panel,
  PanelHeader,
  Select,
  StreamingWaveIndicator,
  Textarea,
} from '../components/ui';
import type { LLMRequestRecord, ProviderId, TraceRecord } from '../types/telemetry';
import { formatCurrency, formatLatencyMs, providerDisplayName } from '../utils/format';

const QUICK_PROMPTS = [
  'Explain how OpenTelemetry trace_id links Prometheus metrics and Loki structured logs in 3 bullet points.',
  'Return a strict JSON object with keys {service, risk, recommendation} summarizing why LLM p95 latency spikes occur.',
  'Compare streaming TTFT vs total completion latency for production AI assistants.',
];

export function PlaygroundPage() {
  const {
    providers,
    settings,
    refreshAll,
    navigateToTrace,
    navigateToRequest,
    pushToast,
  } = useTelemetry();

  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('openai');
  const [selectedModel, setSelectedModel] = useState<string>('gpt-4o-mini');
  const [customModel, setCustomModel] = useState<string>('');
  const [systemPrompt, setSystemPrompt] = useState<string>(
    'You are a concise, technically precise engineering assistant.'
  );
  const [prompt, setPrompt] = useState<string>(QUICK_PROMPTS[0]);
  const [streaming, setStreaming] = useState<boolean>(true);
  const [maxTokens, setMaxTokens] = useState<number>(512);
  const [temperature, setTemperature] = useState<number>(0.3);

  const [running, setRunning] = useState<boolean>(false);
  const [streamedText, setStreamedText] = useState<string>('');
  const [lastRequest, setLastRequest] = useState<LLMRequestRecord | null>(null);
  const [lastTrace, setLastTrace] = useState<TraceRecord | null>(null);
  const [abortController, setAbortController] = useState<AbortController | null>(null);

  const activeProviderConfig = useMemo(
    () => providers.find((p) => p.id === selectedProvider) || providers[0],
    [providers, selectedProvider]
  );

  const effectiveModel = customModel.trim() || selectedModel;

  const handleProviderChange = (pid: ProviderId) => {
    setSelectedProvider(pid);
    setCustomModel('');
    const found = providers.find((p) => p.id === pid);
    if (found && found.models.length > 0) {
      const def = found.models.find((m) => m.isDefault) || found.models[0];
      setSelectedModel(def.id);
    }
  };

  const handleStop = () => {
    abortController?.abort();
    setAbortController(null);
    setRunning(false);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !effectiveModel) return;

    const controller = new AbortController();
    setAbortController(controller);
    setRunning(true);
    setStreamedText('');
    setLastRequest(null);
    setLastTrace(null);

    try {
      if (!streaming) {
        const res = await fetch('/api/inference', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            provider: selectedProvider,
            model: effectiveModel,
            prompt: prompt.trim(),
            systemPrompt: systemPrompt.trim() || undefined,
            maxTokens,
            temperature,
          }),
        });
        const data = await res.json();
        if (data.request) setLastRequest(data.request);
        if (data.trace) setLastTrace(data.trace);
        setStreamedText(data.responseText || '');
        await refreshAll();

        if (!res.ok || data.request?.status === 'error') {
          pushToast({
            title: 'Inference Returned Error',
            description: data.request?.errorMessage || data.error || `HTTP ${res.status}`,
            tone: 'error',
          });
        } else {
          pushToast({
            title: 'Inference Recorded',
            description: `Captured 8-span OpenTelemetry trace (${formatLatencyMs(
              data.request.latencyMs
            )}).`,
            tone: 'success',
          });
        }
        return;
      }

      // Streaming SSE flow
      const res = await fetch('/api/inference/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          provider: selectedProvider,
          model: effectiveModel,
          prompt: prompt.trim(),
          systemPrompt: systemPrompt.trim() || undefined,
          maxTokens,
          temperature,
        }),
      });

      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        pushToast({ title: 'Stream Failed', description: err.error, tone: 'error' });
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let currentEvent = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';

        for (const rawLine of lines) {
          const line = rawLine.trim();
          if (line.startsWith('event:')) {
            currentEvent = line.slice(6).trim();
          } else if (line.startsWith('data:')) {
            const jsonStr = line.slice(5).trim();
            if (!jsonStr) continue;
            try {
              const payload = JSON.parse(jsonStr);
              if (currentEvent === 'chunk' && typeof payload.delta === 'string') {
                accumulated += payload.delta;
                setStreamedText(accumulated);
              } else if (currentEvent === 'done') {
                if (payload.request) setLastRequest(payload.request);
                if (payload.trace) setLastTrace(payload.trace);
                if (payload.responseText && !accumulated) {
                  accumulated = payload.responseText;
                  setStreamedText(accumulated);
                }
              } else if (currentEvent === 'error') {
                pushToast({
                  title: 'Stream Error',
                  description: payload.error || 'Upstream error',
                  tone: 'error',
                });
              }
            } catch {
              // ignore malformed chunk
            }
          }
        }
      }

      await refreshAll();
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        pushToast({
          title: 'Request Failed',
          description: err instanceof Error ? err.message : 'Network error',
          tone: 'error',
        });
      }
    } finally {
      setRunning(false);
      setAbortController(null);
    }
  };

  const executionModeLabel = activeProviderConfig?.credentialsConfigured
    ? `LIVE API (${activeProviderConfig.envVarName} configured)`
    : settings.demoMode
      ? `DEMO SIMULATED (set ${activeProviderConfig?.envVarName || 'API key'} for live calls)`
      : `UNCONFIGURED — set ${activeProviderConfig?.envVarName || 'API key'} or enable Demo Mode`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Inference Playground"
        description="Run live or demo inference, stream tokens with real TTFT measurement, and inspect full 8-span OpenTelemetry traces immediately."
        actions={
          <span
            className={`text-xs font-mono ${
              activeProviderConfig?.credentialsConfigured
                ? 'text-[#22C55E]'
                : settings.demoMode
                  ? 'text-[#F59E0B]'
                  : 'text-[#EF4444]'
            }`}
          >
            {executionModeLabel}
          </span>
        }
      />

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Left: Request Composer */}
        <Panel className="xl:col-span-6">
          <PanelHeader
            title="Request Composer"
            description="Configure target model, parameters, and streaming mode"
          />
          <form onSubmit={handleSubmit} className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#C8CFDE]">Provider</label>
                <Select
                  value={selectedProvider}
                  onChange={(e) => handleProviderChange(e.target.value as ProviderId)}
                  className="w-full h-9"
                >
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}{' '}
                      {p.credentialsConfigured
                        ? '(Live)'
                        : settings.demoMode
                          ? '(Demo)'
                          : '(Unconfigured)'}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-medium text-[#C8CFDE]">Model</label>
                <Select
                  value={selectedModel}
                  onChange={(e) => {
                    setSelectedModel(e.target.value);
                    setCustomModel('');
                  }}
                  className="w-full h-9 font-mono"
                >
                  {(activeProviderConfig?.models || []).map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.id}
                    </option>
                  ))}
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="space-y-1">
                <label className="text-[#9BA3B5]">Custom Model Override</label>
                <Input
                  type="text"
                  value={customModel}
                  onChange={(e) => setCustomModel(e.target.value)}
                  placeholder="Optional model ID…"
                  className="w-full h-8 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#9BA3B5]">Max Tokens</label>
                <Input
                  type="number"
                  min={16}
                  max={2048}
                  value={maxTokens}
                  onChange={(e) => setMaxTokens(Number(e.target.value) || 512)}
                  className="w-full h-8 font-mono tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[#9BA3B5] font-mono tabular-nums">
                  Temperature ({temperature.toFixed(1)})
                </label>
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.1}
                  value={temperature}
                  onChange={(e) => setTemperature(Number(e.target.value))}
                  className="w-full h-8 accent-[#7C6FF7]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-[#C8CFDE]">System Prompt (Optional)</label>
              <Input
                type="text"
                value={systemPrompt}
                onChange={(e) => setSystemPrompt(e.target.value)}
                className="w-full h-8"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <label className="font-medium text-[#C8CFDE]">User Prompt</label>
                <div className="flex items-center gap-3">
                  {QUICK_PROMPTS.map((q, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setPrompt(q)}
                      className="text-[11px] font-medium text-[#38BDF8] hover:underline"
                    >
                      Sample #{idx + 1}
                    </button>
                  ))}
                </div>
              </div>
              <Textarea
                rows={5}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="Enter prompt to execute and trace…"
                className="w-full"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/[0.075]">
              <label className="inline-flex items-center gap-2 text-xs text-[#C8CFDE] cursor-pointer">
                <input
                  type="checkbox"
                  checked={streaming}
                  onChange={(e) => setStreaming(e.target.checked)}
                  className="rounded border-white/20 bg-[#0B0D13] accent-[#7C6FF7]"
                />
                <span>Stream response (SSE · real TTFT measurement)</span>
              </label>

              <div className="flex items-center gap-2">
                {running ? (
                  <Button type="button" variant="danger" size="md" onClick={handleStop}>
                    <Square className="w-3.5 h-3.5" />
                    Cancel
                  </Button>
                ) : (
                  <Button type="submit" variant="primary" size="md" disabled={!prompt.trim()}>
                    <Play className="w-3.5 h-3.5" />
                    Run Inference
                  </Button>
                )}
              </div>
            </div>

            {!activeProviderConfig?.credentialsConfigured && !settings.demoMode && (
              <NoticeBanner tone="danger" title="Live Mode Protection">
                <code className="font-mono text-[#F59E0B]">{activeProviderConfig?.envVarName}</code>{' '}
                is not set on the server. Submitting will record an honest{' '}
                <code className="font-mono text-[#EF4444]">unconfigured</code> error instead of
                silently fabricating a response.
              </NoticeBanner>
            )}
          </form>
        </Panel>

        {/* Right: Output & Real-Time Telemetry Inspector */}
        <div className="xl:col-span-6 space-y-4">
          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-[#38BDF8]" />
                  <span>Model Output</span>
                </span>
              }
              right={
                running ? (
                  <span className="text-xs font-mono font-medium inline-flex items-center gap-2 text-[#9B90FF]">
                    <StreamingWaveIndicator color="#7C6FF7" />
                    <span>Streaming…</span>
                  </span>
                ) : (
                  lastRequest && (
                    <span
                      className={`text-xs font-mono font-medium inline-flex items-center gap-1 ${
                        lastRequest.status === 'success' ? 'text-[#22C55E]' : 'text-[#EF4444]'
                      }`}
                    >
                      {lastRequest.status === 'success' ? (
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5" />
                      )}
                      HTTP {lastRequest.httpStatus} · {lastRequest.source.toUpperCase()}
                    </span>
                  )
                )
              }
            />

            <div className="p-4 sm:p-5 min-h-[240px] max-h-[400px] overflow-y-auto bg-[#090A0F] text-xs leading-relaxed">
              {running && !streamedText ? (
                <div className="text-[#9BA3B5] font-mono flex items-center gap-2.5">
                  <StreamingWaveIndicator color="#9B90FF" />
                  <span>
                    Waiting for first token from {providerDisplayName(selectedProvider)} (
                    {effectiveModel})…
                  </span>
                </div>
              ) : lastRequest?.status === 'error' ? (
                <div className="space-y-2">
                  <div className="font-mono font-semibold text-[#EF4444]">
                    {lastRequest.errorType} (HTTP {lastRequest.httpStatus})
                  </div>
                  <div className="font-mono text-[#C8CFDE]">{lastRequest.errorMessage}</div>
                </div>
              ) : streamedText ? (
                <div className="text-[#E2E6F0] whitespace-pre-wrap">
                  {streamedText}
                  {running && (
                    <span
                      aria-hidden="true"
                      className="inline-block w-1.5 h-3.5 ml-0.5 align-middle bg-[#7C6FF7]"
                    />
                  )}
                </div>
              ) : (
                <div className="text-[#687185] max-w-md leading-relaxed">
                  Submit a prompt on the left to observe response streaming, token usage, latency,
                  guardrail evaluation, and an end-to-end 8-span OpenTelemetry trace.
                </div>
              )}
            </div>
          </Panel>

          {/* Captured Telemetry Summary */}
          <AnimatePresence>
          {lastRequest && (
            <motion.div
              key={lastRequest.id}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={FAST_TRANSITION}
            >
            <Panel>
              <PanelHeader
                title="Captured Request Telemetry"
                description={
                  <span className="font-mono">
                    {lastRequest.id} · {providerDisplayName(lastRequest.provider)} /{' '}
                    {lastRequest.model}
                  </span>
                }
                right={
                  <div className="flex items-center gap-2">
                    <Button
                      variant="secondary"
                      size="xs"
                      onClick={() => navigateToRequest(lastRequest.id)}
                    >
                      Request Details
                      <ExternalLink className="w-3 h-3" />
                    </Button>
                    {lastTrace && (
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => navigateToTrace(lastTrace.traceId)}
                      >
                        Open {lastTrace.spanCount}-Span Trace
                        <ExternalLink className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                }
              />

              <div className="bg-white/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-px border-b border-white/[0.075] text-xs">
                <div className="bg-[#11131B] px-4 py-3">
                  <div className="text-[#687185]">Total Latency</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#38BDF8] mt-0.5">
                    {formatLatencyMs(lastRequest.latencyMs)}
                  </div>
                </div>
                <div className="bg-[#11131B] px-4 py-3">
                  <div className="text-[#687185]">TTFT</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#F3F4F8] mt-0.5">
                    {formatLatencyMs(lastRequest.timing.providerTtftMs)}
                  </div>
                </div>
                <div className="bg-[#11131B] px-4 py-3">
                  <div className="text-[#687185]">Tokens ({lastRequest.usageSource})</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#F3F4F8] mt-0.5">
                    {lastRequest.inputTokens} / {lastRequest.outputTokens}
                  </div>
                </div>
                <div className="bg-[#11131B] px-4 py-3">
                  <div className="text-[#687185]">Estimated Cost</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#EAB308] mt-0.5">
                    {formatCurrency(
                      lastRequest.estimatedCostUsd,
                      lastRequest.estimatedCostInr,
                      settings.currency
                    )}
                  </div>
                </div>
              </div>

              <div className="px-5 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#C8CFDE]">
                  {lastRequest.guardrail.status === 'flagged' ? (
                    <ShieldAlert className="w-3.5 h-3.5 text-[#F59E0B]" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
                  )}
                  <span>
                    Guardrails:{' '}
                    <strong className="font-mono text-[#F3F4F8]">
                      {lastRequest.guardrail.status === 'flagged'
                        ? lastRequest.guardrail.flags.join(', ')
                        : `PASS (${lastRequest.guardrail.checksPassed}/${lastRequest.guardrail.checksRun})`}
                    </strong>
                  </span>
                </div>
                <span className="font-mono tabular-nums text-[11px] text-[#9BA3B5]">
                  {lastRequest.tokensPerSec > 0 ? `${lastRequest.tokensPerSec} tok/s` : '0 tok/s'} ·
                  retries: {lastRequest.retryCount}
                </span>
              </div>
            </Panel>
            </motion.div>
          )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
