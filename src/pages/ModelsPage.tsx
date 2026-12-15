import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  Server,
  Plus,
  RefreshCw,
  Shield,
  Sliders,
  X,
  Star,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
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
      return { label: 'Demo Simulated', color: 'text-[#F97316]', Icon: Server };
    case 'degraded':
      return { label: 'Degraded / Timeout', color: 'text-[#EF4444]', Icon: AlertCircle };
    case 'unreachable':
      return { label: 'Unreachable', color: 'text-[#EF4444]', Icon: AlertCircle };
    default:
      return { label: 'Credentials Missing', color: 'text-[#FACC15]', Icon: AlertCircle };
  }
}

export function ModelsPage() {
  const {
    providers,
    modelStats,
    settings,
    refreshAll,
    pushToast,
    setActiveSection,
  } = useTelemetry();

  const [testingId, setTestingId] = useState<ProviderId | null>(null);
  const [configProvider, setConfigProvider] = useState<ProviderConfig | null>(null);
  const [addModalOpen, setAddModalOpen] = useState(false);

  const [newProvider, setNewProvider] = useState<ProviderId>('openai');
  const [newModelId, setNewModelId] = useState('');
  const [newModelName, setNewModelName] = useState('');
  const [newContextWindow, setNewContextWindow] = useState('128000');
  const [newInputPrice, setNewInputPrice] = useState('0.50');
  const [newOutputPrice, setNewOutputPrice] = useState('1.50');
  const [newDescription, setNewDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const getStats = (modelId: string) =>
    modelStats.find((s) => s.model === modelId) || {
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

  const handleSetDefault = async (providerId: ProviderId, modelId: string) => {
    const res = await fetch(`/api/providers/${providerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ defaultModelId: modelId }),
    });
    if (res.ok) {
      await refreshAll();
      pushToast({
        title: `Default model updated`,
        description: `${modelId} is now the default model for ${providerId}.`,
        tone: 'success',
      });
    }
  };

  const handleToggleModel = async (
    providerId: ProviderId,
    modelId: string,
    currentEnabled: boolean
  ) => {
    const res = await fetch(`/api/providers/${providerId}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ toggleModelId: modelId, modelEnabled: !currentEnabled }),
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
        description: data.result?.message || 'Completed provider probe.',
        tone: data.result?.ok ? 'success' : 'warning',
      });
    } finally {
      setTestingId(null);
    }
  };

  const handleAddModel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newModelId.trim() || !newModelName.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/providers/${newProvider}/models`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          modelId: newModelId.trim(),
          name: newModelName.trim(),
          contextWindow: Number(newContextWindow) || 128000,
          inputPer1MUsd: Number(newInputPrice) || 0,
          outputPer1MUsd: Number(newOutputPrice) || 0,
          description: newDescription.trim(),
        }),
      });
      if (!res.ok) {
        const err = await res.json();
        pushToast({ title: 'Could not add model', description: err.error, tone: 'error' });
        return;
      }
      setAddModalOpen(false);
      setNewModelId('');
      setNewModelName('');
      setNewDescription('');
      await refreshAll();
      pushToast({ title: 'Model added to registry', tone: 'success' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Multi-Model Provider Registry</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Monitor OpenAI, Anthropic, and local Ollama models · Server-side secret isolation enforced
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={() => setActiveSection('compare')}
            className="h-9 px-3.5 text-xs font-medium text-slate-200 bg-[#151C2C] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors whitespace-nowrap"
          >
            Compare Models
          </button>
          <button
            onClick={() => setAddModalOpen(true)}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-md transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Model
          </button>
        </div>
      </div>

      {/* Security Notice Strip */}
      <div className="bg-[#151C2C] border border-[#263247] rounded-lg px-4 py-3 flex items-start gap-3 text-xs text-slate-300">
        <Shield className="w-4 h-4 text-[#22C55E] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <span className="font-semibold text-white">Credential Isolation:</span> Provider keys (
          <code className="font-mono text-[#38BDF8]">OPENAI_API_KEY</code>,{' '}
          <code className="font-mono text-[#38BDF8]">ANTHROPIC_API_KEY</code>,{' '}
          <code className="font-mono text-[#38BDF8]">OLLAMA_BASE_URL</code>) are read strictly from
          server-side environment variables. Keys are never requested in browser forms or saved to
          localStorage. Missing credentials remain honestly labeled and fall back to DEMO MODE.
        </p>
      </div>

      {/* Provider Sections */}
      <div className="space-y-6">
        {providers.map((prov) => {
          const meta = statusMeta(prov.connectionStatus);
          const StatusIcon = meta.Icon;

          return (
            <section
              key={prov.id}
              className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden"
            >
              {/* Provider Header */}
              <div className="px-5 py-4 bg-[#111827]/70 border-b border-[#263247] flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-3">
                    <h3 className="text-base font-semibold text-white">{prov.name}</h3>
                    <span className={`inline-flex items-center gap-1.5 text-xs font-medium ${meta.color}`}>
                      <StatusIcon className="w-3.5 h-3.5" />
                      {meta.label}
                    </span>
                    <span className="text-xs text-slate-500">·</span>
                    <span className="text-xs font-mono text-slate-400">
                      env: {prov.envVarName} ({prov.credentialsConfigured ? 'configured' : 'unset'})
                    </span>
                  </div>
                  <p className="text-xs text-slate-400 truncate">
                    {prov.lastTestMessage || prov.endpointSummary}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    onClick={() => handleTestConnection(prov.id)}
                    disabled={testingId === prov.id}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#1B2435] hover:bg-[#263247] border border-[#263247] rounded-md transition-colors"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${testingId === prov.id ? 'animate-spin' : ''}`}
                    />
                    Test Connection
                  </button>
                  <button
                    onClick={() => setConfigProvider(prov)}
                    className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-200 bg-[#1B2435] hover:bg-[#263247] border border-[#263247] rounded-md transition-colors"
                  >
                    <Sliders className="w-3.5 h-3.5" />
                    Configure
                  </button>
                  <button
                    onClick={() => handleToggleProvider(prov)}
                    className={`h-8 px-3 text-xs font-medium rounded-md border transition-colors ${
                      prov.enabled
                        ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40 hover:bg-[#22C55E]/25'
                        : 'bg-[#0B0F19] text-slate-400 border-[#263247] hover:text-white'
                    }`}
                  >
                    {prov.enabled ? 'Enabled' : 'Disabled'}
                  </button>
                </div>
              </div>

              {/* Models Grid inside Provider */}
              <div className="divide-y divide-[#263247]">
                {prov.models.map((model) => {
                  const st = getStats(model.id);
                  return (
                    <div
                      key={model.id}
                      className={`p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 transition-colors ${
                        !prov.enabled || !model.enabled ? 'opacity-60' : 'hover:bg-[#1B2435]/40'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 xl:max-w-sm">
                        <div className="flex items-center gap-2.5">
                          <span className="text-sm font-semibold text-white">{model.name}</span>
                          <span className="font-mono text-xs text-slate-400">{model.id}</span>
                          {model.isDefault && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#8B5CF6]">
                              <Star className="w-3 h-3 fill-[#8B5CF6]" />
                              Default
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-400">{model.description}</p>
                        <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                          Context: {formatCompactNumber(model.contextWindow)} tokens
                        </div>
                      </div>

                      {/* Observed Model Telemetry Columns */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 text-xs flex-1">
                        <div>
                          <div className="text-slate-500">Requests</div>
                          <div className="font-mono tabular-nums font-semibold text-slate-100 mt-0.5">
                            {formatNumber(st.totalRequests)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Avg Latency</div>
                          <div className="font-mono tabular-nums font-semibold text-[#38BDF8] mt-0.5">
                            {st.avgLatencyMs > 0 ? formatLatencyMs(st.avgLatencyMs) : '—'}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Input Tokens</div>
                          <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                            {formatCompactNumber(st.inputTokens)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Output Tokens</div>
                          <div className="font-mono tabular-nums text-slate-200 mt-0.5">
                            {formatCompactNumber(st.outputTokens)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Est. Cost</div>
                          <div className="font-mono tabular-nums font-semibold text-[#FACC15] mt-0.5">
                            {formatCurrency(st.estimatedCostUsd, st.estimatedCostInr, settings.currency)}
                          </div>
                        </div>
                        <div>
                          <div className="text-slate-500">Error Rate</div>
                          <div
                            className={`font-mono tabular-nums font-semibold mt-0.5 ${
                              st.errorRatePct > 3 ? 'text-[#EF4444]' : 'text-[#22C55E]'
                            }`}
                          >
                            {st.errorRatePct.toFixed(2)}%
                          </div>
                        </div>
                      </div>

                      {/* Model Actions */}
                      <div className="flex items-center gap-2 shrink-0">
                        {!model.isDefault && (
                          <button
                            onClick={() => handleSetDefault(prov.id, model.id)}
                            className="h-8 px-2.5 text-xs font-medium text-slate-300 hover:text-white bg-[#0B0F19] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors whitespace-nowrap"
                          >
                            Set Default
                          </button>
                        )}
                        <button
                          onClick={() => handleToggleModel(prov.id, model.id, model.enabled)}
                          className="h-8 px-2.5 text-xs font-medium text-slate-300 hover:text-white bg-[#0B0F19] hover:bg-[#1B2435] border border-[#263247] rounded-md transition-colors whitespace-nowrap"
                        >
                          {model.enabled ? 'Disable' : 'Enable'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Configure Provider Modal */}
      {configProvider && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-lg bg-[#151C2C] border border-[#263247] rounded-lg shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 bg-[#111827] border-b border-[#263247]">
              <h3 className="text-sm font-semibold text-white">
                Configure {configProvider.name}
              </h3>
              <button
                onClick={() => setConfigProvider(null)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4 text-xs text-slate-300">
              <div className="space-y-1">
                <div className="text-slate-400">API Endpoint</div>
                <div className="font-mono bg-[#0B0F19] border border-[#263247] rounded px-3 py-2 text-slate-200">
                  {configProvider.endpointSummary}
                </div>
              </div>
              <div className="space-y-1">
                <div className="text-slate-400">Server Environment Variable</div>
                <div className="font-mono bg-[#0B0F19] border border-[#263247] rounded px-3 py-2 text-[#38BDF8]">
                  {configProvider.envVarName}=
                  {configProvider.credentialsConfigured ? '[CONFIGURED ON SERVER]' : '[NOT SET]'}
                </div>
              </div>
              <div className="bg-[#0B0F19] border border-[#263247] rounded p-3 space-y-1.5 text-slate-400 leading-relaxed">
                <div className="font-semibold text-slate-200">How to enable live calls</div>
                <p>
                  1. Add <code className="font-mono text-slate-200">{configProvider.envVarName}</code>{' '}
                  to your local <code className="font-mono text-slate-200">.env</code> file (or
                  deployment Secrets panel) and set{' '}
                  <code className="font-mono text-slate-200">DEMO_MODE=false</code>.
                </p>
                <p>
                  2. Restart the server and click <span className="text-white">Test Connection</span>{' '}
                  to verify live connectivity.
                </p>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    handleTestConnection(configProvider.id);
                    setConfigProvider(null);
                  }}
                  className="px-3.5 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
                >
                  Run Connection Check
                </button>
                <button
                  onClick={() => setConfigProvider(null)}
                  className="px-3.5 py-2 text-xs font-medium bg-[#1B2435] hover:bg-[#263247] text-slate-200 rounded-md"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Add Model Modal */}
      {addModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleAddModel}
            className="w-full max-w-md bg-[#151C2C] border border-[#263247] rounded-lg shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 bg-[#111827] border-b border-[#263247]">
              <h3 className="text-sm font-semibold text-white">Register Model</h3>
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Provider Category</label>
                <select
                  value={newProvider}
                  onChange={(e) => setNewProvider(e.target.value as ProviderId)}
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                >
                  <option value="openai">OpenAI</option>
                  <option value="anthropic">Anthropic</option>
                  <option value="ollama">Ollama (Local)</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Model ID</label>
                  <input
                    required
                    placeholder="e.g. qwen2.5-14b"
                    value={newModelId}
                    onChange={(e) => setNewModelId(e.target.value)}
                    className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Display Name</label>
                  <input
                    required
                    placeholder="e.g. Qwen 2.5 14B"
                    value={newModelName}
                    onChange={(e) => setNewModelName(e.target.value)}
                    className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">Context Window</label>
                  <input
                    type="number"
                    value={newContextWindow}
                    onChange={(e) => setNewContextWindow(e.target.value)}
                    className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Input $/1M</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newInputPrice}
                    onChange={(e) => setNewInputPrice(e.target.value)}
                    className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Output $/1M</label>
                  <input
                    type="number"
                    step="0.01"
                    value={newOutputPrice}
                    onChange={(e) => setNewOutputPrice(e.target.value)}
                    className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block text-slate-400 mb-1">Description</label>
                <input
                  placeholder="Optional workload notes"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAddModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium bg-[#1B2435] text-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-3.5 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md disabled:opacity-60"
                >
                  {submitting ? 'Adding…' : 'Register Model'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
