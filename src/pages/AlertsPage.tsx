import React, { useEffect, useState } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Bell,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  FileCode2,
} from 'lucide-react';
import { useTelemetry } from '../context/TelemetryContext';
import {
  Button,
  EmptyState,
  Input,
  Modal,
  NoticeBanner,
  PageHeader,
  Panel,
  PanelHeader,
  Select,
  TabBar,
  TabPanelTransition,
} from '../components/ui';
import type { AlertMetricType, AlertRule, AlertSeverity, ProviderId } from '../types/telemetry';
import { formatDateTime, providerDisplayName } from '../utils/format';

const METRIC_LABELS: Record<AlertMetricType, { label: string; unit: string }> = {
  avg_latency_ms: { label: 'Average Latency', unit: 'ms' },
  p95_latency_ms: { label: 'p95 Latency', unit: 'ms' },
  error_rate_pct: { label: 'Error Rate', unit: '%' },
  tokens_per_hour: { label: 'Token Consumption', unit: 'tokens' },
  daily_cost_inr: { label: 'Daily Estimated Cost', unit: 'INR' },
  provider_unavailable: { label: 'Provider Unavailable', unit: 'incidents' },
  guardrail_violation_rate_pct: { label: 'Guardrail Violation Rate', unit: '%' },
};

