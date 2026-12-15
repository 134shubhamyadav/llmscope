import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ExternalLink,
  Layers,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import type { ProviderId, TraceRecord, TraceSpan } from '../types/telemetry';
import { formatDateTime, formatLatencyMs, providerDisplayName } from '../utils/format';

export function TracesPage() {
  const {
    traces,
    selectedTraceId,
    setSelectedTraceId,
    navigateToRequest,
  } = useTelemetry();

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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Distributed Tracing (Tempo View)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect end-to-end OpenTelemetry span waterfalls, upstream provider bottlenecks, and error spans
          </p>
        </div>
        <span className="text-xs font-mono text-slate-400">
          OTLP Span Tree · {filtered.length} traces indexed
        </span>
      </div>

      {/* Filters */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by Trace ID, Request ID, or model..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <select
          aria-label="Provider filter"
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value as ProviderId | 'all')}
          className="h-8 px-2.5 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-200"
        >
          <option value="all">All Providers</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
          <option value="ollama">Ollama</option>
        </select>

        <div className="flex items-center p-0.5 bg-[#0B0F19] border border-[#263247] rounded-md">
          {(['all', 'OK', 'ERROR'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs rounded ${
                statusFilter === st
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st === 'all' ? 'All' : st}
            </button>
          ))}
        </div>

        <button
          onClick={() => setSlowOnly((v) => !v)}
          className={`h-8 px-3 text-xs font-medium rounded-md border transition-colors ${
            slowOnly
              ? 'bg-[#FACC15]/15 text-[#FACC15] border-[#FACC15]/40'
              : 'bg-[#0B0F19] text-slate-400 border-[#263247] hover:text-slate-200'
          }`}
        >
          Slow Spans Only
        </button>
      </div>

      {/* Master-Detail Split: Trace List + Waterfall Inspector */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
        {/* Left: Trace Records */}
        <div className="xl:col-span-4 bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
          <div className="px-4 py-3 bg-[#111827] border-b border-[#263247] text-xs font-semibold text-slate-300">
            Recent Traces ({filtered.length})
          </div>
          <div className="divide-y divide-[#263247] max-h-[640px] overflow-y-auto">
            {filtered.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No traces match the active filters.
              </div>
            ) : (
              filtered.slice(0, 50).map((tr) => {
                const isSelected = activeTrace?.traceId === tr.traceId;
                return (
                  <button
                    key={tr.traceId}
                    onClick={() => setSelectedTraceId(tr.traceId)}
                    className={`w-full text-left px-4 py-3 transition-colors space-y-1.5 ${
                      isSelected ? 'bg-[#1B2435]' : 'hover:bg-[#1B2435]/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono text-[#38BDF8] truncate">
                        {tr.traceId.slice(0, 16)}…
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          tr.status === 'ERROR'
                            ? 'text-[#EF4444]'
                            : tr.hasSlowSpan
                              ? 'text-[#FACC15]'
                              : 'text-slate-200'
                        }`}
                      >
                        {formatLatencyMs(tr.totalDurationMs)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span className="truncate">
                        {providerDisplayName(tr.provider)} · {tr.model}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 ${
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
                    <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                      <span>{tr.requestId}</span>
                      <span>{formatDateTime(tr.timestamp)}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Waterfall Visualization & Span Attributes */}
        <div className="xl:col-span-8 space-y-4">
          {!activeTrace ? (
            <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-12 text-center text-xs text-slate-400">
              Select a trace from the list to inspect its distributed span waterfall.
            </div>
          ) : (
            <>
              <div className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
                <div className="px-5 py-4 bg-[#111827] border-b border-[#263247] flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-sm font-semibold text-white">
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
                        <span className="text-xs font-mono text-[#F97316]">
                          · Simulated Trace (DEMO MODE)
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400">
                      {providerDisplayName(activeTrace.provider)} · {activeTrace.model} ·{' '}
                      {activeTrace.spanCount} spans (incl. Guardrail Check) · Total{' '}
                      <span className="font-mono text-slate-200">
                        {formatLatencyMs(activeTrace.totalDurationMs)}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => navigateToRequest(activeTrace.requestId)}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#1B2435] hover:bg-[#263247] border border-[#263247] rounded-md"
                  >
                    View Request {activeTrace.requestId}
                    <ExternalLink className="w-3 h-3" />
                  </button>
                </div>

                {/* Timeline Axis Header */}
                <div className="px-5 py-2 bg-[#0B0F19] border-b border-[#263247] grid grid-cols-12 text-[11px] font-mono text-slate-500">
                  <div className="col-span-5">Operation & Service</div>
                  <div className="col-span-7 flex justify-between">
                    <span>0ms</span>
                    <span>{Math.round(activeTrace.totalDurationMs * 0.25)}ms</span>
                    <span>{Math.round(activeTrace.totalDurationMs * 0.5)}ms</span>
                    <span>{Math.round(activeTrace.totalDurationMs * 0.75)}ms</span>
                    <span>{activeTrace.totalDurationMs}ms</span>
                  </div>
                </div>

                {/* Waterfall Span Rows */}
                <div className="divide-y divide-[#263247]">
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
                          ? '#FACC15'
                          : idx === 0
                            ? '#8B5CF6'
                            : span.name === 'LLM Provider Request'
                              ? '#F97316'
                              : '#38BDF8';

                    return (
                      <button
                        key={span.spanId}
                        onClick={() => setSelectedSpan(span)}
                        className={`w-full text-left px-5 py-3 grid grid-cols-12 items-center gap-3 transition-colors ${
                          isSelected ? 'bg-[#1B2435]' : 'hover:bg-[#1B2435]/50'
                        }`}
                      >
                        <div className={`col-span-5 min-w-0 ${isChild ? 'pl-4' : ''}`}>
                          <div className="flex items-center gap-1.5 text-xs font-medium text-slate-100 truncate">
                            {span.status === 'ERROR' ? (
                              <XCircle className="w-3.5 h-3.5 text-[#EF4444] shrink-0" />
                            ) : span.isSlow ? (
                              <AlertTriangle className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
                            ) : null}
                            <span className="truncate">{span.name}</span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {span.service}
                          </div>
                        </div>

                        <div className="col-span-7 flex items-center gap-2">
                          <div className="relative flex-1 h-5 bg-[#0B0F19] rounded overflow-hidden">
                            <div
                              className="absolute top-1 bottom-1 rounded-sm"
                              style={{
                                left: `${leftPct}%`,
                                width: `${widthPct}%`,
                                backgroundColor: barColor,
                              }}
                            />
                          </div>
                          <span className="w-16 text-right font-mono tabular-nums text-[11px] text-slate-300 shrink-0">
                            {formatLatencyMs(span.durationMs)}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Selected Span Inspector */}
              {selectedSpan && (
                <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#263247]">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-[#8B5CF6]" />
                      <h3 className="text-sm font-semibold text-white">{selectedSpan.name}</h3>
                      <span className="font-mono text-slate-400">({selectedSpan.service})</span>
                    </div>
                    <span
                      className={`font-mono font-medium ${
                        selectedSpan.status === 'ERROR' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                      }`}
                    >
                      Status: {selectedSpan.status}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
                    <div>
                      <div className="text-slate-500 font-sans">Span ID</div>
                      <div className="text-slate-200 mt-0.5 truncate">{selectedSpan.spanId}</div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">Parent Span</div>
                      <div className="text-slate-200 mt-0.5 truncate">
                        {selectedSpan.parentSpanId || 'root'}
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">Start Offset</div>
                      <div className="text-slate-200 mt-0.5 tabular-nums">
                        +{selectedSpan.startOffsetMs}ms
                      </div>
                    </div>
                    <div>
                      <div className="text-slate-500 font-sans">Duration</div>
                      <div className="text-[#38BDF8] mt-0.5 tabular-nums font-semibold">
                        {formatLatencyMs(selectedSpan.durationMs)}
                      </div>
                    </div>
                  </div>

                  {/* Span Attributes */}
                  <div className="space-y-1.5">
                    <div className="text-slate-400 font-medium">OpenTelemetry Attributes</div>
                    <div className="bg-[#0B0F19] border border-[#263247] rounded-md divide-y divide-[#263247]">
                      {Object.entries(selectedSpan.attributes).map(([k, v]) => (
                        <div
                          key={k}
                          className="px-3 py-2 flex items-center justify-between gap-4 font-mono text-[11px]"
                        >
                          <span className="text-slate-400">{k}</span>
                          <span className="text-slate-200 text-right break-all">{String(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {selectedSpan.events && selectedSpan.events.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-slate-400 font-medium">Span Events</div>
                      {selectedSpan.events.map((ev, i) => (
                        <div
                          key={i}
                          className="p-2.5 bg-[#0B0F19] border border-[#263247] rounded font-mono text-[11px] flex items-center justify-between gap-3"
                        >
                          <span className="text-[#F97316]">{ev.name}</span>
                          <span className="text-slate-300 flex-1">{ev.message}</span>
                          <span className="text-slate-500">+{ev.offsetMs}ms</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
