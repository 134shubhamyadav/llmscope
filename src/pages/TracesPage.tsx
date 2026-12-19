import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ExternalLink,
  Layers,
  GitBranch,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  EmptyState,
  PageHeader,
  Panel,
  PanelHeader,
  SearchInput,
  SegmentedControl,
  Select,
} from '../components/ui';
import type { ProviderId, TraceRecord, TraceSpan } from '../types/telemetry';
import { formatDateTime, formatLatencyMs, providerDisplayName } from '../utils/format';

export function TracesPage() {
  const { traces, selectedTraceId, setSelectedTraceId, navigateToRequest } = useTelemetry();

  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderId | 'all'>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'OK' | 'ERROR'>('all');
  const [slowOnly, setSlowOnly] = useState(false);
  const [selectedSpan, setSelectedSpan] = useState<TraceSpan | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return traces.filter((t) => {
      if (providerFilter !== 'all' && t.provider !== providerFilter) return false;
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (slowOnly && !t.hasSlowSpan) return false;
      if (
        q &&
        !t.traceId.toLowerCase().includes(q) &&
        !t.requestId.toLowerCase().includes(q) &&
        !t.model.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [traces, search, providerFilter, statusFilter, slowOnly]);

  const activeTrace: TraceRecord | null = useMemo(() => {
    if (selectedTraceId) {
      const found = traces.find((t) => t.traceId === selectedTraceId);
      if (found) return found;
    }
    return filtered[0] || null;
  }, [traces, selectedTraceId, filtered]);

  useEffect(() => {
    if (activeTrace && activeTrace.spans.length > 0) {
      const interesting =
        activeTrace.spans.find((s) => s.status === 'ERROR') ||
        activeTrace.spans.find((s) => s.name === 'LLM Provider Request') ||
        activeTrace.spans[0];
      setSelectedSpan(interesting);
    } else {
      setSelectedSpan(null);
    }
  }, [activeTrace?.traceId]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="Distributed Tracing (Tempo View)"
        description="Inspect end-to-end OpenTelemetry span waterfalls, upstream provider bottlenecks, and error spans."
        meta={`OTLP Span Tree · ${filtered.length} traces indexed`}
      />

      {/* Filters */}
      <div className="bg-[#11131B] border border-white/[0.08] rounded-[10px] p-3 flex flex-wrap items-center gap-2.5">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Filter by Trace ID, Request ID, or model…"
          className="flex-1 min-w-[220px]"
        />

        <Select
          aria-label="Provider filter"
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value as ProviderId | 'all')}
        >
          <option value="all">All Providers</option>
          <option value="openai">OpenAI</option>
          <option value="groq">Groq</option>
          <option value="openrouter">OpenRouter</option>
          <option value="ollama">Ollama</option>
        </Select>

        <SegmentedControl
          layoutId="traces-status-filter"
          size="xs"
          value={statusFilter}
          onChange={setStatusFilter}
          options={[
            { value: 'all', label: 'All' },
            { value: 'OK', label: 'OK' },
            { value: 'ERROR', label: 'ERROR' },
          ]}
        />

        <Button
          variant="secondary"
          size="sm"
          onClick={() => setSlowOnly((v) => !v)}
          className={
            slowOnly
              ? 'bg-[#19150C] border-[#F59E0B]/40 text-[#F59E0B] hover:bg-[#221C10]'
              : ''
          }
        >
          Slow Spans Only
        </Button>
      </div>

      {/* Master-Detail Split: Trace List + Waterfall Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Trace Records */}
        <Panel className="xl:col-span-4">
          <PanelHeader title={`Recent Traces (${filtered.length})`} />
          <div className="divide-y divide-white/[0.06] max-h-[660px] overflow-y-auto">
            {filtered.length === 0 ? (
              <EmptyState
                icon={GitBranch}
                title="No traces match"
                description="Try clearing search or filter criteria."
              />
            ) : (
              filtered.slice(0, 50).map((tr) => {
                const isSelected = activeTrace?.traceId === tr.traceId;
                return (
                  <button
                    key={tr.traceId}
                    type="button"
                    onClick={() => setSelectedTraceId(tr.traceId)}
                    className={`w-full text-left px-4 py-3 transition-colors space-y-1.5 ${
                      isSelected ? 'bg-[#7C6FF7]/10' : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-mono truncate ${
                          isSelected ? 'text-[#F3F4F8] font-medium' : 'text-[#38BDF8]'
                        }`}
                      >
                        {tr.traceId.slice(0, 16)}…
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          tr.status === 'ERROR'
                            ? 'text-[#EF4444]'
                            : tr.hasSlowSpan
                              ? 'text-[#F59E0B]'
                              : 'text-[#E2E6F0]'
                        }`}
                      >
                        {formatLatencyMs(tr.totalDurationMs)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#9BA3B5]">
                      <span className="truncate">
                        {providerDisplayName(tr.provider)} · {tr.model}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-mono ${
                          tr.status === 'ERROR' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                        }`}
                      >
                        {tr.status === 'ERROR' ? (
                          <XCircle className="w-3 h-3" />
                        ) : (
                          <CheckCircle2 className="w-3 h-3" />
                        )}
                        {tr.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#687185] font-mono tabular-nums">
                      <span>{tr.requestId}</span>
                      <span>{formatDateTime(tr.timestamp)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </Panel>

        {/* Right: Waterfall Visualization & Span Attributes */}
        <div className="xl:col-span-8 space-y-4">
          {!activeTrace ? (
            <Panel>
              <EmptyState
                icon={Layers}
                title="No trace selected"
                description="Select a trace from the list to inspect its distributed 8-span waterfall."
              />
            </Panel>
          ) : (
            <>
              <Panel>
                <div className="px-5 py-4 bg-[#0D0F16]/80 border-b border-white/[0.075] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold text-[#F3F4F8]">
                        Trace {activeTrace.traceId.slice(0, 20)}…
                      </span>
                      <span
                        className={`text-xs font-mono font-medium ${
                          activeTrace.status === 'ERROR' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                        }`}
                      >
                        {activeTrace.status}
                      </span>
                      {activeTrace.failoverFrom && (
                        <span className="text-xs font-mono text-[#38BDF8]">
                          · Failover: {activeTrace.failoverFrom} → {activeTrace.provider}
                        </span>
                      )}
                      {activeTrace.source === 'demo' && (
                        <span className="text-xs font-mono text-[#F59E0B]">
                          · Simulated Trace (DEMO MODE)
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#9BA3B5]">
                      {providerDisplayName(activeTrace.provider)} · {activeTrace.model} ·{' '}
                      {activeTrace.spanCount}-span OpenTelemetry tree · Total{' '}
                      <span className="font-mono tabular-nums text-[#F3F4F8]">
                        {formatLatencyMs(activeTrace.totalDurationMs)}
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => navigateToRequest(activeTrace.requestId)}
                  >
                    View Request {activeTrace.requestId}
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                </div>

                {/* Timeline Axis Header */}
                <div className="px-5 py-2 bg-[#090A0F] border-b border-white/[0.075] grid grid-cols-12 text-[11px] font-mono tabular-nums text-[#687185]">
                  <div className="col-span-5">Operation &amp; Service</div>
                  <div className="col-span-7 flex justify-between">
                    <span>0ms</span>
                    <span>{Math.round(activeTrace.totalDurationMs * 0.25)}ms</span>
                    <span>{Math.round(activeTrace.totalDurationMs * 0.5)}ms</span>
                    <span>{Math.round(activeTrace.totalDurationMs * 0.75)}ms</span>
                    <span>{activeTrace.totalDurationMs}ms</span>
                  </div>
                </div>

                {/* Waterfall Span Rows */}
                <div className="divide-y divide-white/[0.06]">
                  {activeTrace.spans.map((span, idx) => {
                    const isChild = span.parentSpanId !== null;
                    const leftPct = Math.min(
                      96,
                      (span.startOffsetMs / Math.max(1, activeTrace.totalDurationMs)) * 100
                    );
                    const widthPct = Math.max(
                      2.5,
                      Math.min(
                        100 - leftPct,
                        (span.durationMs / Math.max(1, activeTrace.totalDurationMs)) * 100
                      )
                    );
                    const isSelected = selectedSpan?.spanId === span.spanId;
                    const barColor =
                      span.status === 'ERROR'
                        ? '#EF4444'
                        : span.isSlow
                          ? '#F59E0B'
                          : idx === 0
                            ? '#7C6FF7'
                            : span.name === 'LLM Provider Request'
                              ? '#FB923C'
                              : '#38BDF8';

                    return (
                      <button
                        key={span.spanId}
                        type="button"
                        onClick={() => setSelectedSpan(span)}
                        className={`w-full text-left px-5 py-2.5 grid grid-cols-12 items-center gap-3 transition-colors ${
                          isSelected ? 'bg-[#7C6FF7]/10' : 'hover:bg-white/[0.025]'
                        }`}
                      >
                        <div className={`col-span-5 min-w-0 ${isChild ? 'pl-4' : ''}`}>
                          <div className="flex items-center gap-1.5 text-xs font-medium text-[#F3F4F8] truncate">
                            {span.status === 'ERROR' ? (
                              <XCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                            ) : span.isSlow ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                            ) : null}
                            <span className="truncate">{span.name}</span>
                          </div>
                          <div className="text-[11px] font-mono text-[#687185] truncate">
                            {span.service}
                          </div>
                        </div>

                        <div className="col-span-7 flex items-center gap-2">
                          <div className="relative flex-1 h-5 bg-[#090A0F] border border-white/[0.05] rounded-[4px] overflow-hidden">
                            <div
                              className="absolute top-1 bottom-1 rounded-[3px]"
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                          <span className="w-16 text-right font-mono tabular-nums text-[11px] text-[#C8CFDE] shrink-0">
                            {formatLatencyMs(span.durationMs)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </Panel>

              {/* Selected Span Inspector */}
              {selectedSpan && (
                <Panel>
                  <PanelHeader
                    title={
                      <span className="inline-flex items-center gap-2">
                        <Layers className="w-3.5 h-3.5 text-[#9B90FF]" />
                        <span>{selectedSpan.name}</span>
                        <span className="font-mono text-xs font-normal text-[#9BA3B5]">
                          ({selectedSpan.service})
                        </span>
                      </span>
                    }
                    right={
                      <span
                        className={`text-xs font-mono font-medium ${
                          selectedSpan.status === 'ERROR' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                        }`}
                      >
                        Status: {selectedSpan.status}
                      </span>
                    }
                  />

                  <div className="bg-white/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-px border-b border-white/[0.075] text-xs font-mono">
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185] font-sans">Span ID</div>
                      <div className="text-[#E2E6F0] mt-0.5 truncate">{selectedSpan.spanId}</div>
                    </div>
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185] font-sans">Parent Span</div>
                      <div className="text-[#E2E6F0] mt-0.5 truncate">
                        {selectedSpan.parentSpanId || 'root'}
                      </div>
                    </div>
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185] font-sans">Start Offset</div>
                      <div className="text-[#E2E6F0] mt-0.5 tabular-nums">
                        +{selectedSpan.startOffsetMs}ms
                      </div>
                    </div>
                    <div className="bg-[#11131B] px-4 py-3">
                      <div className="text-[#687185] font-sans">Duration</div>
                      <div className="text-[#38BDF8] mt-0.5 tabular-nums font-semibold">
                        {formatLatencyMs(selectedSpan.durationMs)}
                      </div>
                    </div>
                  </div>

                  <div className="p-5 space-y-4 text-xs">
                    {/* Span Attributes */}
                    <div className="space-y-1.5">
                      <div className="text-[#9BA3B5] font-medium">OpenTelemetry Attributes</div>
                      <div className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] divide-y divide-white/[0.06]">
                        {Object.entries(selectedSpan.attributes).map(([k, v]) => (
                          <div
                            key={k}
                            className="px-3.5 py-2 flex items-center justify-between gap-4 font-mono text-[11px]"
                          >
                            <span className="text-[#9BA3B5]">{k}</span>
                            <span className="text-[#E2E6F0] text-right break-all">
                              {String(v)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {selectedSpan.events && selectedSpan.events.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[#9BA3B5] font-medium">Span Events</div>
                        <div className="divide-y divide-white/[0.06] bg-[#090A0F] border border-white/[0.08] rounded-[8px]">
                          {selectedSpan.events.map((ev, i) => (
                            <div
                              key={i}
                              className="px-3.5 py-2.5 font-mono text-[11px] flex items-center justify-between gap-3"
                            >
                              <span className="text-[#F59E0B]">{ev.name}</span>
                              <span className="text-[#C8CFDE] flex-1">{ev.message}</span>
                              <span className="text-[#687185] tabular-nums">+{ev.offsetMs}ms</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </Panel>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
