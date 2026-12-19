import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Download,
  ExternalLink,
  ChevronDown,
  ChevronRight,
  ScrollText,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  EmptyState,
  NoticeBanner,
  PageHeader,
  PaginationBar,
  Panel,
  SearchInput,
  SegmentedControl,
  Select,
} from '../components/ui';
import type { LogLevel, ProviderId } from '../types/telemetry';
import { downloadCsv, formatDateTime, providerDisplayName } from '../utils/format';

const LEVEL_STYLES: Record<LogLevel, string> = {
  DEBUG: 'text-[#687185]',
  INFO: 'text-[#38BDF8]',
  WARN: 'text-[#F59E0B]',
  ERROR: 'text-[#EF4444]',
};

export function LogsPage() {
  const { logs, navigateToRequest, navigateToTrace } = useTelemetry();

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<LogLevel | 'all'>('all');
  const [providerFilter, setProviderFilter] = useState<ProviderId | 'system' | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 30;

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter !== 'all' && l.level !== levelFilter) return false;
      if (providerFilter !== 'all' && l.provider !== providerFilter) return false;
      if (
        q &&
        !l.message.toLowerCase().includes(q) &&
        !l.service.toLowerCase().includes(q) &&
        !l.model.toLowerCase().includes(q) &&
        !(l.requestId || '').toLowerCase().includes(q) &&
        !(l.traceId || '').toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, search, levelFilter, providerFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paginatedLogs = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleExportCsv = () => {
    downloadCsv(
      'llmscope-structured-logs.csv',
      ['Timestamp', 'Level', 'Service', 'Provider', 'Model', 'Request ID', 'Trace ID', 'Message'],
      filtered.map((l) => [
        l.timestamp,
        l.level,
        l.service,
        l.provider,
        l.model,
        l.requestId || '',
        l.traceId || '',
        l.message,
      ])
    );
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Structured Log Explorer (Loki View)"
        description="Correlated application and inference logs with automatic secret redaction."
        actions={
          <Button variant="secondary" size="sm" onClick={handleExportCsv}>
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            Export CSV ({filtered.length})
          </Button>
        }
      />

      {/* Redaction Indicator Strip */}
      <NoticeBanner tone="success">
        Automatic redaction active: API keys, Authorization headers, Bearer tokens, and credentials
        are replaced with <code className="font-mono text-[#22C55E]">[REDACTED]</code> before
        indexing or Loki export.
      </NoticeBanner>

      {/* Filters */}
      <div className="bg-[#11131B] border border-white/[0.08] rounded-[10px] p-3 flex flex-wrap items-center gap-2.5">
        <SearchInput
          value={search}
          onChange={(v) => {
            setSearch(v);
            setPage(1);
          }}
          placeholder="Search log message, Request ID, Trace ID, or service…"
          className="flex-1 min-w-[230px]"
        />

        <SegmentedControl
          layoutId="logs-level-filter"
          size="xs"
          value={levelFilter}
          onChange={(v) => {
            setLevelFilter(v);
            setPage(1);
          }}
          options={[
            { value: 'all', label: <span className="font-mono">ALL</span> },
            { value: 'DEBUG', label: <span className="font-mono">DEBUG</span> },
            { value: 'INFO', label: <span className="font-mono">INFO</span> },
            { value: 'WARN', label: <span className="font-mono">WARN</span> },
            { value: 'ERROR', label: <span className="font-mono">ERROR</span> },
          ]}
        />

        <Select
          aria-label="Provider filter"
          value={providerFilter}
          onChange={(e) => {
            setProviderFilter(e.target.value as ProviderId | 'system' | 'all');
            setPage(1);
          }}
        >
          <option value="all">All Providers</option>
          <option value="openai">OpenAI</option>
          <option value="groq">Groq</option>
          <option value="openrouter">OpenRouter</option>
          <option value="ollama">Ollama</option>
          <option value="system">System</option>
        </Select>
      </div>

      {/* Log Stream Table */}
      <Panel>
        {filtered.length === 0 ? (
          <EmptyState
            icon={ScrollText}
            title="No log entries match"
            description="Adjust your search query, severity level, or provider filter to view structured logs."
          />
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {paginatedLogs.map((entry) => {
              const expanded = expandedId === entry.id;
              return (
                <div key={entry.id} className="text-xs">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : entry.id)}
                    aria-expanded={expanded}
                    className={`w-full text-left px-4 py-2.5 transition-colors flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-4 ${
                      expanded ? 'bg-white/[0.04]' : 'hover:bg-white/[0.025]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                      {expanded ? (
                        <ChevronDown className="w-3.5 h-3.5 text-[#687185]" />
                      ) : (
                        <ChevronRight className="w-3.5 h-3.5 text-[#687185]" />
                      )}
                      <span className="text-[#687185] w-32">{formatDateTime(entry.timestamp)}</span>
                      <span className={`font-semibold w-12 ${LEVEL_STYLES[entry.level]}`}>
                        {entry.level}
                      </span>
                      <span className="text-[#9BA3B5] w-36 truncate">{entry.service}</span>
                    </div>

                    <div className="flex-1 min-w-0 font-mono text-[#E2E6F0] truncate">
                      {entry.message}
                    </div>

                    <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-[#9BA3B5]">
                      <span>{providerDisplayName(entry.provider)}</span>
                      {entry.redactedFields.length > 0 && (
                        <span className="text-[#22C55E]">redacted</span>
                      )}
                    </div>
                  </button>

                  <AnimatePresence initial={false}>
                    {expanded && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.16 }}
                        className="overflow-hidden"
                      >
                        <div className="px-6 py-4 bg-[#090A0F] border-t border-white/[0.075] space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-[#9BA3B5]">
                              <span>
                                model: <span className="text-[#F3F4F8]">{entry.model}</span>
                              </span>
                              <span>
                                env: <span className="text-[#F3F4F8]">{entry.environment}</span>
                              </span>
                              {entry.requestId && (
                                <span>
                                  request_id:{' '}
                                  <span className="text-[#38BDF8]">{entry.requestId}</span>
                                </span>
                              )}
                              {entry.traceId && (
                                <span>
                                  trace_id: <span className="text-[#9B90FF]">{entry.traceId}</span>
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-2">
                              {entry.requestId && (
                                <Button
                                  variant="secondary"
                                  size="xs"
                                  onClick={() => navigateToRequest(entry.requestId!)}
                                >
                                  Open Request
                                  <ExternalLink className="w-3 h-3" />
                                </Button>
                              )}
                              {entry.traceId && (
                                <Button
                                  variant="primary"
                                  size="xs"
                                  onClick={() => navigateToTrace(entry.traceId!)}
                                >
                                  Correlated Trace
                                  <ExternalLink className="w-3 h-3" />
                                </Button>
                              )}
                            </div>
                          </div>

                          <pre className="p-3.5 bg-[#0D0F16] border border-white/[0.08] rounded-[8px] font-mono text-[11px] text-[#C8CFDE] overflow-x-auto leading-relaxed">
                            {JSON.stringify(
                              {
                                timestamp: entry.timestamp,
                                level: entry.level,
                                service: entry.service,
                                provider: entry.provider,
                                model: entry.model,
                                request_id: entry.requestId,
                                trace_id: entry.traceId,
                                redacted_fields: entry.redactedFields,
                                attributes: entry.attributes,
                                message: entry.message,
                              },
                              null,
                              2
                            )}
                          </pre>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              );
            })}
          </div>
        )}

        <PaginationBar
          page={safePage}
          totalPages={totalPages}
          totalItems={filtered.length}
          pageSize={pageSize}
          itemLabel="logs"
          onPageChange={setPage}
        />
      </Panel>
    </div>
  );
}
