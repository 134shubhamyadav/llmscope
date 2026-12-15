import { useMemo, useState } from 'react';
import {
  Search,
  Download,
  ShieldCheck,
  ExternalLink,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import type { LogLevel, ProviderId } from '../types/telemetry';
import { downloadCsv, formatDateTime, providerDisplayName } from '../utils/format';

const LEVEL_STYLES: Record<LogLevel, string> = {
  DEBUG: 'text-slate-400',
  INFO: 'text-[#38BDF8]',
  WARN: 'text-[#FACC15]',
  ERROR: 'text-[#EF4444]',
};

export function LogsPage() {
  const { logs, navigateToRequest, navigateToTrace } = useTelemetry();

  const [search, setSearch] = useState('');
  const [levelFilter, setLevelFilter] = useState<LogLevel | 'all'>('all');
  const [providerFilter, setProviderFilter] = useState<ProviderId | 'system' | 'all'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Structured Log Explorer (Loki View)</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Correlated application and inference logs with automatic secret redaction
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

      {/* Redaction Indicator Strip */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg px-4 py-2.5 flex items-center gap-2.5 text-xs text-slate-300">
        <ShieldCheck className="w-4 h-4 text-[#22C55E] shrink-0" />
        <span>
          Automatic redaction active: API keys, Authorization headers, Bearer tokens, and credentials
          are replaced with <code className="font-mono text-[#22C55E]">[REDACTED]</code> before
          indexing or Loki export.
        </span>
      </div>

      {/* Filters */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-3.5 flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[230px]">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search log message, Request ID, Trace ID, or service..."
            className="w-full h-8 pl-8 pr-3 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-[#8B5CF6]"
          />
        </div>

        <div className="flex items-center p-0.5 bg-[#0B0F19] border border-[#263247] rounded-md">
          {(['all', 'DEBUG', 'INFO', 'WARN', 'ERROR'] as const).map((lv) => (
            <button
              key={lv}
              onClick={() => setLevelFilter(lv)}
              className={`px-2.5 py-1 text-xs font-mono rounded ${
                levelFilter === lv
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {lv === 'all' ? 'ALL' : lv}
            </button>
          ))}
        </div>

        <select
          aria-label="Provider filter"
          value={providerFilter}
          onChange={(e) => setProviderFilter(e.target.value as ProviderId | 'system' | 'all')}
          className="h-8 px-2.5 text-xs bg-[#0B0F19] border border-[#263247] rounded-md text-slate-200"
        >
          <option value="all">All Providers</option>
          <option value="openai">OpenAI</option>
          <option value="anthropic">Anthropic</option>
          <option value="ollama">Ollama</option>
          <option value="system">System</option>
        </select>
      </div>

      {/* Log Stream Table */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden divide-y divide-[#263247]">
        {filtered.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            No log entries match your current query.
          </div>
        ) : (
          filtered.slice(0, 100).map((entry) => {
            const expanded = expandedId === entry.id;
            return (
              <div key={entry.id} className="text-xs">
                <button
                  onClick={() => setExpandedId(expanded ? null : entry.id)}
                  className="w-full text-left px-4 py-2.5 hover:bg-[#1B2435]/50 transition-colors flex flex-col lg:flex-row lg:items-center gap-2 lg:gap-4"
                >
                  <div className="flex items-center gap-2.5 shrink-0 font-mono tabular-nums">
                    {expanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-slate-500" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                    )}
                    <span className="text-slate-500 w-32">{formatDateTime(entry.timestamp)}</span>
                    <span className={`font-semibold w-12 ${LEVEL_STYLES[entry.level]}`}>
                      {entry.level}
                    </span>
                    <span className="text-slate-400 w-36 truncate">{entry.service}</span>
                  </div>

                  <div className="flex-1 min-w-0 font-mono text-slate-200 truncate">
                    {entry.message}
                  </div>

                  <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-slate-400">
                    <span>{providerDisplayName(entry.provider)}</span>
                    {entry.redactedFields.length > 0 && (
                      <span className="text-[#22C55E]">redacted</span>
                    )}
                  </div>
                </button>

                {expanded && (
                  <div className="px-6 py-4 bg-[#0B0F19] border-t border-[#263247] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="flex flex-wrap items-center gap-4 font-mono text-[11px] text-slate-400">
                        <span>
                          model: <span className="text-slate-200">{entry.model}</span>
                        </span>
                        <span>
                          env: <span className="text-slate-200">{entry.environment}</span>
                        </span>
                        {entry.requestId && (
                          <span>
                            request_id: <span className="text-[#38BDF8]">{entry.requestId}</span>
                          </span>
                        )}
                        {entry.traceId && (
                          <span>
                            trace_id: <span className="text-[#8B5CF6]">{entry.traceId}</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        {entry.requestId && (
                          <button
                            onClick={() => navigateToRequest(entry.requestId!)}
                            className="px-2.5 py-1 text-[11px] font-medium bg-[#151C2C] hover:bg-[#1B2435] text-slate-200 border border-[#263247] rounded inline-flex items-center gap-1"
                          >
                            Open Request
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                        {entry.traceId && (
                          <button
                            onClick={() => navigateToTrace(entry.traceId!)}
                            className="px-2.5 py-1 text-[11px] font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded inline-flex items-center gap-1"
                          >
                            Correlated Trace
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    </div>

                    <pre className="p-3 bg-[#111827] border border-[#263247] rounded font-mono text-[11px] text-slate-300 overflow-x-auto">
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
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
