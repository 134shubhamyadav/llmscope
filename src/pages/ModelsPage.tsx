import { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Server,
  RefreshCw,
  Sliders,
  Star,
  Search,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  Modal,
  NoticeBanner,
  PageHeader,
  Panel,
} from '../components/ui';
import type { ProviderConfig, ProviderId } from '../types/telemetry';
import {
  formatCompactNumber,
  formatCurrency,
  formatLatencyMs,
  formatNumber,
} from '../utils/format';

function statusMeta(status: ProviderConfig['connectionStatus']) {
  switch (status) {
    case 'connected':
      return { label: 'Connected (Live)', color: 'text-[#22C55E]', Icon: CheckCircle2 };
    case 'demo_simulated':
      return { label: 'Demo Simulated', color: 'text-[#F59E0B]', Icon: Server };
    case 'degraded':
      return { label: 'Degraded / Rate-Limited', color: 'text-[#EAB308]', Icon: AlertCircle };
    case 'error':
      return { label: 'Auth / API Error', color: 'text-[#EF4444]', Icon: AlertCircle };
    case 'unreachable':
      return { label: 'Unreachable', color: 'text-[#EF4444]', Icon: AlertCircle };
    default:
      return { label: 'Unconfigured', color: 'text-[#F59E0B]', Icon: AlertCircle };
  }
}

