import { useState } from 'react';
import { Download, Save } from 'lucide-react';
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
  Button,
  Input,
  NoticeBanner,
  PageHeader,
  Panel,
  PanelHeader,
  SegmentedControl,
  Skeleton,
  CHART_TOOLTIP_STYLE,
  CHART_GRID_STROKE,
  CHART_AXIS_STROKE,
} from '../components/ui';
import {
  downloadCsv,
  formatCurrency,
  formatNumber,
  providerDisplayName,
} from '../utils/format';

export function AnalyticsPage() {
  const { overview, pricing, settings, setCurrency, updatePricing } = useTelemetry();

  const [drafts, setDrafts] = useState<Record<string, { input: string; output: string }>>({});

  if (!overview) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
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
    Groq:
      settings.currency === 'INR'
        ? Math.round(pt.groqCostUsd * usdRate * 100) / 100
        : pt.groqCostUsd,
    OpenRouter:
      settings.currency === 'INR'
        ? Math.round(pt.openrouterCostUsd * usdRate * 100) / 100
        : pt.openrouterCostUsd,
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
      [
        'Provider',
        'Model',
        'Requests',
        'Total Tokens',
        'Estimated Cost (USD)',
        'Estimated Cost (INR)',
      ],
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
    <div className="space-y-5">
      <PageHeader
        title="Cost Analytics & Token Economics"
        description="Track estimated spend by provider, model, and request using configurable per-1M token pricing."
        actions={
          <>
            <SegmentedControl
              layoutId="analytics-currency"
              size="xs"
              value={settings.currency}
              onChange={setCurrency}
              options={[
                { value: 'INR', label: <span className="font-mono">INR ₹</span> },
                { value: 'USD', label: <span className="font-mono">USD $</span> },
              ]}
            />
            <Button variant="secondary" size="sm" onClick={handleExportCostCsv}>
              <Download className="w-3.5 h-3.5 text-[#38BDF8]" />
              Export CSV
            </Button>
          </>
        }
      />

      {/* Illustrative Pricing Disclosure */}
      <NoticeBanner tone="warning" title="Illustrative Cost Estimates">
        Default per-1M token rates are illustrative estimates (1 USD = ₹{usdRate}). Edit any model
        rate below to match your live vendor contract and recalculate all figures instantly.
      </NoticeBanner>

      {/* Unified 4-Cell Hairline Cost Summary Strip */}
      <section className="border border-white/[0.08] rounded-[10px] overflow-hidden bg-white/[0.06] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px">
        <div className="bg-[#11131B] px-5 py-4 space-y-1">
          <div className="text-xs text-[#9BA3B5]">Total Estimated Cost</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#EAB308]">
            {formatCurrency(
              overview.kpis.estimatedCostUsd,
              overview.kpis.estimatedCostInr,
              settings.currency
            )}
          </div>
          <div className="text-[11px] text-[#687185]">Illustrative window estimate</div>
        </div>
        <div className="bg-[#11131B] px-5 py-4 space-y-1">
          <div className="text-xs text-[#9BA3B5]">Avg Cost per Request</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#F3F4F8]">
            {formatCurrency(costPerRequestUsd, costPerRequestInr, settings.currency)}
          </div>
          <div className="text-[11px] text-[#687185] font-mono tabular-nums">
            Across {formatNumber(overview.kpis.totalRequests)} requests
          </div>
        </div>
        <div className="bg-[#11131B] px-5 py-4 space-y-1">
          <div className="text-xs text-[#9BA3B5]">Cost per 1,000 Tokens</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#38BDF8]">
            {formatCurrency(costPer1kTokUsd, costPer1kTokInr, settings.currency)}
          </div>
          <div className="text-[11px] text-[#687185]">Blended input + output rate</div>
        </div>
        <div className="bg-[#11131B] px-5 py-4 space-y-1">
          <div className="text-xs text-[#9BA3B5]">Local Ollama API Cost</div>
          <div className="text-[22px] font-semibold font-mono tabular-nums text-[#22C55E]">
            {formatCurrency(0, 0, settings.currency)}
          </div>
          <div className="text-[11px] text-[#687185]">Self-hosted API fee = 0</div>
        </div>
      </section>

      {/* Cost Charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Panel>
          <PanelHeader
            title={`Cost Trend Over Time (${settings.currency})`}
            description="Provider-stacked spend trajectory"
          />
          <div className="p-4 sm:p-5 h-[272px]">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendData} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={CHART_GRID_STROKE}
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  stroke={CHART_AXIS_STROKE}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke={CHART_AXIS_STROKE}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Legend wrapperStyle={{ fontSize: '12px', color: '#9BA3B5' }} />
                <Area
                  type="monotone"
                  dataKey="OpenAI"
                  stackId="1"
                  stroke="#7C6FF7"
                  fill="#7C6FF7"
                  fillOpacity={0.22}
                />
                <Area
                  type="monotone"
                  dataKey="Groq"
                  stackId="1"
                  stroke="#F59E0B"
                  fill="#F59E0B"
                  fillOpacity={0.22}
                />
                <Area
                  type="monotone"
                  dataKey="OpenRouter"
                  stackId="1"
                  stroke="#38BDF8"
                  fill="#38BDF8"
                  fillOpacity={0.22}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>

        <Panel>
          <PanelHeader
            title={`Estimated Cost by Model (${settings.currency})`}
            description="Comparison across active models"
          />
          <div className="p-4 sm:p-5 h-[272px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={modelCostData} margin={{ top: 6, right: 10, left: -12, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke={CHART_GRID_STROKE}
                  vertical={false}
                />
                <XAxis
                  dataKey="model"
                  stroke={CHART_AXIS_STROKE}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis
                  stroke={CHART_AXIS_STROKE}
                  fontSize={11}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip contentStyle={CHART_TOOLTIP_STYLE} />
                <Bar
                  dataKey="cost"
                  name={`Est. Cost (${settings.currency})`}
                  fill="#EAB308"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
      </section>

      {/* Editable Configurable Pricing Registry */}
      <Panel>
        <PanelHeader
          title="Configurable Model Pricing Registry"
          description={`Rates are stored in USD per 1M tokens and converted to INR at ₹${usdRate}/USD`}
        />

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#0D0F16] text-[#9BA3B5] border-b border-white/[0.075]">
              <tr>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Provider</th>
                <th className="px-4 py-2.5 font-medium">Input ($ / 1M tok)</th>
                <th className="px-4 py-2.5 font-medium">Output ($ / 1M tok)</th>
                <th className="px-4 py-2.5 font-medium">Source &amp; Updated</th>
                <th className="px-4 py-2.5 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {pricing.map((p) => {
                const draft = drafts[p.modelId];
                const inVal = draft ? draft.input : String(p.inputPer1MUsd);
                const outVal = draft ? draft.output : String(p.outputPer1MUsd);
                return (
                  <tr key={p.modelId} className="hover:bg-white/[0.02] transition-colors">
                    <td className="px-4 py-2.5 font-mono text-[#F3F4F8] whitespace-nowrap">
                      {p.displayName}
                    </td>
                    <td className="px-4 py-2.5 text-[#C8CFDE] whitespace-nowrap">
                      {providerDisplayName(p.provider)}
                    </td>
                    <td className="px-4 py-2.5">
                      <Input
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
                        className="w-24 h-7 px-2 font-mono tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <Input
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
                        className="w-24 h-7 px-2 font-mono tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-2.5">
                      <div className={p.verified ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                        {p.verified ? 'User Verified' : 'Illustrative Default'}
                      </div>
                      <div className="text-[11px] text-[#687185]">
                        {p.pricingSource} · {p.lastUpdated}
                      </div>
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <Button
                        variant="primary"
                        size="xs"
                        onClick={() => handleSavePrice(p.modelId, p.inputPer1MUsd, p.outputPer1MUsd)}
                      >
                        <Save className="w-3 h-3" />
                        Update
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
