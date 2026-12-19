import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createApiApp } from '../server.js';
import { TelemetryStore } from '../server/store.js';

describe('LLMScope API Integration Tests', () => {
  let server: Server;
  let baseUrl = '';

  before(async () => {
    const store = new TelemetryStore();
    const { app } = createApiApp(store);
    await new Promise<void>((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const addr = server.address() as AddressInfo;
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it('GET /api/health returns observability health and security headers', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');

    const body = (await res.json()) as any;
    assert.equal(body.status, 'ok');
    assert.equal(body.dataState, 'demo');
    assert.ok(body.services.opentelemetrySdk.delivery);
    assert.ok(body.services.lokiExporter.delivery);
  });

  it('GET /metrics serves valid Prometheus exposition text', async () => {
    const res = await fetch(`${baseUrl}/metrics`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.ok(text.includes('# HELP llm_requests_total'));
    assert.ok(text.includes('# TYPE llm_request_duration_seconds histogram'));
  });

  it('POST /api/inference in Demo Mode correlates request, 8-span trace, and logs', async () => {
    const res = await fetch(`${baseUrl}/api/inference`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        provider: 'groq',
        model: 'llama-3.3-70b-versatile',
        prompt: 'Summarize Prometheus histogram quantile usage.',
      }),
    });

    assert.equal(res.status, 200);
    assert.ok(res.headers.get('x-ratelimit-limit'));
    assert.ok(res.headers.get('x-ratelimit-remaining'));

    const payload = (await res.json()) as any;
    assert.equal(payload.request.status, 'success');
    assert.equal(payload.request.provider, 'groq');
    assert.equal(payload.trace.spanCount, 8);
    assert.ok(typeof payload.responseText === 'string' && payload.responseText.length > 0);

    const traceId = payload.request.traceId;
    const reqId = payload.request.id;

    const tracesRes = await fetch(`${baseUrl}/api/traces?limit=50`);
    const tracesJson = (await tracesRes.json()) as any;
    assert.ok(tracesJson.traces.some((t: any) => t.traceId === traceId));

    const reqsRes = await fetch(`${baseUrl}/api/requests?limit=25&offset=0`);
    const reqsJson = (await reqsRes.json()) as any;
    assert.ok(reqsJson.requests.some((r: any) => r.id === reqId));
    assert.equal(reqsJson.limit, 25);

    const logsRes = await fetch(`${baseUrl}/api/logs?limit=50`);
    const logsJson = (await logsRes.json()) as any;
    assert.ok(logsJson.logs.some((l: any) => l.traceId === traceId));
  });

  it('simulates incident, runs grounded investigation, and resolves incident cleanly', async () => {
    const simRes = await fetch(`${baseUrl}/api/incidents/simulate`, { method: 'POST' });
    assert.equal(simRes.status, 200);
    const simJson = (await simRes.json()) as any;
    assert.ok(simJson.incidentDetails);

    const ovDuring = (await (await fetch(`${baseUrl}/api/overview?range=1h`)).json()) as any;
    assert.equal(ovDuring.incidentActive, true);
    assert.ok(ovDuring.activeFiringAlerts >= 1);

    const invRes = await fetch(`${baseUrl}/api/incidents/investigate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ focusQuestion: 'OpenRouter timeout spike' }),
    });
    assert.equal(invRes.status, 200);
    const invJson = (await invRes.json()) as any;
    assert.ok(invJson.report.summary.length > 10);
    assert.ok(Array.isArray(invJson.report.relevantEvidence));
    assert.ok(invJson.report.recommendedActions.length >= 1);
    const mutatingActions = invJson.report.recommendedActions.filter((a: any) => a.suggestedActionKey);
    assert.ok(mutatingActions.length >= 1);
    assert.ok(mutatingActions.every((a: any) => a.requiresApproval === true));

    const resetRes = await fetch(`${baseUrl}/api/incidents/reset`, { method: 'POST' });
    assert.equal(resetRes.status, 200);

    const ovAfter = (await (await fetch(`${baseUrl}/api/overview?range=1h`)).json()) as any;
    assert.equal(ovAfter.incidentActive, false);
  });

  it('enforces strict LIVE mode separation with zero silent fallback or synthetic ticks', async () => {
    // Switch to LIVE mode
    const patchRes = await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ demoMode: false }),
    });
    assert.equal(patchRes.status, 200);

    // Overview must not expose demo records in LIVE mode
    const overviewRes = await fetch(`${baseUrl}/api/overview?range=24h`);
    assert.equal(overviewRes.status, 200);
    const overview = (await overviewRes.json()) as any;
    assert.equal(overview.demoMode, false);
    assert.equal(overview.kpis.totalRequests, 0);

    // Live stream tick must be suppressed in LIVE mode
    const tickRes = await fetch(`${baseUrl}/api/telemetry/live-tick`, { method: 'POST' });
    assert.equal(tickRes.status, 200);
    const tickJson = (await tickRes.json()) as any;
    assert.equal(tickJson.skipped, true);

    // Unconfigured provider in LIVE mode returns HTTP 503 with explicit error (no demo fallback)
    if (!process.env.OPENAI_API_KEY) {
      const inferRes = await fetch(`${baseUrl}/api/inference`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          provider: 'openai',
          model: 'gpt-4o-mini',
          prompt: 'Should fail cleanly in live mode',
        }),
      });
      assert.equal(inferRes.status, 503);
      const inferJson = (await inferRes.json()) as any;
      assert.equal(inferJson.request.errorType, 'unconfigured');
      assert.equal(inferJson.request.source, 'live');
    }

    // Restore Demo Mode
    await fetch(`${baseUrl}/api/settings`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ demoMode: true }),
    });
  });
});
