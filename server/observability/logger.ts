import type { Environment, LogEntry, LogLevel, ProviderId, TelemetrySource } from '../../src/types/telemetry.ts';
import { redactSensitiveText } from '../security/redactor.ts';
import { pipelineCounters } from './metrics.ts';

/**
 * Structured logger with automatic secret redaction, traceId/requestId correlation,
 * and optional Grafana Loki push integration when LOKI_URL is set.
 */

let logSequence = 1000;

export interface CreateLogInput {
  timestamp?: string;
  level: LogLevel;
  service: string;
  provider: ProviderId | 'system';
  model: string;
  environment: Environment;
  requestId: string | null;
  traceId: string | null;
  message: string;
  attributes?: Record<string, string | number | boolean>;
  source: TelemetrySource;
  redactEnabled?: boolean;
}

export function createStructuredLog(input: CreateLogInput): LogEntry {
  const redactEnabled = input.redactEnabled !== false;
  const { sanitized, redactedFields } = redactSensitiveText(input.message, redactEnabled);

  const safeAttributes: Record<string, string | number | boolean> = {};
  const attrRedacted = new Set<string>(redactedFields);

  for (const [key, val] of Object.entries(input.attributes || {})) {
    if (typeof val === 'string') {
      const res = redactSensitiveText(val, redactEnabled);
      safeAttributes[key] = res.sanitized;
      for (const f of res.redactedFields) attrRedacted.add(f);
    } else {
      safeAttributes[key] = val;
    }
  }

  if (attrRedacted.size > 0) {
    pipelineCounters.logsRedacted += 1;
  }

  logSequence += 1;
  const entry: LogEntry = {
    id: `log_${Date.now().toString(36)}_${logSequence}`,
    timestamp: input.timestamp || new Date().toISOString(),
    level: input.level,
    service: input.service,
    provider: input.provider,
    model: input.model,
    environment: input.environment,
    requestId: input.requestId,
    traceId: input.traceId,
    message: sanitized,
    redactedFields: Array.from(attrRedacted),
    attributes: safeAttributes,
    source: input.source,
  };

  // Optional push to Grafana Loki when running full Docker observability stack
  const lokiUrl = process.env.LOKI_URL?.trim();
  if (lokiUrl) {
    const pushEndpoint = `${lokiUrl.replace(/\/+$/, '')}/loki/api/v1/push`;
    const nsTimestamp = `${BigInt(new Date(entry.timestamp).getTime()) * 1_000_000n}`;
    const body = {
      streams: [
        {
          stream: {
            service: entry.service,
            level: entry.level,
            provider: entry.provider,
            environment: entry.environment,
            source: entry.source,
          },
          values: [
            [
              nsTimestamp,
              JSON.stringify({
                message: entry.message,
                request_id: entry.requestId,
                trace_id: entry.traceId,
                model: entry.model,
                attributes: entry.attributes,
              }),
            ],
          ],
        },
      ],
    };

    fetch(pushEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(2000),
    }).catch(() => {
      // Silently ignore when Loki is not running in standalone mode
    });
  }

  return entry;
}
