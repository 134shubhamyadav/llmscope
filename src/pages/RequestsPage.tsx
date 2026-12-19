import { useMemo, useState } from 'react';
import {
  Download,
  ArrowUpDown,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Clock,
  ListFilter,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  Drawer,
  EmptyState,
  NoticeBanner,
  PageHeader,
  PaginationBar,
  Panel,
  SearchInput,
  SegmentedControl,
  Select,
} from '../components/ui';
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
  const [page, setPage] = useState(1);
  const pageSize = 25;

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

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedRequests = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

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
      <PageHeader
        title="AI Request Explorer"
        description="Inspect individual inference calls, latency breakdowns, token usage, and correlated OpenTelemetry traces."
        actions={
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            Export CSV ({filtered.length})
          </Button>
        }
      />

      {/* Filters */}
      <div className="bg-[#11131B] border border-white/[0.08] rounded-[10px] p-3 flex flex-wrap items-center gap-2.5">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search by Request ID, Trace ID, or model…"
          className="flex-1 min-w-[210px]"
        />

        <Select
          aria-label="Provider filter"
          value={providerFilter}
          onChange={(e) => {
            setProviderFilter(e.target.value as ProviderId | 'all');
            setPage(1);
          }}
        >
          <option value="all">All Providers</option>
          <option value="openai">OpenAI</option>
          <option value="groq">Groq</option>
          <option value="openrouter">OpenRouter</option>
          <option value="ollama">Ollama</option>
        </Select>

        <Select
          aria-label="Model filter"
          value={modelFilter}
          onChange={(e) => {
            setModelFilter(e.target.value);
            setPage(1);
          }}
        >
          <option value="all">All Models</option>
          {allModels.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </Select>

        <SegmentedControl
          layoutId="requests-status-filter"
          size="xs"
          value={statusFilter}
          onChange={(v) => {
            setStatusFilter(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: 'All' },
            { value: 'success', label: 'Success' },
            { value: 'error', label: 'Error' },
          ]}
        />

        <Select
          aria-label="Latency threshold"
          value={latencyFilter}
          onChange={(e) => {
            setLatencyFilter(e.target.value as 'all' | '1000' | '2000' | '3000');
            setPage(1);
          }}
        >
          <option value="all">Any Latency</option>
          <option value="1000">&gt; 1.0s</option>
          <option value="2000">&gt; 2.0s</option>
          <option value="3000">&gt; 3.0s</option>
        </Select>
      </div>

      {/* Requests Table */}
      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={ListFilter}
            title="No matching requests"
            description="Adjust your search query, provider, status, or latency threshold to inspect recorded inference calls."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#0D0F16] text-[#9BA3B5] border-b border-white/[0.075]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Request ID</th>
                  <th className="px-4 py-2.5 font-medium">
                    <button
                      type="button"
                      onClick={() => toggleSort('timestamp')}
                      className="inline-flex items-center gap-1 hover:text-[#F3F4F8] transition-colors"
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
                      type="button"
                      onClick={() => toggleSort('latencyMs')}
                      className="inline-flex items-center gap-1 hover:text-[#F3F4F8] transition-colors"
                    >
                      Latency
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 font-medium text-right">In Tok</th>
                  <th className="px-4 py-2.5 font-medium text-right">Out Tok</th>
                  <th className="px-4 py-2.5 font-medium text-right">
                    <button
                      type="button"
                      onClick={() => toggleSort('estimatedCostInr')}
                      className="inline-flex items-center gap-1 hover:text-[#F3F4F8] transition-colors"
                    >
                      Est. Cost
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="px-4 py-2.5 font-medium">Trace ID</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {paginatedRequests.map((req) => (
                  <tr
                    key={req.id}
                    onClick={() => setSelectedRequestId(req.id)}
                    className={`cursor-pointer transition-colors ${
                      selectedRequestId === req.id ? 'bg-white/[0.05]' : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    <td className="px-4 py-2.5 font-mono text-[#38BDF8] whitespace-nowrap">
                      {req.id}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-[#9BA3B5] whitespace-nowrap">
                      {formatDateTime(req.timestamp)}
                    </td>
                    <td className="px-4 py-2.5 text-[#E2E6F0] whitespace-nowrap">
                      {providerDisplayName(req.provider)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#E2E6F0] whitespace-nowrap">
                      {req.model}
                    </td>
                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1 font-mono font-medium ${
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
                            ? 'text-[#F59E0B]'
                            : 'text-[#E2E6F0]'
                      }`}
                    >
                      {formatLatencyMs(req.latencyMs)}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[#C8CFDE]">
                      {req.inputTokens}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[#C8CFDE]">
                      {req.outputTokens}
                    </td>
                    <td className="px-4 py-2.5 font-mono tabular-nums text-right text-[#E2E6F0] whitespace-nowrap">
                      {formatCurrency(req.estimatedCostUsd, req.estimatedCostInr, settings.currency)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-[#9BA3B5] whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigateToTrace(req.traceId);
                        }}
                        className="hover:text-[#9B90FF] underline decoration-white/20 transition-colors"
                      >
                        {req.traceId.slice(0, 12)}…
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={pageSize}
          itemLabel="requests"
          onPageChange={setPage}
        />
      </Panel>

      {/* Accessible Request Details Slide-over Drawer */}
      <Drawer
        open={Boolean(activeRequest)}
        onClose={() => setSelectedRequestId(null)}
        title={
          activeRequest ? (
            <div className="flex items-center gap-2.5">
              <span className="font-mono">{activeRequest.id}</span>
              <span
                className={`text-xs font-mono font-medium ${
                  activeRequest.status === 'success' ? 'text-[#22C55E]' : 'text-[#EF4444]'
                }`}
              >
                HTTP {activeRequest.httpStatus}
              </span>
            </div>
          ) : (
            ''
          )
        }
        subtitle={
          activeRequest
            ? `${providerDisplayName(activeRequest.provider)} · ${activeRequest.model} · ${
                activeRequest.source === 'demo' ? 'Simulated Telemetry' : 'Live Telemetry'
              }`
            : undefined
        }
      >
        {activeRequest && (
          <div className="p-5 space-y-5 text-xs">
            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-3.5 pb-4 border-b border-white/[0.075]">
              <div>
                <div className="text-[#687185]">Timestamp</div>
                <div className="font-mono tabular-nums text-[#E2E6F0] mt-0.5">
                  {formatDateTime(activeRequest.timestamp)}
                </div>
              </div>
              <div>
                <div className="text-[#687185]">Environment</div>
                <div className="text-[#E2E6F0] capitalize mt-0.5">{activeRequest.environment}</div>
              </div>
              <div>
                <div className="text-[#687185]">Endpoint</div>
                <div className="font-mono text-[#E2E6F0] mt-0.5">{activeRequest.endpoint}</div>
              </div>
              <div>
                <div className="text-[#687185]">Estimated Cost</div>
                <div className="font-mono tabular-nums text-[#EAB308] font-semibold mt-0.5">
                  {formatCurrency(
                    activeRequest.estimatedCostUsd,
                    activeRequest.estimatedCostInr,
                    settings.currency
                  )}
                </div>
              </div>
              <div>
                <div className="text-[#687185]">Throughput (tok/s)</div>
                <div className="font-mono tabular-nums text-[#38BDF8] font-medium mt-0.5">
                  {activeRequest.tokensPerSec > 0 ? `${activeRequest.tokensPerSec} tok/s` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[#687185]">Guardrail &amp; Finish</div>
                <div className="font-mono mt-0.5">
                  <span
                    className={
                      activeRequest.guardrail?.status === 'flagged'
                        ? 'text-[#F59E0B] font-semibold'
                        : 'text-[#22C55E]'
                    }
                  >
                    {activeRequest.guardrail?.status === 'flagged'
                      ? `flagged (${activeRequest.guardrail.flags.join(', ')})`
                      : `pass (${activeRequest.guardrail?.checksPassed ?? 4}/${
                          activeRequest.guardrail?.checksRun ?? 4
                        })`}
                  </span>
                  <span className="text-[#687185]">
                    {' '}
                    · {activeRequest.guardrail?.finishReason || 'stop'}
                  </span>
                </div>
              </div>
            </div>

            {activeRequest.failoverFrom && (
              <NoticeBanner tone="info" title="Circuit Breaker Failover">
                Automatically rerouted from{' '}
                <span className="font-mono text-[#F3F4F8]">{activeRequest.failoverFrom}</span> →{' '}
                <span className="font-mono text-[#F3F4F8]">
                  {activeRequest.provider}/{activeRequest.model}
                </span>
              </NoticeBanner>
            )}

            {activeRequest.errorMessage && (
              <NoticeBanner tone="danger" title={`Error: ${activeRequest.errorType}`}>
                <span className="font-mono">{activeRequest.errorMessage}</span>
              </NoticeBanner>
            )}

            {/* Timing Breakdown */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-[#F3F4F8] inline-flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#38BDF8]" />
                  Timing Breakdown
                </span>
                <span className="font-mono tabular-nums text-[#C8CFDE]">
                  Total {formatLatencyMs(activeRequest.latencyMs)}
                </span>
              </div>
              {[
                {
                  label: 'Auth & Validation',
                  ms: activeRequest.timing.authAndQueueMs,
                  color: '#7C6FF7',
                },
                {
                  label: 'Prompt Processing',
                  ms: activeRequest.timing.promptPrepMs,
                  color: '#38BDF8',
                },
                {
                  label: 'Provider Selection',
                  ms: activeRequest.timing.providerSelectionMs ?? 2,
                  color: '#6366F1',
                },
                {
                  label: 'Provider TTFT',
                  ms: activeRequest.timing.providerTtftMs,
                  color: '#F59E0B',
                },
                {
                  label: 'Token Stream',
                  ms: activeRequest.timing.providerStreamMs,
                  color: '#22C55E',
                },
                {
                  label: 'Response Processing',
                  ms: activeRequest.timing.postProcessMs,
                  color: '#EAB308',
                },
                {
                  label: 'Guardrail Evaluation',
                  ms: activeRequest.timing.guardrailMs ?? 4,
                  color: '#EC4899',
                },
              ].map((stage) => {
                const pct = Math.max(
                  2,
                  Math.min(100, (stage.ms / Math.max(1, activeRequest.latencyMs)) * 100)
                );
                return (
                  <div key={stage.label} className="space-y-1">
                    <div className="flex justify-between text-[11px]">
                      <span className="text-[#9BA3B5]">{stage.label}</span>
                      <span className="font-mono tabular-nums text-[#E2E6F0]">{stage.ms}ms</span>
                    </div>
                    <div className="h-1.5 bg-[#090A0F] rounded overflow-hidden">
                      <div
                        className="h-full rounded"
                        style={{ width: `${pct}%`, backgroundColor: stage.color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Unified 4-Cell Token & Usage Strip */}
            <div className="border border-white/[0.08] rounded-[8px] overflow-hidden bg-white/[0.06] grid grid-cols-2 sm:grid-cols-4 gap-px">
              <div className="bg-[#0D0F16] px-3 py-2.5">
                <div className="text-[#687185]">Input Tokens</div>
                <div className="font-mono tabular-nums text-sm font-semibold text-[#F3F4F8] mt-0.5">
                  {activeRequest.inputTokens}
                </div>
              </div>
              <div className="bg-[#0D0F16] px-3 py-2.5">
                <div className="text-[#687185]">Output Tokens</div>
                <div className="font-mono tabular-nums text-sm font-semibold text-[#F3F4F8] mt-0.5">
                  {activeRequest.outputTokens}
                </div>
              </div>
              <div className="bg-[#0D0F16] px-3 py-2.5">
                <div className="text-[#687185]">Usage Source</div>
                <div className="font-mono text-sm font-semibold text-[#38BDF8] mt-0.5 capitalize">
                  {activeRequest.usageSource || 'reported'}
                </div>
              </div>
              <div className="bg-[#0D0F16] px-3 py-2.5">
                <div className="text-[#687185]">Retries / Mode</div>
                <div className="font-mono tabular-nums text-sm font-semibold text-[#E2E6F0] mt-0.5">
                  {activeRequest.retryCount ?? 0} · {activeRequest.streaming ? 'SSE' : 'REST'}
                </div>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="text-[#9BA3B5] font-medium">Redacted Prompt Metadata</div>
              <div className="p-3 bg-[#090A0F] border border-white/[0.075] rounded-[8px] text-[#C8CFDE] leading-relaxed">
                {activeRequest.promptSummary}
              </div>
            </div>

            {/* Associated Trace Link */}
            <div className="flex items-center justify-between gap-3 p-3.5 bg-[#090A0F] border border-white/[0.08] rounded-[8px]">
              <div className="min-w-0">
                <div className="text-[#687185] text-[11px]">OpenTelemetry Trace ID</div>
                <div className="font-mono text-[#E2E6F0] truncate mt-0.5">
                  {activeRequest.traceId}
                </div>
              </div>
              <Button
                variant="primary"
                size="xs"
                onClick={() => {
                  setSelectedRequestId(null);
                  navigateToTrace(activeRequest.traceId);
                }}
              >
                Open Waterfall
                <ExternalLink className="w-3 h-3" />
              </Button>
            </div>

            {/* Related Logs */}
            <div className="space-y-2">
              <div className="font-semibold text-[#F3F4F8]">
                Correlated Logs ({relatedLogs.length})
              </div>
              {relatedLogs.length === 0 ? (
                <div className="text-[#687185]">No structured logs linked to this request.</div>
              ) : (
                <div className="divide-y divide-white/[0.06] border border-white/[0.08] rounded-[8px] bg-[#090A0F] overflow-hidden">
                  {relatedLogs.map((l) => (
                    <div key={l.id} className="p-3 font-mono text-[11px] space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={
                            l.level === 'ERROR'
                              ? 'text-[#EF4444]'
                              : l.level === 'WARN'
                                ? 'text-[#F59E0B]'
                                : 'text-[#38BDF8]'
                          }
                        >
                          {l.level} · {l.service}
                        </span>
                        <span className="text-[#687185]">{formatDateTime(l.timestamp)}</span>
                      </div>
                      <div className="text-[#C8CFDE] break-words">{l.message}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Drawer>
    </div>
  );
}
