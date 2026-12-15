import { useState } from 'react';
import { Download, Info, Save } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { useTelemetry } from '../context/TelemetryContext';
import {
  downloadCsv,
  formatCurrency,
  formatNumber,
  providerDisplayName,
} from '../utils/format';

const TOOLTIP_STYLE = {
  backgroundColor: '#111827',
  borderColor: '#263247',
  borderRadius: '6px',
  fontSize: '12px',
  color: '#E2E8F0',
};

export function AnalyticsPage() {
  const { overview, pricing, settings, setCurrency, updatePricing } = useTelemetry();

  const [drafts, setDrafts] = useState<
    Record<string, { input: string; output: string }>
  >({});

  if (!overview) {
    return <div className="text-xs text-slate-400">Loading cost analytics…</div>;
  }

  const usdRate = settings.usdToInrRate || 84;
  const totalReq = Math.max(1, overview.kpis.totalRequests);
  const totalTok = Math.max(1, overview.kpis.totalTokens);

  const costPerRequestUsd = overview.kpis.estimatedCostUsd / totalReq;
  const costPerRequestInr = overview.kpis.estimatedCostInr / totalReq;
  const costPer1kTokUsd = (overview.kpis.estimatedCostUsd / totalTok) * 1000;
  const costPer1kTokInr = (overview.kpis.estimatedCostInr / totalTok) * 1000;

  const trendData = overview.timeSeries.map((pt) => ({
    label: pt.label,
    OpenAI:
      settings.currency === 'INR'
        ? Math.round(pt.openaiCostUsd * usdRate * 100) / 100
        : pt.openaiCostUsd,
    Anthropic:
      settings.currency === 'INR'
        ? Math.round(pt.anthropicCostUsd * usdRate * 100) / 100
        : pt.anthropicCostUsd,
    Total:
      settings.currency === 'INR'
        ? Math.round(pt.totalCostUsd * usdRate * 100) / 100
        : pt.totalCostUsd,
  }));

  const modelCostData = overview.modelComparison.map((m) => ({
    model: m.model,
    cost: settings.currency === 'INR' ? m.estimatedCostInr : m.estimatedCostUsd,
    requests: m.totalRequests,
  }));

  const handleSavePrice = async (modelId: string, fallbackIn: number, fallbackOut: number) => {
    const d = drafts[modelId];
    const inVal = d ? Number(d.input) : fallbackIn;
    const outVal = d ? Number(d.output) : fallbackOut;
    await updatePricing({
      modelId,
      inputPer1MUsd: Number.isFinite(inVal) ? inVal : fallbackIn,
      outputPer1MUsd: Number.isFinite(outVal) ? outVal : fallbackOut,
      verified: true,
      notes: 'User-updated rate',
    });
  };

  const handleExportCostCsv = () => {
    downloadCsv(
      `llmscope-cost-analytics-${settings.currency.toLowerCase()}.csv`,
      ['Provider', 'Model', 'Requests', 'Total Tokens', 'Estimated Cost (USD)', 'Estimated Cost (INR)'],
      overview.modelComparison.map((m) => [
        m.provider,
        m.model,
        m.totalRequests,
        m.totalTokens,
        m.estimatedCostUsd,
        m.estimatedCostInr,
      ])
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Cost Analytics & Token Economics</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Track estimated spend by provider, model, and request using configurable token pricing
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <div className="flex items-center p-0.5 bg-[#151C2C] border border-[#263247] rounded-md">
            <button
              onClick={() => setCurrency('INR')}
              className={`px-3 py-1 text-xs font-mono rounded ${
                settings.currency === 'INR'
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              INR ₹
            </button>
            <button
              onClick={() => setCurrency('USD')}
              className={`px-3 py-1 text-xs font-mono rounded ${
                settings.currency === 'USD'
                  ? 'bg-[#1B2435] text-white font-medium'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              USD $
            </button>
          </div>
          <button
            onClick={handleExportCostCsv}
            className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md"
          >
            <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
            Export CSV
          </button>
        </div>
      </div>

      {/* Illustrative Pricing Disclosure */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg px-4 py-3 flex items-start gap-2.5 text-xs text-slate-300">
        <Info className="w-4 h-4 text-[#FACC15] shrink-0 mt-0.5" />
        <p>
          <span className="font-semibold text-white">Illustrative Cost Estimates:</span> Default
          per-1M token rates are illustrative estimates (1 USD = ₹{usdRate}). Edit any model rate
          below to match your live vendor contract and recalculate all figures instantly.
        </p>
      </div>

      {/* 4 Cost Summary Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-400">Total Estimated Cost</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#FACC15]">
            {formatCurrency(
              overview.kpis.estimatedCostUsd,
              overview.kpis.estimatedCostInr,
              settings.currency
            )}
          </div>
          <div className="text-[11px] text-slate-500">Illustrative window estimate</div>
        </div>
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-400">Avg Cost per Request</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-white">
            {formatCurrency(costPerRequestUsd, costPerRequestInr, settings.currency)}
          </div>
          <div className="text-[11px] text-slate-500">
            Across {formatNumber(overview.kpis.totalRequests)} requests
          </div>
        </div>
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-400">Cost per 1,000 Tokens</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#38BDF8]">
            {formatCurrency(costPer1kTokUsd, costPer1kTokInr, settings.currency)}
          </div>
          <div className="text-[11px] text-slate-500">Blended input + output rate</div>
        </div>
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-4 space-y-1">
          <div className="text-xs text-slate-400">Local Ollama Savings</div>
          <div className="text-2xl font-bold font-mono tabular-nums text-[#22C55E]">
            {formatCurrency(0, 0, settings.currency)}
          </div>
          <div className="text-[11px] text-slate-500">Self-hosted API fee = 0</div>
        </div>
      </section>

      {/* Cost Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Cost Trend Over Time ({settings.currency})
            </h3>
            <p className="text-xs text-slate-400">Provider-stacked spend trajectory</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                <XAxis dataKey="label" stroke="#64748B" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Area
                  type="monotone"
                  dataKey="OpenAI"
                  stackId="1"
                  stroke="#8B5CF6"
                  fill="#8B5CF6"
                  fillOpacity={0.28}
                />
                <Area
                  type="monotone"
                  dataKey="Anthropic"
                  stackId="1"
                  stroke="#F97316"
                  fill="#F97316"
                  fillOpacity={0.28}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-3">
          <div>
            <h3 className="text-sm font-semibold text-white">
              Estimated Cost by Model ({settings.currency})
            </h3>
            <p className="text-xs text-slate-400">Comparison across active models</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelCostData} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#263247" vertical={false} />
                <XAxis dataKey="model" stroke="#64748B" fontSize={11} tickLine={false} />
                <YAxis stroke="#64748B" fontSize={11} tickLine={false} />
                <Tooltip contentStyle={TOOLTIP_STYLE} />
                <Bar
                  dataKey="cost"
                  name={`Est. Cost (${settings.currency})`}
                  fill="#FACC15"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Editable Configurable Pricing Registry */}
      <section className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#111827] border-b border-[#263247] flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-white">Configurable Model Pricing Registry</h3>
            <p className="text-xs text-slate-400">
              Rates are stored in USD per 1M tokens and converted to INR at ₹{usdRate}/USD
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#111827]/60 text-slate-400 border-b border-[#263247]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Provider</th>
                <th className="px-4 py-2.5 font-medium">Input ($ / 1M tok)</th>
                <th className="px-4 py-2.5 font-medium">Output ($ / 1M tok)</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#263247]">
              {pricing.map((p) => {
                const draft = drafts[p.modelId];
                const inVal = draft ? draft.input : String(p.inputPer1MUsd);
                const outVal = draft ? draft.output : String(p.outputPer1MUsd);
                return (
                  <tr key={p.modelId} className="hover:bg-[#1B2435]/40">
                    <td className="px-4 py-2.5 font-mono text-white">{p.displayName}</td>
                    <td className="px-4 py-2.5 text-slate-300">
                      {providerDisplayName(p.provider)}
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={inVal}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [p.modelId]: { input: e.target.value, output: outVal },
                          }))
                        }
                        className="w-24 h-7 px-2 bg-[#0B0F19] border border-[#263247] rounded font-mono text-slate-100"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={outVal}
                        onChange={(e) =>
                          setDrafts((prev) => ({
                            ...prev,
                            [p.modelId]: { input: inVal, output: e.target.value },
                          }))
                        }
                        className="w-24 h-7 px-2 bg-[#0B0F19] border border-[#263247] rounded font-mono text-slate-100"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-slate-400">
                      <span className={p.verified ? 'text-[#22C55E]' : 'text-[#FACC15]'}>
                        {p.verified ? 'User Verified' : 'Illustrative Default'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <button
                        onClick={() => handleSavePrice(p.modelId, p.inputPer1MUsd, p.outputPer1MUsd)}
                        className="h-7 px-2.5 inline-flex items-center gap-1 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded"
                      >
                        <Save className="w-3 h-3" />
                        Update
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