export function ModelsPage() {
  const {
    providers,
    overview,
    settings,
    refreshAll,
    discoverProviderModels,
    pushToast,
    setActiveSection,
  } = useTelemetry();

  const [testingId, setTestingId] = useState<ProviderId | null>(null);
  const [discoveringId, setDiscoveringId] = useState<ProviderId | null>(null);
  const [configProvider, setConfigProvider] = useState<ProviderConfig | null>(null);

  const modelStats = overview?.modelComparison || [];

  const getStats = (providerId: ProviderId, modelId: string) =>
    modelStats.find((s) => s.provider === providerId && s.model === modelId) || {
      totalRequests: 0,
      avgLatencyMs: 0,
      inputTokens: 0,
      outputTokens: 0,
      estimatedCostUsd: 0,
      estimatedCostInr: 0,
      errorRatePct: 0,
    };

  const handleToggleProvider = async (prov: ProviderConfig) => {
    const res = await fetch(`/api/providers/${prov.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !prov.enabled }),
    });
    if (res.ok) {
      await refreshAll();
      pushToast({
        title: `${prov.name} ${prov.enabled ? 'disabled' : 'enabled'}`,
        tone: 'info',
      });
    }
  };

  const handleSetDefault = async (prov: ProviderConfig, modelId: string) => {
    const updatedModels = prov.models.map((m) => ({ ...m, isDefault: m.id === modelId }));
    const res = await fetch(`/api/providers/${prov.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ models: updatedModels }),
    });
    if (res.ok) {
      await refreshAll();
      pushToast({
        title: 'Default model updated',
        description: `${modelId} is now default for ${prov.name}.`,
        tone: 'success',
      });
    }
  };

  const handleToggleModel = async (prov: ProviderConfig, modelId: string) => {
    const updatedModels = prov.models.map((m) =>
      m.id === modelId ? { ...m, enabled: !m.enabled } : m
    );
    const res = await fetch(`/api/providers/${prov.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ models: updatedModels }),
    });
    if (res.ok) {
      await refreshAll();
    }
  };

  const handleTestConnection = async (providerId: ProviderId) => {
    setTestingId(providerId);
    try {
      const res = await fetch(`/api/providers/${providerId}/test`, { method: 'POST' });
      const data = await res.json();
      await refreshAll();
      pushToast({
        title: data.result?.ok ? 'Connection Verified' : 'Connection Check Result',
        description: data.result?.message || 'Completed provider check.',
        tone: data.result?.ok ? 'success' : 'warning',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleDiscoverModels = async (providerId: ProviderId) => {
    setDiscoveringId(providerId);
    try {
      await discoverProviderModels(providerId);
    } finally {
      setDiscoveringId(null);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Providers & Model Registry"
        description="Live OpenAI, Groq, OpenRouter, and optional Ollama integrations with server-side secret isolation."
        actions={
          <>
            <Button variant="primary" size="md" onClick={() => setActiveSection('playground')}>
              Open Playground
            </Button>
            <Button variant="secondary" size="md" onClick={() => setActiveSection('compare')}>
              Compare Models
            </Button>
          </>
        }
      />

      {/* Security Notice Strip */}
      <NoticeBanner tone="success" title="Server-Side Credential Isolation">
        <code className="font-mono text-[#38BDF8]">OPENAI_API_KEY</code>,{' '}
        <code className="font-mono text-[#38BDF8]">GROQ_API_KEY</code>,{' '}
        <code className="font-mono text-[#38BDF8]">OPENROUTER_API_KEY</code>, and{' '}
        <code className="font-mono text-[#38BDF8]">OLLAMA_BASE_URL</code> are read strictly on the
        backend server. Keys are never sent to the browser or stored in localStorage. In LIVE mode,
        unconfigured providers fail honestly instead of returning fake completions.
      </NoticeBanner>

      {/* Provider Sections */}
      <div className="space-y-5">
        {providers.map((prov) => {
          const meta = statusMeta(prov.connectionStatus);
          const StatusIcon = meta.Icon;

          return (
            <Panel key={prov.id}>
              <div className="px-5 py-4 bg-[#0D0F16]/80 border-b border-white/[0.075] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <h3 className="text-[15px] font-semibold text-[#F3F4F8] tracking-[-0.01em]">
                      {prov.name}
                    </h3>
                    <span
                      className={`inline-flex items-center gap-1.5 text-xs font-medium ${meta.color}`}
                    >
                      <StatusIcon className="w-3.5 h-3.5" />
                      {meta.label}
                    </span>
                    <span className="text-xs text-[#687185]">·</span>
                    <span className="text-xs font-mono text-[#9BA3B5]">
                      {prov.envVarName} ({prov.credentialsConfigured ? 'configured' : 'unset'})
                    </span>
                  </div>
                  <p className="text-xs text-[#9BA3B5] truncate">
                    {prov.lastTestMessage || prov.endpointSummary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleTestConnection(prov.id)}
                    disabled={testingId === prov.id}
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${testingId === prov.id ? 'animate-spin' : ''}`}
                    />
                    Test Connection
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleDiscoverModels(prov.id)}
                    disabled={discoveringId === prov.id}
                    className="text-[#38BDF8]"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {discoveringId === prov.id ? 'Discovering…' : 'Discover Models'}
                  </Button>
                  <Button variant="secondary" size="sm" onClick={() => setConfigProvider(prov)}>
                    <Sliders className="w-3.5 h-3.5" />
                    Setup
                  </Button>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => handleToggleProvider(prov)}
                    className={
                      prov.enabled
                        ? 'bg-[#0C1914] text-[#22C55E] border-[#22C55E]/35 hover:bg-[#10241C]'
                        : 'text-[#9BA3B5]'
                    }
                  >
                    {prov.enabled ? 'Enabled' : 'Disabled'}
                  </Button>
                </div>
              </div>

              <div className="divide-y divide-white/[0.06]">
                {prov.models.map((model) => {
                  const st = getStats(prov.id, model.id);
                  return (
                    <div
                      key={model.id}
                      className={`px-5 py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-colors ${
                        !prov.enabled || !model.enabled ? 'opacity-55' : 'hover:bg-white/[0.02]'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 xl:max-w-sm">
                        <div className="flex items-center gap-2.5">
                          <span className="text-[13px] font-semibold font-mono text-[#F3F4F8] truncate">
                            {model.id}
                          </span>
                          {model.isDefault && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9B90FF] shrink-0">
                              <Star className="w-3 h-3 fill-[#7C6FF7] text-[#7C6FF7]" />
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#9BA3B5]">{model.description}</p>
                        <div className="text-[11px] text-[#687185] font-mono tabular-nums">
                          Context: {formatCompactNumber(model.contextWindow)} tokens
                        </div>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs flex-1">
                        <div>
                          <div className="text-[#687185]">Requests</div>
                          <div className="font-mono tabular-nums font-semibold text-[#F3F4F8] mt-0.5">
                            {formatNumber(st.totalRequests)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#687185]">Avg Latency</div>
                          <div className="font-mono tabular-nums font-semibold text-[#38BDF8] mt-0.5">
                            {st.avgLatencyMs > 0 ? formatLatencyMs(st.avgLatencyMs) : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#687185]">Input Tok</div>
                          <div className="font-mono tabular-nums text-[#E2E6F0] mt-0.5">
                            {formatCompactNumber(st.inputTokens)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#687185]">Output Tok</div>
                          <div className="font-mono tabular-nums text-[#E2E6F0] mt-0.5">
                            {formatCompactNumber(st.outputTokens)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#687185]">Est. Cost</div>
                          <div className="font-mono tabular-nums font-semibold text-[#EAB308] mt-0.5">
                            {formatCurrency(
                              st.estimatedCostUsd,
                              st.estimatedCostInr,
                              settings.currency
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="text-[#687185]">Error Rate</div>
                          <div
                            className={`font-mono tabular-nums font-semibold mt-0.5 ${
                              st.errorRatePct > 3 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                            }`}
                          >
                            {st.errorRatePct.toFixed(1)}%
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {!model.isDefault && (
                          <Button
                            variant="secondary"
                            size="xs"
                            onClick={() => handleSetDefault(prov, model.id)}
                          >
                            Set Default
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() => handleToggleModel(prov, model.id)}
                        >
                          {model.enabled ? 'Disable' : 'Enable'}
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          );
        })}
      </div>

      {/* Configure Provider Accessible Modal */}
      <Modal
        open={Boolean(configProvider)}
        onClose={() => setConfigProvider(null)}
        title={configProvider ? `Setup ${configProvider.name}` : ''}
        description="Configure server-side credentials to enable live provider inference"
        maxWidth="max-w-lg"
      >
        {configProvider && (
          <div className="p-5 space-y-4 text-xs text-[#C8CFDE]">
            <div className="space-y-1.5">
              <div className="text-[#9BA3B5]">API Endpoint</div>
              <div className="font-mono bg-[#090A0F] border border-white/[0.08] rounded-[7px] px-3 py-2 text-[#E2E6F0]">
                {configProvider.endpointSummary}
              </div>
            </div>
            <div className="space-y-1.5">
              <div className="text-[#9BA3B5]">Server Environment Variable</div>
              <div className="font-mono bg-[#090A0F] border border-white/[0.08] rounded-[7px] px-3 py-2 text-[#38BDF8]">
                {configProvider.envVarName}=
                {configProvider.credentialsConfigured ? '[CONFIGURED ON SERVER]' : '[NOT SET]'}
              </div>
            </div>
            <div className="bg-[#090A0F] border border-white/[0.08] rounded-[8px] p-3.5 space-y-1.5 text-[#9BA3B5] leading-relaxed">
              <div className="font-semibold text-[#F3F4F8]">How to enable live inference</div>
              <p>
                1. Add{' '}
                <code className="font-mono text-[#E2E6F0]">{configProvider.envVarName}</code> to
                your <code className="font-mono text-[#E2E6F0]">.env</code> file (or cloud Secrets
                manager) and set <code className="font-mono text-[#E2E6F0]">DEMO_MODE=false</code>.
              </p>
              <p>
                2. Restart the server, click{' '}
                <span className="text-[#F3F4F8]">Test Connection</span>, and click{' '}
                <span className="text-[#F3F4F8]">Discover Models</span> to fetch live models.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-white/[0.075]">
              <Button variant="secondary" size="sm" onClick={() => setConfigProvider(null)}>
                Done
              </Button>
              <Button
                variant="primary"
                size="sm"
                onClick={() => {
                  handleTestConnection(configProvider.id);
                  setConfigProvider(null);
                }}
              >
                Run Connection Check
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
