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
    setDocsOpen,
  } = useTelemetry();

  const [tab, setTab] = useState<SettingsTab>('general');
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

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'general', label: 'General', icon: Sliders },
    { id: 'providers', label: 'Providers', icon: Server },
    { id: 'monitoring', label: 'Monitoring & Stack', icon: Terminal },
    { id: 'pricing', label: 'Pricing Registry', icon: Coins },
    { id: 'security', label: 'Security & Privacy', icon: ShieldCheck },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold text-white">Workspace & Observability Settings</h2>
        <p className="text-xs text-slate-400 mt-0.5">
          Configure workspace defaults, telemetry pipelines, pricing registry, and log redaction policies
        </p>
      </div>

      {/* Horizontal Tab Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#151C2C] border border-[#263247] rounded-lg w-fit">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#1B2435] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
            </button>
          );
        })}
      </div>

      {/* GENERAL */}
      {tab === 'general' && (
        <form
          onSubmit={saveGeneral}
          className="bg-[#151C2C] border border-[#263247] rounded-lg p-6 max-w-2xl space-y-4 text-xs"
        >
          <h3 className="text-sm font-semibold text-white">General Workspace Preferences</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-slate-400 mb-1">Workspace Name</label>
              <input
                value={workspaceName}
                onChange={(e) => setWorkspaceName(e.target.value)}
                className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Default Environment</label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as Environment)}
                className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
              >
                <option value="development">Development</option>
                <option value="staging">Staging</option>
                <option value="production">Production</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Default Display Currency</label>
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as Currency)}
                className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
              >
                <option value="INR">INR (₹)</option>
                <option value="USD">USD ($)</option>
              </select>
            </div>
            <div>
              <label className="block text-slate-400 mb-1">USD → INR Conversion Rate</label>
              <input
                type="number"
                step="0.1"
                value={usdToInrRate}
                onChange={(e) => setUsdToInrRate(e.target.value)}
                className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">Timezone</label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
              >
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="UTC">UTC</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                <option value="Europe/London">Europe/London (GMT)</option>
              </select>
            </div>
            <div className="flex items-end">
              <label className="flex items-center gap-2.5 cursor-pointer h-9">
                <input
                  type="checkbox"
                  checked={demoMode}
                  onChange={(e) => setDemoMode(e.target.checked)}
                  className="accent-[#8B5CF6]"
                />
                <span className="text-slate-200 font-medium">Enable DEMO MODE simulation</span>
              </label>
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
            >
              <Save className="w-3.5 h-3.5" />
              Save General Settings
            </button>
          </div>
        </form>
      )}

      {/* PROVIDERS */}
      {tab === 'providers' && (
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg divide-y divide-[#263247] max-w-3xl text-xs">
          {providers.map((p) => (
            <div key={p.id} className="p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1">
                <div className="text-sm font-semibold text-white">{p.name}</div>
                <div className="font-mono text-slate-400">{p.endpointSummary}</div>
                <div className="text-slate-400">
                  Server env <code className="font-mono text-[#38BDF8]">{p.envVarName}</code>:{' '}
                  <span className={p.credentialsConfigured ? 'text-[#22C55E]' : 'text-[#FACC15]'}>
                    {p.credentialsConfigured ? 'Configured on server' : 'Not set (DEMO fallback)'}
                  </span>
                </div>
              </div>
              <div className="text-right font-mono text-slate-300">
                <div>{p.models.length} models</div>
                <div className="text-slate-500">{p.connectionStatus}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* MONITORING & STACK */}
      {tab === 'monitoring' && (
        <div className="space-y-4 max-w-3xl">
          <div className="bg-[#151C2C] border border-[#263247] rounded-lg p-5 space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-white">
                  Live Observability Stack Status (Honest Connectivity)
                </h3>
                <p className="text-slate-400 mt-0.5">
                  Unavailable external Docker services are reported accurately without faking connections
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => setMetricsModalOpen(true)}
                  className="h-8 px-3 inline-flex items-center gap-1.5 bg-[#0B0F19] hover:bg-[#1B2435] border border-[#263247] text-slate-200 rounded-md"
                >
                  Inspect /metrics
                  <ExternalLink className="w-3 h-3" />
                </button>
                <button
                  onClick={() => setDocsOpen(true)}
                  className="h-8 px-3 bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
                >
                  Docker Compose Guide
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 bg-[#0B0F19] border border-[#263247] rounded-md space-y-1">
                <div className="text-slate-400">Prometheus Endpoint</div>
                <div className="font-mono text-[#22C55E] font-medium">
                  Active · GET /metrics
                </div>
              </div>
              <div className="p-3 bg-[#0B0F19] border border-[#263247] rounded-md space-y-1">
                <div className="text-slate-400">OpenTelemetry SDK Tracer</div>
                <div className="font-mono text-[#38BDF8] font-medium">
                  {health?.services.opentelemetrySdk.otlpEndpointConfigured
                    ? `Exporting OTLP → ${health.services.opentelemetrySdk.otlpEndpoint}`
                    : 'Active In-Memory (Set OTEL_EXPORTER_OTLP_ENDPOINT for Tempo)'}
                </div>
              </div>
              <div className="p-3 bg-[#0B0F19] border border-[#263247] rounded-md space-y-1">
                <div className="text-slate-400">Grafana Loki Log Push</div>
                <div
                  className={`font-mono font-medium ${
                    health?.services.lokiExporter.configured ? 'text-[#22C55E]' : 'text-[#FACC15]'
                  }`}
                >
                  {health?.services.lokiExporter.configured
                    ? 'Configured via LOKI_URL'
                    : 'Not Configured (Local Docker Compose optional)'}
                </div>
              </div>
              <div className="p-3 bg-[#0B0F19] border border-[#263247] rounded-md space-y-1">
                <div className="text-slate-400">Grafana Dashboard JSON</div>
                <div className="font-mono text-[#22C55E] font-medium">
                  Included · observability/grafana/dashboards/llmscope-overview.json
                </div>
              </div>
            </div>
          </div>

          <form
            onSubmit={saveMonitoring}
            className="bg-[#151C2C] border border-[#263247] rounded-lg p-6 space-y-4 text-xs"
          >
            <h3 className="text-sm font-semibold text-white">Collection & Sampling Parameters</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-slate-400 mb-1">Metrics Scrape Interval (s)</label>
                <input
                  type="number"
                  min="5"
                  value={metricsIntervalSec}
                  onChange={(e) => setMetricsIntervalSec(e.target.value)}
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Trace Sampling Rate (0.05–1.0)</label>
                <input
                  type="number"
                  step="0.05"
                  min="0.05"
                  max="1"
                  value={traceSamplingRate}
                  onChange={(e) => setTraceSamplingRate(e.target.value)}
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Log Retention (days)</label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={logRetentionDays}
                  onChange={(e) => setLogRetentionDays(e.target.value)}
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                />
              </div>
            </div>
            <button
              type="submit"
              className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
            >
              <Save className="w-3.5 h-3.5" />
              Save Monitoring Settings
            </button>
          </form>
        </div>
      )}

      {/* PRICING */}
      {tab === 'pricing' && (
        <div className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden max-w-4xl">
          <div className="px-5 py-3.5 bg-[#111827] border-b border-[#263247]">
            <h3 className="text-sm font-semibold text-white">Model Pricing Registry (USD / 1M Tokens)</h3>
            <p className="text-xs text-slate-400">
              Unverified defaults are illustrative estimates. Update to reflect your actual provider billing.
            </p>
          </div>
          <div className="divide-y divide-[#263247]">
            {pricing.map((p) => {
              const d = priceDrafts[p.modelId];
              const inP = d ? d.inP : String(p.inputPer1MUsd);
              const outP = d ? d.outP : String(p.outputPer1MUsd);
              return (
                <div
                  key={p.modelId}
                  className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div>
                    <div className="font-mono font-semibold text-white">{p.displayName}</div>
                    <div className="text-slate-500">{p.notes}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <label className="flex items-center gap-1.5 text-slate-400">
                      In $
                      <input
                        type="number"
                        step="0.01"
                        value={inP}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({
                            ...prev,
                            [p.modelId]: { inP: e.target.value, outP },
                          }))
                        }
                        className="w-20 h-8 px-2 bg-[#0B0F19] border border-[#263247] rounded font-mono text-slate-100"
                      />
                    </label>
                    <label className="flex items-center gap-1.5 text-slate-400">
                      Out $
                      <input
                        type="number"
                        step="0.01"
                        value={outP}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({
                            ...prev,
                            [p.modelId]: { inP, outP: e.target.value },
                          }))
                        }
                        className="w-20 h-8 px-2 bg-[#0B0F19] border border-[#263247] rounded font-mono text-slate-100"
                      />
                    </label>
                    <button
                      onClick={() =>
                        updatePricing({
                          modelId: p.modelId,
                          inputPer1MUsd: Number(inP) || 0,
                          outputPer1MUsd: Number(outP) || 0,
                          verified: true,
                        })
                      }
                      className="h-8 px-3 bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md font-medium"
                    >
                      Save
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* SECURITY */}
      {tab === 'security' && (
        <form
          onSubmit={saveSecurity}
          className="bg-[#151C2C] border border-[#263247] rounded-lg p-6 max-w-2xl space-y-5 text-xs"
        >
          <h3 className="text-sm font-semibold text-white">Security & Data Privacy Controls</h3>

          <div className="space-y-3">
            <label className="flex items-start gap-3 cursor-pointer p-3 bg-[#0B0F19] border border-[#263247] rounded-md">
              <input
                type="checkbox"
                checked={redactSensitiveLogs}
                onChange={(e) => setRedactSensitiveLogs(e.target.checked)}
                className="mt-0.5 accent-[#8B5CF6]"
              />
              <div>
                <div className="text-slate-100 font-medium">Automatic Log & Header Redaction</div>
                <div className="text-slate-400 mt-0.5">
                  Scrubs OpenAI/Anthropic API keys, Bearer tokens, Authorization headers, and
                  passwords before storing or exporting structured logs.
                </div>
              </div>
            </label>

            <label className="flex items-start gap-3 cursor-pointer p-3 bg-[#0B0F19] border border-[#263247] rounded-md">
              <input
                type="checkbox"
                checked={logPromptsEnabled}
                onChange={(e) => setLogPromptsEnabled(e.target.checked)}
                className="mt-0.5 accent-[#8B5CF6]"
              />
              <div>
                <div className="text-slate-100 font-medium">Store Truncated Prompt Previews</div>
                <div className="text-slate-400 mt-0.5">
                  Disabled by default for privacy. When off, only prompt character counts are
                  recorded in request metadata.
                </div>
              </div>
            </label>
          </div>

          <div className="p-4 bg-[#0B0F19] border border-[#263247] rounded-md space-y-1.5 text-slate-400">
            <div className="font-semibold text-slate-200">Secret Handling Architecture</div>
            <p>• Provider secrets live strictly in server environment variables (.env / deployment Secrets).</p>
            <p>• Frontend bundles never receive or store API keys in localStorage.</p>
            <p>• Outbound provider calls enforce timeouts, response validation, and safe error messages.</p>
          </div>

          <button
            type="submit"
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
          >
            <Save className="w-3.5 h-3.5" />
            Save Security Settings
          </button>
        </form>
      )}
    </div>
  );
}
