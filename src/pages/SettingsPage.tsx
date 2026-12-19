import React, { useState } from 'react';
import {
  Save,
  ShieldCheck,
  Terminal,
  Server,
  Coins,
  Sliders,
  ExternalLink,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  Input,
  PageHeader,
  Panel,
  PanelHeader,
  Select,
  TabBar,
  TabPanelTransition,
} from '../components/ui';
import type { Currency, Environment } from '../types/telemetry';

type SettingsTab = 'general' | 'providers' | 'monitoring' | 'pricing' | 'security';

export function SettingsPage() {
  const {
    settings,
    providers,
    pricing,
    health,
    updateSettings,
    updatePricing,
    setMetricsModalOpen,
    setDocsModalOpen,
  } = useTelemetry();

  const [tab, setTab] = useState<SettingsTab>('general');
  const [tabDirection, setTabDirection] = useState<1 | -1>(1);
  const tabOrder: SettingsTab[] = ['general', 'providers', 'monitoring', 'pricing', 'security'];
  const handleTabChange = (next: SettingsTab) => {
    setTabDirection(tabOrder.indexOf(next) >= tabOrder.indexOf(tab) ? 1 : -1);
    setTab(next);
  };
  const [workspaceName, setWorkspaceName] = useState(settings.workspaceName);
  const [environment, setEnvironment] = useState<Environment>(settings.environment);
  const [currency, setCurrency] = useState<Currency>(settings.currency);
  const [usdToInrRate, setUsdToInrRate] = useState(String(settings.usdToInrRate));
  const [timezone, setTimezone] = useState(settings.timezone);
  const [demoMode, setDemoMode] = useState(settings.demoMode);

  const [metricsIntervalSec, setMetricsIntervalSec] = useState(String(settings.metricsIntervalSec));
  const [traceSamplingRate, setTraceSamplingRate] = useState(String(settings.traceSamplingRate));
  const [logRetentionDays, setLogRetentionDays] = useState(String(settings.logRetentionDays));

  const [redactSensitiveLogs, setRedactSensitiveLogs] = useState(settings.redactSensitiveLogs);
  const [logPromptsEnabled, setLogPromptsEnabled] = useState(settings.logPromptsEnabled);

  const [priceDrafts, setPriceDrafts] = useState<Record<string, { inP: string; outP: string }>>({});

  const saveGeneral = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      workspaceName,
      environment,
      currency,
      usdToInrRate: Number(usdToInrRate) || 84,
      timezone,
      demoMode,
    });
  };

  const saveMonitoring = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      metricsIntervalSec: Number(metricsIntervalSec) || 15,
      traceSamplingRate: Number(traceSamplingRate) || 1,
      logRetentionDays: Number(logRetentionDays) || 14,
    });
  };

  const saveSecurity = async (e: React.FormEvent) => {
    e.preventDefault();
    await updateSettings({
      redactSensitiveLogs,
      logPromptsEnabled,
    });
  };

  const otlpDelivery = health?.services.opentelemetrySdk.delivery;
  const lokiDelivery = health?.services.lokiExporter.delivery;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Workspace & Observability Settings"
        description="Configure LIVE vs DEMO data mode, OTLP/Loki export health, model pricing registry, and secret redaction."
      />

      <TabBar<SettingsTab>
        layoutId="settings-tabs"
        value={tab}
        onChange={handleTabChange}
        tabs={[
          { id: 'general', label: 'General', icon: Sliders },
          { id: 'providers', label: 'Providers', icon: Server },
          { id: 'monitoring', label: 'Monitoring & Export Health', icon: Terminal },
          { id: 'pricing', label: 'Pricing Registry', icon: Coins },
          { id: 'security', label: 'Security & Privacy', icon: ShieldCheck },
        ]}
      />

      <TabPanelTransition tabKey={tab} direction={tabDirection}>
      {tab === 'general' && (
        <Panel className="max-w-2xl">
          <PanelHeader title="General Workspace Preferences" />
          <form onSubmit={saveGeneral} className="p-6 space-y-5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">Workspace Name</label>
                <Input
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="w-full"
                />
              </div>
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">Default Environment</label>
                <Select
                  value={environment}
                  onChange={(e) => setEnvironment(e.target.value as Environment)}
                  className="w-full h-9"
                >
                  <option value="development">Development</option>
                  <option value="staging">Staging</option>
                  <option value="production">Production</option>
                </Select>
              </div>
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">Default Display Currency</label>
                <Select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as Currency)}
                  className="w-full h-9"
                >
                  <option value="INR">INR (₹)</option>
                  <option value="USD">USD ($)</option>
                </Select>
              </div>
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">USD → INR Conversion Rate</label>
                <Input
                  type="number"
                  step="0.1"
                  value={usdToInrRate}
                  onChange={(e) => setUsdToInrRate(e.target.value)}
                  className="w-full font-mono tabular-nums"
                />
              </div>
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">Timezone</label>
                <Select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  className="w-full h-9"
                >
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                  <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                  <option value="Europe/London">Europe/London (GMT)</option>
                </Select>
              </div>
              <div className="flex items-end">
                <label className="flex items-center gap-2.5 cursor-pointer h-9">
                  <input
                    type="checkbox"
                    checked={demoMode}
                    onChange={(e) => setDemoMode(e.target.checked)}
                    className="accent-[#7C6FF7]"
                  />
                  <span className="text-[#E2E6F0] font-medium">
                    Enable DEMO MODE (turn off for strict LIVE)
                  </span>
                </label>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.075]">
              <Button type="submit" variant="primary" size="md">
                <Save className="w-3.5 h-3.5" />
                Save General Settings
              </Button>
            </div>
          </form>
        </Panel>
      )}

      {tab === 'providers' && (
        <Panel className="max-w-3xl">
          <PanelHeader
            title="Configured Provider Adapters"
            description="Server-side environment variables detected at startup"
          />
          <div className="divide-y divide-white/[0.06] text-xs">
            {providers.map((p) => (
              <div key={p.id} className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-[13px] font-semibold text-[#F3F4F8]">{p.name}</div>
                  <div className="font-mono text-[#9BA3B5]">{p.endpointSummary}</div>
                  <div className="text-[#9BA3B5]">
                    Server env <code className="font-mono text-[#38BDF8]">{p.envVarName}</code>:{' '}
                    <span className={p.credentialsConfigured ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                      {p.credentialsConfigured
                        ? 'Configured on server'
                        : settings.demoMode
                          ? 'Not set (Demo Mode)'
                          : 'Unconfigured'}
                    </span>
                  </div>
                </div>
                <div className="text-right font-mono text-[#C8CFDE]">
                  <div>{p.models.length} models</div>
                  <div className="text-[#687185] mt-0.5">{p.connectionStatus}</div>
                </div>
              </div>
            ))}
          </div>
        </Panel>
      )}

      {tab === 'monitoring' && (
        <div className="space-y-5 max-w-3xl">
          <Panel>
            <PanelHeader
              title="Observability Pipeline & Export Health"
              description="OTLP and Loki export errors are tracked transparently rather than swallowed"
              right={
                <div className="flex gap-2">
                  <Button
                    variant="secondary"
                    size="xs"
                    onClick={() => setMetricsModalOpen(true)}
                  >
                    Inspect /metrics
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                  <Button variant="primary" size="xs" onClick={() => setDocsModalOpen(true)}>
                    Docker Compose Guide
                  </Button>
                </div>
              }
            />

            <div className="bg-white/[0.06] grid grid-cols-1 sm:grid-cols-2 gap-px text-xs">
              <div className="bg-[#11131B] p-4 space-y-1">
                <div className="text-[#9BA3B5]">Prometheus Metrics Endpoint</div>
                <div className="font-mono text-[#22C55E] font-medium">Active · GET /metrics</div>
                <div className="text-[11px] text-[#687185]">Low-cardinality labels enforced</div>
              </div>

              <div className="bg-[#11131B] p-4 space-y-1">
                <div className="text-[#9BA3B5]">OpenTelemetry OTLP Exporter</div>
                <div
                  className={`font-mono font-medium ${
                    health?.services.opentelemetrySdk.status === 'export_degraded'
                      ? 'text-[#EF4444]'
                      : 'text-[#38BDF8]'
                  }`}
                >
                  {health?.services.opentelemetrySdk.otlpEndpointConfigured
                    ? `${health.services.opentelemetrySdk.status} → ${health.services.opentelemetrySdk.otlpEndpoint}`
                    : 'Active In-Memory (OTEL_EXPORTER_OTLP_ENDPOINT unset)'}
                </div>
                {otlpDelivery && health?.services.opentelemetrySdk.otlpEndpointConfigured && (
                  <div className="font-mono tabular-nums text-[11px] text-[#9BA3B5]">
                    exported: {otlpDelivery.exportedCount} · failed: {otlpDelivery.failedCount}
                    {otlpDelivery.lastError ? ` · err: ${otlpDelivery.lastError}` : ''}
                  </div>
                )}
              </div>

              <div className="bg-[#11131B] p-4 space-y-1">
                <div className="text-[#9BA3B5]">Grafana Loki Log Push</div>
                <div
                  className={`font-mono font-medium ${
                    health?.services.lokiExporter.status === 'export_degraded'
                      ? 'text-[#EF4444]'
                      : health?.services.lokiExporter.configured
                        ? 'text-[#22C55E]'
                        : 'text-[#F59E0B]'
                  }`}
                >
                  {health?.services.lokiExporter.configured
                    ? `Configured (${health.services.lokiExporter.status})`
                    : 'Not Configured (LOKI_URL unset)'}
                </div>
                {lokiDelivery && health?.services.lokiExporter.configured && (
                  <div className="font-mono tabular-nums text-[11px] text-[#9BA3B5]">
                    pushed: {lokiDelivery.exportedCount} · failed: {lokiDelivery.failedCount}
                    {lokiDelivery.lastError ? ` · err: ${lokiDelivery.lastError}` : ''}
                  </div>
                )}
              </div>

              <div className="bg-[#11131B] p-4 space-y-1">
                <div className="text-[#9BA3B5]">Grafana Provisioning</div>
                <div className="font-mono text-[#22C55E] font-medium break-all">
                  observability/grafana/dashboards/llmscope-overview.json
                </div>
              </div>
            </div>
          </Panel>

          <Panel>
            <PanelHeader title="Collection & Sampling Parameters" />
            <form onSubmit={saveMonitoring} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-[#9BA3B5] mb-1.5">Metrics Scrape Interval (s)</label>
                  <Input
                    type="number"
                    min="5"
                    value={metricsIntervalSec}
                    onChange={(e) => setMetricsIntervalSec(e.target.value)}
                    className="w-full font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[#9BA3B5] mb-1.5">
                    Trace Sampling Rate (0.05–1.0)
                  </label>
                  <Input
                    type="number"
                    step="0.05"
                    min="0.05"
                    max="1"
                    value={traceSamplingRate}
                    onChange={(e) => setTraceSamplingRate(e.target.value)}
                    className="w-full font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[#9BA3B5] mb-1.5">Log Retention (days)</label>
                  <Input
                    type="number"
                    min="1"
                    max="365"
                    value={logRetentionDays}
                    onChange={(e) => setLogRetentionDays(e.target.value)}
                    className="w-full font-mono tabular-nums"
                  />
                </div>
              </div>
              <div className="pt-2 border-t border-white/[0.075]">
                <Button type="submit" variant="primary" size="md">
                  <Save className="w-3.5 h-3.5" />
                  Save Monitoring Settings
                </Button>
              </div>
            </form>
          </Panel>
        </div>
      )}

      {tab === 'pricing' && (
        <Panel className="max-w-4xl">
          <PanelHeader
            title="Model Pricing Registry (USD / 1M Tokens)"
            description="Pricing source and last-updated dates are tracked explicitly. Edit any model rate to match your actual provider billing."
          />
          <div className="divide-y divide-white/[0.06]">
            {pricing.map((p) => {
              const d = priceDrafts[p.modelId];
              const inP = d ? d.inP : String(p.inputPer1MUsd);
              const outP = d ? d.outP : String(p.outputPer1MUsd);
              return (
                <div
                  key={p.modelId}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs hover:bg-white/[0.02] transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="font-mono font-semibold text-[#F3F4F8]">{p.displayName}</div>
                    <div className="text-[#9BA3B5]">
                      {p.pricingSource} · Updated{' '}
                      <span className="font-mono">{p.lastUpdated}</span>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5 text-[#9BA3B5]">
                      In $
                      <Input
                        type="number"
                        step="0.01"
                        value={inP}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({
                            ...prev,
                            [p.modelId]: { inP: e.target.value, outP },
                          }))
                        }
                        className="w-20 h-8 px-2 font-mono tabular-nums"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-[#9BA3B5]">
                      Out $
                      <Input
                        type="number"
                        step="0.01"
                        value={outP}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({
                            ...prev,
                            [p.modelId]: { inP, outP: e.target.value },
                          }))
                        }
                        className="w-20 h-8 px-2 font-mono tabular-nums"
                      />
                    </label>
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() =>
                        updatePricing({
                          modelId: p.modelId,
                          inputPer1MUsd: Number(inP) || 0,
                          outputPer1MUsd: Number(outP) || 0,
                          verified: true,
                        })
                      }
                    >
                      Save
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Panel>
      )}

      {tab === 'security' && (
        <Panel className="max-w-2xl">
          <PanelHeader title="Security & Data Privacy Controls" />
          <form onSubmit={saveSecurity} className="p-6 space-y-5 text-xs">
            <div className="space-y-3">
              <label className="flex items-start gap-3 cursor-pointer p-3.5 bg-[#090A0F] border border-white/[0.08] rounded-[8px] hover:border-white/[0.14] transition-colors">
                <input
                  type="checkbox"
                  checked={redactSensitiveLogs}
                  onChange={(e) => setRedactSensitiveLogs(e.target.checked)}
                  className="mt-0.5 accent-[#7C6FF7]"
                />
                <div>
                  <div className="text-[#F3F4F8] font-medium">
                    Automatic Log &amp; Secret Redaction
                  </div>
                  <div className="text-[#9BA3B5] mt-0.5 leading-relaxed">
                    Scrubs OpenAI, Groq, and OpenRouter API keys, Bearer tokens, JWTs, Authorization
                    headers, and email addresses before storing or exporting structured logs.
                  </div>
                </div>
              </label>

              <label className="flex items-start gap-3 cursor-pointer p-3.5 bg-[#090A0F] border border-white/[0.08] rounded-[8px] hover:border-white/[0.14] transition-colors">
                <input
                  type="checkbox"
                  checked={logPromptsEnabled}
                  onChange={(e) => setLogPromptsEnabled(e.target.checked)}
                  className="mt-0.5 accent-[#7C6FF7]"
                />
                <div>
                  <div className="text-[#F3F4F8] font-medium">
                    Store Truncated Prompt Previews
                  </div>
                  <div className="text-[#9BA3B5] mt-0.5 leading-relaxed">
                    Disabled by default. When off, only prompt character counts are recorded in
                    request metadata.
                  </div>
                </div>
              </label>
            </div>

            <div className="p-4 bg-[#090A0F] border border-white/[0.08] rounded-[8px] space-y-1.5 text-[#9BA3B5] leading-relaxed">
              <div className="font-semibold text-[#F3F4F8]">Security Controls Summary</div>
              <p>
                • Provider secrets live strictly in server environment variables (.env / deployment
                Secrets).
              </p>
              <p>• Frontend bundles never receive or store API keys in localStorage.</p>
              <p>
                • Inference, probe, compare, and investigation routes enforce sliding-window rate
                limits and body-size caps.
              </p>
              <p>
                • External endpoint URLs (Ollama, OTLP, Loki) validate scheme and block cloud
                metadata targets.
              </p>
            </div>

            <div className="pt-2 border-t border-white/[0.075]">
              <Button type="submit" variant="primary" size="md">
                <Save className="w-3.5 h-3.5" />
                Save Security Settings
              </Button>
            </div>
          </form>
        </Panel>
      )}
      </TabPanelTransition>
    </div>
  );
}
