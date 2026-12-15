import React, { useEffect, useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Bell,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  Copy,
  Check,
  FileCode2,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import type { AlertMetricType, AlertRule, AlertSeverity, ProviderId } from '../types/telemetry';
import { formatDateTime, providerDisplayName } from '../utils/format';

const METRIC_LABELS: Record<AlertMetricType, { label: string; unit: string }> = {
  avg_latency_ms: { label: 'Average Latency', unit: 'ms' },
  p95_latency_ms: { label: 'p95 Latency', unit: 'ms' },
  error_rate_pct: { label: 'Error Rate', unit: '%' },
  tokens_per_hour: { label: 'Token Consumption', unit: 'tokens' },
  daily_cost_inr: { label: 'Daily Estimated Cost', unit: 'INR' },
  provider_unavailable: { label: 'Provider Unavailable', unit: 'incidents' },
};

function severityStyle(sev: AlertSeverity) {
  if (sev === 'critical') return 'text-[#EF4444]';
  if (sev === 'warning') return 'text-[#FACC15]';
  return 'text-[#38BDF8]';
}

export function AlertsPage() {
  const { alertRules, alertEvents, refreshAll, pushToast } = useTelemetry();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<AlertRule | null>(null);
  const [activeTab, setActiveTab] = useState<'inapp' | 'promql'>('inapp');
  const [promqlYaml, setPromqlYaml] = useState<string>('');
  const [copiedYaml, setCopiedYaml] = useState(false);

  useEffect(() => {
    if (activeTab === 'promql' && !promqlYaml) {
      fetch('/api/observability/promql-alerts')
        .then((r) => r.json())
        .then((d) => setPromqlYaml(d.yaml || '# PromQL alert rules file unavailable'))
        .catch(() => setPromqlYaml('# Failed to load prometheus-alerts.yml'));
    }
  }, [activeTab, promqlYaml]);

  const handleCopyYaml = () => {
    navigator.clipboard?.writeText(promqlYaml);
    setCopiedYaml(true);
    setTimeout(() => setCopiedYaml(false), 1800);
  };

  const [name, setName] = useState('');
  const [metric, setMetric] = useState<AlertMetricType>('p95_latency_ms');
  const [threshold, setThreshold] = useState('3000');
  const [severity, setSeverity] = useState<AlertSeverity>('critical');
  const [providerScope, setProviderScope] = useState<ProviderId | 'all'>('all');
  const [description, setDescription] = useState('');

  const openCreate = () => {
    setEditingRule(null);
    setName('');
    setMetric('p95_latency_ms');
    setThreshold('3000');
    setSeverity('critical');
    setProviderScope('all');
    setDescription('');
    setModalOpen(true);
  };

  const openEdit = (rule: AlertRule) => {
    setEditingRule(rule);
    setName(rule.name);
    setMetric(rule.metric);
    setThreshold(String(rule.threshold));
    setSeverity(rule.severity);
    setProviderScope(rule.providerScope);
    setDescription(rule.description);
    setModalOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    if (editingRule) {
      const res = await fetch(`/api/alerts/${editingRule.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          threshold: Number(threshold),
          severity,
          description: description.trim(),
        }),
      });
      if (res.ok) {
        await refreshAll();
        setModalOpen(false);
        pushToast({ title: 'Alert rule updated', tone: 'success' });
      }
    } else {
      const res = await fetch('/api/alerts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          metric,
          threshold: Number(threshold),
          severity,
          providerScope,
          description: description.trim(),
        }),
      });
      if (res.ok) {
        await refreshAll();
        setModalOpen(false);
        pushToast({ title: 'Alert rule created', tone: 'success' });
      }
    }
  };

  const handleToggleRule = async (rule: AlertRule) => {
    const res = await fetch(`/api/alerts/${rule.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ enabled: !rule.enabled }),
    });
    if (res.ok) {
      await refreshAll();
      pushToast({
        title: `${rule.name} ${rule.enabled ? 'paused' : 'enabled'}`,
        tone: 'info',
      });
    }
  };

  const handleDeleteRule = async (rule: AlertRule) => {
    const res = await fetch(`/api/alerts/${rule.id}`, { method: 'DELETE' });
    if (res.ok) {
      await refreshAll();
      pushToast({ title: 'Alert rule deleted', tone: 'info' });
    }
  };

  const firingCount = alertEvents.filter((e) => e.status === 'firing').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-white">Alert Rules & Incident History</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Configure threshold policies for latency, error spikes, token bursts, cost caps, and provider outages
          </p>
        </div>
        <button
          onClick={openCreate}
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-[#8B5CF6] hover:bg-[#7C3AED] rounded-md"
        >
          <Plus className="w-3.5 h-3.5" />
          Create Alert Rule
        </button>
      </div>

      {/* Tab Switcher: In-App Rules vs Prometheus PromQL Rules */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center p-0.5 bg-[#151C2C] border border-[#263247] rounded-md">
          <button
            onClick={() => setActiveTab('inapp')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors ${
              activeTab === 'inapp'
                ? 'bg-[#1B2435] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            In-App Rules & History ({alertRules.length})
          </button>
          <button
            onClick={() => setActiveTab('promql')}
            className={`px-3 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 transition-colors ${
              activeTab === 'promql'
                ? 'bg-[#1B2435] text-white'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <FileCode2 className="w-3.5 h-3.5 text-[#F97316]" />
            Prometheus PromQL Rules (YAML)
          </button>
        </div>
      </div>

      {activeTab === 'promql' ? (
        <section className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 bg-[#111827] border-b border-[#263247] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                observability/prometheus-alerts.yml
              </h3>
              <p className="text-xs text-slate-400">
                Loaded directly by Prometheus in docker-compose.yml for native PromQL alerting on AI SLIs
              </p>
            </div>
            <button
              onClick={handleCopyYaml}
              className="h-8 px-3 inline-flex items-center gap-1.5 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
            >
              {copiedYaml ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedYaml ? 'Copied YAML' : 'Copy PromQL Rules'}
            </button>
          </div>
          <pre className="p-5 bg-[#0B0F19] font-mono text-xs text-slate-300 overflow-x-auto leading-relaxed">
            {promqlYaml || 'Loading observability/prometheus-alerts.yml…'}
          </pre>
        </section>
      ) : (
        <>
          {/* Honest In-App Notification Channel Notice */}
          <div className="bg-[#151C2C] border border-[#263247] rounded-lg px-4 py-3 flex items-center gap-2.5 text-xs text-slate-300">
            <Info className="w-4 h-4 text-[#38BDF8] shrink-0" />
            <span>
              Notification delivery is <span className="text-white font-medium">in-app only</span> for
              this demo build. Native PromQL alert rules are provisioned in{' '}
              <code className="font-mono text-[#F97316]">observability/prometheus-alerts.yml</code> for
              Prometheus & Grafana Alerting.
            </span>
          </div>

          {/* Alert Rules Table */}
          <section className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#111827] border-b border-[#263247] flex items-center justify-between">
          <span className="text-sm font-semibold text-white">
            Configured Alert Rules ({alertRules.length})
          </span>
          <span className="text-xs font-mono text-slate-400">
            {alertRules.filter((r) => r.enabled).length} active
          </span>
        </div>

        <div className="divide-y divide-[#263247]">
          {alertRules.map((rule) => (
            <div
              key={rule.id}
              className={`px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                rule.enabled ? '' : 'opacity-60'
              }`}
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-semibold text-white">{rule.name}</span>
                  <span className={`text-xs font-mono uppercase font-semibold ${severityStyle(rule.severity)}`}>
                    {rule.severity}
                  </span>
                  <span className="text-xs text-slate-500">·</span>
                  <span className="text-xs text-slate-400">
                    Scope: {providerDisplayName(rule.providerScope)}
                  </span>
                </div>
                <p className="text-xs text-slate-400">{rule.description}</p>
              </div>

              <div className="flex flex-wrap items-center gap-4 shrink-0">
                <div className="text-right font-mono text-xs">
                  <div className="text-slate-500 font-sans">Condition</div>
                  <div className="text-slate-100 font-semibold tabular-nums">
                    {METRIC_LABELS[rule.metric]?.label || rule.metric} &gt; {rule.threshold}{' '}
                    {rule.unit}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleToggleRule(rule)}
                    className={`h-8 px-2.5 text-xs font-medium rounded-md border ${
                      rule.enabled
                        ? 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40'
                        : 'bg-[#0B0F19] text-slate-400 border-[#263247]'
                    }`}
                  >
                    {rule.enabled ? 'Enabled' : 'Paused'}
                  </button>
                  <button
                    onClick={() => openEdit(rule)}
                    className="h-8 w-8 inline-flex items-center justify-center text-slate-300 hover:text-white bg-[#0B0F19] border border-[#263247] rounded-md"
                    aria-label={`Edit ${rule.name}`}
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => handleDeleteRule(rule)}
                    className="h-8 w-8 inline-flex items-center justify-center text-slate-400 hover:text-[#EF4444] bg-[#0B0F19] border border-[#263247] rounded-md"
                    aria-label={`Delete ${rule.name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Alert History */}
      <section className="bg-[#151C2C] border border-[#263247] rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 bg-[#111827] border-b border-[#263247] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#F97316]" />
            <span className="text-sm font-semibold text-white">Alert History</span>
          </div>
          <span
            className={`text-xs font-mono ${
              firingCount > 0 ? 'text-[#EF4444] font-semibold' : 'text-[#22C55E]'
            }`}
          >
            {firingCount > 0 ? `${firingCount} Firing` : 'All Clear'}
          </span>
        </div>

        <div className="divide-y divide-[#263247]">
          {alertEvents.length === 0 ? (
            <div className="p-8 text-center text-xs text-slate-400">
              No alert events triggered yet. Click “Simulate Incident” in the top bar to test rule
              evaluation.
            </div>
          ) : (
            alertEvents.map((ev) => (
              <div
                key={ev.id}
                className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    {ev.status === 'firing' ? (
                      <AlertTriangle className="w-3.5 h-3.5 text-[#EF4444]" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#22C55E]" />
                    )}
                    <span className="font-semibold text-white">{ev.ruleName}</span>
                    <span className={`font-mono uppercase ${severityStyle(ev.severity)}`}>
                      {ev.severity}
                    </span>
                    <span className="text-slate-500">·</span>
                    <span
                      className={`font-mono uppercase ${
                        ev.status === 'firing' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                      }`}
                    >
                      {ev.status}
                    </span>
                  </div>
                  <p className="text-slate-400">{ev.message}</p>
                </div>

                <div className="text-right font-mono text-[11px] text-slate-400 shrink-0 tabular-nums">
                  <div>Triggered: {formatDateTime(ev.triggeredAt)}</div>
                  {ev.resolvedAt && (
                    <div className="text-[#22C55E]">Resolved: {formatDateTime(ev.resolvedAt)}</div>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </section>
        </>
      )}

      {/* Create / Edit Rule Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleSaveRule}
            className="w-full max-w-md bg-[#151C2C] border border-[#263247] rounded-lg shadow-2xl overflow-hidden"
          >
            <div className="flex items-center justify-between px-5 py-4 bg-[#111827] border-b border-[#263247]">
              <h3 className="text-sm font-semibold text-white">
                {editingRule ? 'Edit Alert Rule' : 'Create Alert Rule'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">Rule Name</label>
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Production p95 Latency Breach"
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                />
              </div>

              {!editingRule && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-400 mb-1">Metric</label>
                    <select
                      value={metric}
                      onChange={(e) => setMetric(e.target.value as AlertMetricType)}
                      className="w-full h-9 px-2.5 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                    >
                      {Object.entries(METRIC_LABELS).map(([k, v]) => (
                        <option key={k} value={k}>
                          {v.label} ({v.unit})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-400 mb-1">Provider Scope</label>
                    <select
                      value={providerScope}
                      onChange={(e) => setProviderScope(e.target.value as ProviderId | 'all')}
                      className="w-full h-9 px-2.5 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                    >
                      <option value="all">All Providers</option>
                      <option value="openai">OpenAI</option>
                      <option value="anthropic">Anthropic</option>
                      <option value="ollama">Ollama</option>
                    </select>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 mb-1">
                    Threshold ({METRIC_LABELS[metric]?.unit})
                  </label>
                  <input
                    required
                    type="number"
                    step="any"
                    value={threshold}
                    onChange={(e) => setThreshold(e.target.value)}
                    className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Severity</label>
                  <select
                    value={severity}
                    onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
                    className="w-full h-9 px-2.5 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                  >
                    <option value="critical">Critical</option>
                    <option value="warning">Warning</option>
                    <option value="info">Info</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">Description</label>
                <input
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Condition and runbook guidance"
                  className="w-full h-9 px-3 bg-[#0B0F19] border border-[#263247] rounded-md text-slate-100"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium bg-[#1B2435] text-slate-300 rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-2 text-xs font-medium bg-[#8B5CF6] hover:bg-[#7C3AED] text-white rounded-md"
                >
                  {editingRule ? 'Save Changes' : 'Create Rule'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