function severityStyle(sev: AlertSeverity) {
  if (sev === 'critical') return 'text-[#EF4444]';
  if (sev === 'warning') return 'text-[#F59E0B]';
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
    <div className="space-y-5">
      <PageHeader
        title="Alert Rules & Incident History"
        description="Configure threshold policies for latency, error spikes, token bursts, cost caps, and provider outages."
        actions={
          <Button variant="primary" size="md" onClick={openCreate}>
            <Plus className="w-3.5 h-3.5" />
            Create Alert Rule
          </Button>
        }
      />

      <TabBar<'inapp' | 'promql'>
        layoutId="alerts-tabs"
        value={activeTab}
        onChange={setActiveTab}
        tabs={[
          {
            id: 'inapp',
            label: `In-App Rules & History (${alertRules.length})`,
            icon: Bell,
            alert: firingCount > 0,
          },
          { id: 'promql', label: 'Prometheus PromQL Rules (YAML)', icon: FileCode2 },
        ]}
      />

      <TabPanelTransition
        tabKey={activeTab}
        direction={activeTab === 'promql' ? 1 : -1}
        className="space-y-5"
      >
      {activeTab === 'promql' ? (
        <Panel>
          <PanelHeader
            title={<span className="font-mono">observability/prometheus-alerts.yml</span>}
            description="Loaded directly by Prometheus in docker-compose.yml for native PromQL alerting on AI SLIs"
            right={
              <Button variant="primary" size="sm" onClick={handleCopyYaml}>
                {copiedYaml ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedYaml ? 'Copied YAML' : 'Copy PromQL Rules'}
              </Button>
            }
          />
          <pre className="p-5 bg-[#090A0F] font-mono text-xs text-[#C8CFDE] overflow-x-auto leading-relaxed">
            {promqlYaml || 'Loading observability/prometheus-alerts.yml…'}
          </pre>
        </Panel>
      ) : (
        <>
          <NoticeBanner tone="info">
            Notification delivery is <strong className="text-[#F3F4F8]">in-app only</strong> for
            this demo build. Native PromQL alert rules are provisioned in{' '}
            <code className="font-mono text-[#F59E0B]">observability/prometheus-alerts.yml</code>{' '}
            for Prometheus &amp; Grafana Alerting.
          </NoticeBanner>

          {/* Alert Rules Table */}
          <Panel>
            <PanelHeader
              title={`Configured Alert Rules (${alertRules.length})`}
              right={
                <span className="text-xs font-mono text-[#9BA3B5]">
                  {alertRules.filter((r) => r.enabled).length} active
                </span>
              }
            />

            <div className="divide-y divide-white/[0.06]">
              {alertRules.map((rule) => (
                <div
                  key={rule.id}
                  className={`px-5 py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 transition-colors hover:bg-white/[0.02] ${
                    rule.enabled ? '' : 'opacity-55'
                  }`}
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-[13px] font-semibold text-[#F3F4F8]">{rule.name}</span>
                      <span
                        className={`text-[11px] font-mono uppercase font-semibold ${severityStyle(
                          rule.severity
                        )}`}
                      >
                        {rule.severity}
                      </span>
                      <span className="text-xs text-[#687185]">·</span>
                      <span className="text-xs text-[#9BA3B5]">
                        Scope: {providerDisplayName(rule.providerScope)}
                      </span>
                    </div>
                    <p className="text-xs text-[#9BA3B5]">{rule.description}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 shrink-0">
                    <div className="text-right font-mono text-xs">
                      <div className="text-[#687185] font-sans text-[11px]">Condition</div>
                      <div className="text-[#F3F4F8] font-semibold tabular-nums mt-0.5">
                        {METRIC_LABELS[rule.metric]?.label || rule.metric} &gt; {rule.threshold}{' '}
                        {rule.unit}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        variant="secondary"
                        size="xs"
                        onClick={() => handleToggleRule(rule)}
                        className={
                          rule.enabled
                            ? 'bg-[#0C1914] text-[#22C55E] border-[#22C55E]/35'
                            : 'text-[#9BA3B5]'
                        }
                      >
                        {rule.enabled ? 'Enabled' : 'Paused'}
                      </Button>
                      <Button
                        variant="secondary"
                        size="xs"
                        iconOnly
                        onClick={() => openEdit(rule)}
                        aria-label={`Edit ${rule.name}`}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="xs"
                        iconOnly
                        onClick={() => handleDeleteRule(rule)}
                        aria-label={`Delete ${rule.name}`}
                        className="hover:text-[#EF4444]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </Panel>

          {/* Alert History */}
          <Panel>
            <PanelHeader
              title={
                <span className="inline-flex items-center gap-2">
                  <Bell className="w-3.5 h-3.5 text-[#F59E0B]" />
                  <span>Alert History</span>
                </span>
              }
              right={
                <span
                  className={`text-xs font-mono ${
                    firingCount > 0 ? 'text-[#EF4444] font-semibold' : 'text-[#22C55E]'
                  }`}
                >
                  {firingCount > 0 ? `${firingCount} Firing` : 'All Clear'}
                </span>
              }
            />

            {alertEvents.length === 0 ? (
              <EmptyState
                icon={Bell}
                title="No alert events triggered yet"
                description='Use "Simulate Incident" in the command bar or Overview Walkthrough to test live alert rule evaluation.'
              />
            ) : (
              <div className="divide-y divide-white/[0.06]">
                {alertEvents.map((ev) => (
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
                        <span className="font-semibold text-[#F3F4F8]">{ev.ruleName}</span>
                        <span className={`font-mono uppercase ${severityStyle(ev.severity)}`}>
                          {ev.severity}
                        </span>
                        <span className="text-[#687185]">·</span>
                        <span
                          className={`font-mono uppercase ${
                            ev.status === 'firing' ? 'text-[#EF4444]' : 'text-[#22C55E]'
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>
                      <p className="text-[#9BA3B5]">{ev.message}</p>
                    </div>

                    <div className="text-right font-mono text-[11px] text-[#9BA3B5] shrink-0 tabular-nums">
                      <div>Triggered: {formatDateTime(ev.triggeredAt)}</div>
                      {ev.resolvedAt && (
                        <div className="text-[#22C55E]">
                          Resolved: {formatDateTime(ev.resolvedAt)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </>
      )}
      </TabPanelTransition>

      {/* Accessible Create / Edit Rule Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingRule ? 'Edit Alert Rule' : 'Create Alert Rule'}
        description="Define an operational threshold evaluated against recorded LLM telemetry"
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveRule} className="p-5 space-y-4 text-xs">
          <div>
            <label className="block text-[#9BA3B5] mb-1.5">Rule Name</label>
            <Input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Production p95 Latency Breach"
              className="w-full"
            />
          </div>

          {!editingRule && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">Metric</label>
                <Select
                  value={metric}
                  onChange={(e) => setMetric(e.target.value as AlertMetricType)}
                  className="w-full h-9"
                >
                  {Object.entries(METRIC_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v.label} ({v.unit})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="block text-[#9BA3B5] mb-1.5">Provider Scope</label>
                <Select
                  value={providerScope}
                  onChange={(e) => setProviderScope(e.target.value as ProviderId | 'all')}
                  className="w-full h-9"
                >
                  <option value="all">All Providers</option>
                  <option value="openai">OpenAI</option>
                  <option value="groq">Groq</option>
                  <option value="openrouter">OpenRouter</option>
                  <option value="ollama">Ollama</option>
                </Select>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[#9BA3B5] mb-1.5">
                Threshold ({METRIC_LABELS[metric]?.unit})
              </label>
              <Input
                required
                type="number"
                step="any"
                value={threshold}
                onChange={(e) => setThreshold(e.target.value)}
                className="w-full font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[#9BA3B5] mb-1.5">Severity</label>
              <Select
                value={severity}
                onChange={(e) => setSeverity(e.target.value as AlertSeverity)}
                className="w-full h-9"
              >
                <option value="critical">Critical</option>
                <option value="warning">Warning</option>
                <option value="info">Info</option>
              </Select>
            </div>
          </div>

          <div>
            <label className="block text-[#9BA3B5] mb-1.5">Description</label>
            <Input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Condition and runbook guidance"
              className="w-full"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.075]">
            <Button type="button" variant="secondary" size="sm" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              {editingRule ? 'Save Changes' : 'Create Rule'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
