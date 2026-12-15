import { useMemo, useState } from 'react';
import {
  Search,
  Download,
  ArrowUpDown,
  X,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Clock,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import type { LLMRequestRecord, ProviderId } from '../types/telemetry';
import {
  downloadCsv,
  formatCurrency,
  formatDateTime,
  formatLatencyMs,
  providerDisplayName,
} from '../utils/format';

type SortKey = 'timestamp' | 'latencyMs' | 'totalTokens' | 'estimatedCostInr';

export function RequestsPage() {
  const {
    requests,
    logs,
    settings,
    providers,
    selectedRequestId,
    setSelectedRequestId,
    navigateToTrace,
  } = useTelemetry();

  const [search, setSearch] = useState('');
  const [providerFilter, setProviderFilter] = useState<ProviderId | 'all'>('all');
  const [modelFilter, setModelFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'success' | 'error'>('all');
  const [latencyFilter, setLatencyFilter] = useState<'all' | '1000' | '2000' | '3000'>('all');
  const [sortKey, setSortKey] = useState<SortKey>('timestamp');
  const [sortAsc, setSortAsc] = useState(false);

  const allModels = providers.flatMap((p) => p.models.map((m) => m.id));

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minLat = latencyFilter === 'all' ? 0 : Number(latencyFilter);

    const list = requests.filter((r) => {
      if (providerFilter !== 'all' && r.provider !== providerFilter) return false;
      if (modelFilter !== 'all' && r.model !== modelFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (minLat > 0 && r.latencyMs < minLat) return false;
      if (
        q &&
        !r.id.toLowerCase().includes(q) &&
        !r.traceId.toLowerCase().includes(q) &&
        !r.model.toLowerCase().includes(q) &&
        !r.provider.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    list.sort((a, b) => {
      let cmp = 0;
      if (sortKey === 'timestamp') {
        cmp = a.timestamp.localeCompare(b.timestamp);
      } else {
        cmp = a[sortKey] - b[sortKey];
      }
      return sortAsc ? cmp : -cmp;
    });

    return list;
  }, [requests, search, providerFilter, modelFilter, statusFilter, latencyFilter, sortKey, sortAsc]);

  const activeRequest: LLMRequestRecord | null = useMemo(
    () => requests.find((r) => r.id === selectedRequestId) || null,
    [requests, selectedRequestId]
  );

  const relatedLogs = useMemo(() => {
    if (!activeRequest) return [];
    return logs.filter(
      (l) => l.requestId === activeRequest.id || l.traceId === activeRequest.traceId
    );
  }, [activeRequest, logs]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortAsc((v) => !v);
    } else {
      setSortKey(key);
      setSortAsc(false);
    }
  };

  const handleExportCsv = () => {
    downloadCsv(
      'llmscope-requests.csv',
      [
        'Request ID',
        'Timestamp',
        'Provider',
        'Model',
        'Status',
        'HTTP Status',
        'Latency (ms)',
        'Input Tokens',
        'Output Tokens',
        `Est Cost (${settings.currency})`,
        'Trace ID',
      ],
      filtered.map((r) => [
        r.id,
        r.timestamp,
        r.provider,
        r.model,
        r.status,
        r.httpStatus,
        r.latencyMs,
        r.inputTokens,
        r.outputTokens,
        settings.currency === 'INR' ? r.estimatedCostInr : r.estimatedCostUsd,
        r.traceId,
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">AI Request Explorer</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Inspect individual inference calls, latency breakdowns, token usage, and correlated traces
          </p>
        </div>
        <button
          onClick={handleExportCsv}
          className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md"
        >
          <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
          Export CSV ({filtered.length})
        </button>
      </div>

      {/* Filters */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[210px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by Request ID, Trace ID, or model..."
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

        <select
          aria-label="Model filter"
          value={modelFilter}
          onChange={(e) => setModelFilter(e.target.value)}
          className="h-8 px-2.5 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-200"
        >
          <option value="all">All Models</option>
          {allModels.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>

        <div className="flex items-center p-0.5 bg-[#0B0F19] border border-[#263247] rounded-md">
          {(['all', 'success', 'error'] as const).map((st) => (
            <button
              key={st}
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1 text-xs rounded capitalize ${
                statusFilter === st
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {st}
            </button>
          ))}
        </div>

        <select
          aria-label="Latency threshold"
          value={latencyFilter}
          onChange={(e) => setLatencyFilter(e.target.value as 'all' | '1000' | '2000' | '3000')}
          className="h-8 px-2.5 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-200"
        >
          <option value="all">Any Latency</option>
          <option value="1000">&gt; 1.0s</option>
          <option value="2000">&gt; 2.0s</option>
          <option value="3000">&gt; 3.0s</option>
        </select>
      </div>

      {/* Requests Table */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#111827] text-slate-400 border-b border-[#263247]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Request ID</th>
                <th className="px-4 py-2.5 font-medium">
                  <button
                    onClick={() => toggleSort('timestamp')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Timestamp
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5 font-medium">Provider</th>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">
                  <button
                    onClick={() => toggleSort('latencyMs')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Latency
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5 font-medium text-right">In Tok</th>
                <th className="px-4 py-2.5 font-medium text-right">Out Tok</th>
                <th className="px-4 py-2.5 font-medium text-right">
                  <button
                    onClick={() => toggleSort('estimatedCostInr')}
                    className="inline-flex items-center gap-1 hover:text-white"
                  >
                    Est. Cost
                    <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="px-4 py-2.5 font-medium">Trace ID</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263247]">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={10} className="px-4 py-10 text-center text-slate-400">
                    No requests match the active filters.
                  </td>
                </tr>
              ) : (
                filtered.slice(0, 80).map((req) => (
                  <tr
                    key={req.id}
                    onClick={() => setSelectedRequestId(req.id)}
                    className={`cursor-pointer transition-colors ${
                      selectedRequestId === req.id
                        ? 'bg-[#1B2435]'
                        : 'hover:bg-[#1B2435]/50'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono text-[#38BDF8] whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {formatDateTime(req.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 text-slate-200 whitespace-nowrap">
                      {providerDisplayName(req.provider)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-200 whitespace-nowrap">
                      {req.model}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          req.status === 'success' ? 'text-[#22C55E]' : 'text-[#EF4444]'
                        }`}
                      >
                        {req.status === 'success' ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <XCircle className="w-3.5 h-3.5" />
                        )}
                        {req.httpStatus}
                      </span>
                    </td>
                    <td
                      className={`px-4 py-2.5 font-mono tabular-nums text-right whitespace-nowrap ${
                        req.latencyMs > 2500
                          ? 'text-[#EF4444] font-semibold'
                          : req.latencyMs > 1500
                            ? 'text-[#FACC15]'
                            : 'text-slate-200'
                      }`}
                    >
                      {formatLatencyMs(req.latencyMs)}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-300">
                      {req.inputTokens}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-300">
                      {req.outputTokens}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-slate-200 whitespace-nowrap">
                      {formatCurrency(req.estimatedCostUsd, req.estimatedCostInr, settings.currency)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-slate-400 whitespace-nowrap">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          navigateToTrace(req.traceId);
                        }}
                        className="hover:text-[#8B5CF6] underline decoration-slate-600"
                      >
                        {req.traceId.slice(0, 12)}…
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Request Details Slide-over Drawer */}
      {activeRequest && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60">
          <button
            className="flex-1"
            onClick={() => setSelectedRequestId(null)}
            aria-label="Close request panel"
          />
          <div className="w-full max-w-xl bg-[#151C2C] border-l border-[#263247] h-full overflow-y-auto flex flex-col">
            <div className="sticky top-0 z-10 px-5 py-4 bg-[#111827] border-b border-[#263247] flex items-center justify-between">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-white">
                    {activeRequest.id}
                  </span>
                  <span
                    className={`text-xs font-mono ${
                      activeRequest.status === 'success' ? 'text-[#22C55E]' : 'text-[#EF4444]'
                    }`}
                  >
                    HTTP {activeRequest.httpStatus}
                  </span>
                </div>
                <div className="text-xs text-slate-400 mt-0.5">
                  {providerDisplayName(activeRequest.provider)} · {activeRequest.model} ·{' '}
                  {activeRequest.source === 'demo' ? 'Simulated Telemetry' : 'Live Telemetry'}
                </div>
              </div>
              <button
                onClick={() => setSelectedRequestId(null)}
                className="p-1.5 text-slate-400 hover:text-white rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-5 text-xs">
              {/* Metadata Grid */}
              <div className="grid grid-cols-2 gap-3 pb-4 border-b border-[#263247]">
                <div>
                  <div className="text-slate-500">Timestamp</div>
                  <div className="font-mono text-slate-200 mt-0.5">
                    {formatDateTime(activeRequest.timestamp)}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Environment</div>
                  <div className="text-slate-200 capitalize mt-0.5">{activeRequest.environment}</div>
                </div>
                <div>
                  <div className="text-slate-500">Endpoint</div>
                  <div className="font-mono text-slate-200 mt-0.5">{activeRequest.endpoint}</div>
                </div>
                <div>
                  <div className="text-slate-500">Estimated Cost</div>
                  <div className="font-mono text-[#FACC15] font-semibold mt-0.5">
                    {formatCurrency(
                      activeRequest.estimatedCostUsd,
                      activeRequest.estimatedCostInr,
                      settings.currency
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Throughput (tok/s)</div>
                  <div className="font-mono tabular-nums text-[#38BDF8] font-medium mt-0.5">
                    {activeRequest.tokensPerSec > 0 ? `${activeRequest.tokensPerSec} tok/s` : '—'}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Guardrail & Finish</div>
                  <div className="font-mono mt-0.5">
                    <span
                      className={
                        activeRequest.guardrail?.status === 'flagged'
                          ? 'text-[#FACC15] font-semibold'
                          : 'text-[#22C55E]'
                      }
                    >
                      {activeRequest.guardrail?.status === 'flagged'
                        ? `flagged (${activeRequest.guardrail.flags.join(', ')})`
                        : `pass (${activeRequest.guardrail?.checksPassed ?? 4}/${activeRequest.guardrail?.checksRun ?? 4})`}
                    </span>
                    <span className="text-slate-500">
                      {' '}· {activeRequest.guardrail?.finishReason || 'stop'}
                    </span>
                  </div>
                </div>
              </div>

              {activeRequest.failoverFrom && (
                <div className="bg-[#11202A] border border-[#38BDF8]/40 rounded-md p-3 text-slate-200">
                  <span className="font-semibold text-[#38BDF8]">Circuit Breaker Failover:</span>{' '}
                  Automatically rerouted from{' '}
                  <span className="font-mono">{activeRequest.failoverFrom}</span> →{' '}
                  <span className="font-mono">
                    {activeRequest.provider}/{activeRequest.model}
                  </span>
                </div>
              )}

              {/* Error Block if failed */}
              {activeRequest.errorMessage && (
                <div className="bg-[#1B1218] border border-[#EF4444]/50 rounded-md p-3.5 space-y-1">
                  <div className="font-semibold text-[#EF4444]">
                    Error: {activeRequest.errorType}
                  </div>
                  <p className="text-slate-300 font-mono">{activeRequest.errorMessage}</p>
                </div>
              )}

              {/* Timing Breakdown */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#38BDF8]" />
                    Timing Breakdown
                  </span>
                  <span className="font-mono text-slate-300">
                    Total {formatLatencyMs(activeRequest.latencyMs)}
                  </span>
                </div>
                {[
                  { label: 'Auth & Queue', ms: activeRequest.timing.authAndQueueMs, color: '#8B5CF6' },
                  { label: 'Prompt Prep & Guardrails', ms: activeRequest.timing.promptPrepMs, color: '#38BDF8' },
                  { label: 'Provider TTFT', ms: activeRequest.timing.providerTtftMs, color: '#F97316' },
                  { label: 'Token Stream', ms: activeRequest.timing.providerStreamMs, color: '#22C55E' },
                  { label: 'Post-Processing', ms: activeRequest.timing.postProcessMs, color: '#FACC15' },
                ].map((stage) => {
                  const pct = Math.max(2, Math.min(100, (stage.ms / Math.max(1, activeRequest.latencyMs)) * 100));
                  return (
                    <div key={stage.label} className="space-y-1">
                      <div className="flex justify-between text-[11px]">
                        <span className="text-slate-400">{stage.label}</span>
                        <span className="font-mono tabular-nums text-slate-200">{stage.ms}ms</span>
                      </div>
                      <div className="h-1.5 bg-[#0B0F19] rounded overflow-hidden">
                        <div
                          className="h-full rounded"
                          style={{ width: `${pct}%`, backgroundColor: stage.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Token Usage & Safe Prompt Summary */}
              <div className="grid grid-cols-3 gap-3 py-3 border-y border-[#263247]">
                <div>
                  <div className="text-slate-500">Input Tokens</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
                    {activeRequest.inputTokens}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Output Tokens</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-white mt-0.5">
                    {activeRequest.outputTokens}
                  </div>
                </div>
                <div>
                  <div className="text-slate-500">Total Tokens</div>
                  <div className="font-mono tabular-nums text-sm font-semibold text-[#38BDF8] mt-0.5">
                    {activeRequest.totalTokens}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-slate-400 font-medium">Redacted Prompt Metadata</div>
                <div className="p-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-300">
                  {activeRequest.promptSummary}
                </div>
              </div>

              {/* Associated Trace Link */}
              <div className="flex items-center justify-between p-3 bg-[#0B0F19] border border-[#263247] rounded-md">
                <div className="min-w-0">
                  <div className="text-slate-500 text-[11px]">OpenTelemetry Trace ID</div>
                  <div className="font-mono text-slate-200 truncate">{activeRequest.traceId}</div>
                </div>
                <button
                  onClick={() => {
                    setSelectedRequestId(null);
                    navigateToTrace(activeRequest.traceId);
                  }}
                  className="px-3 py-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md inline-flex items-center gap-1 shrink-0"
                >
                  Open Waterfall
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>

              {/* Related Logs */}
              <div className="space-y-2">
                <div className="font-semibold text-white">
                  Correlated Logs ({relatedLogs.length})
                </div>
                {relatedLogs.length === 0 ? (
                  <div className="text-slate-500">No structured logs linked to this request.</div>
                ) : (
                  <div className="space-y-2">
                    {relatedLogs.map((l) => (
                      <div
                        key={l.id}
                        className="p-2.5 bg-[#0B0F19] border border-[#263247] rounded font-mono text-[11px] space-y-1"
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={
                              l.level === 'ERROR'
                                ? 'text-[#EF4444]'
                                : l.level === 'WARN'
                                  ? 'text-[#FACC15]'
                                  : 'text-[#38BDF8]'
                            }
                          >
                            {l.level} · {l.service}
                          </span>
                          <span className="text-slate-500">{formatDateTime(l.timestamp)}</span>
                        </div>
                        <div className="text-slate-300 break-words">{l.message}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
