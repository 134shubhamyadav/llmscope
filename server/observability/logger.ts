import crypto from 'node:crypto';
import type {
  Environment,
  LogEntry,
  LogLevel,
  ProviderId,
  TelemetryDeliveryStats,
  TelemetrySource,
} from '../../src/types/telemetry.js';
import { redactText, sanitizeAttributes, validateServiceUrl } from '../security/redactor.js';

const rawLokiUrl = process.env.LOKI_URL?.trim() || null;
const validatedLoki = validateServiceUrl(rawLokiUrl || undefined);
const lokiUrl = validatedLoki.valid && validatedLoki.normalized ? validatedLoki.normalized : null;

const lokiStats: TelemetryDeliveryStats = {
  exportedCount: 0,
  failedCount: 0,
  lastError: null,
  lastSuccessAt: null,
};

export function isLokiConfigured(): boolean {
  return Boolean(lokiUrl);
}

export function getLokiDeliveryStats(): TelemetryDeliveryStats {
  return { ...lokiStats };
}

export interface CreateLogParams {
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
  redactSensitiveLogs: boolean;
  timestamp?: string;
}

export function createStructuredLog(params: CreateLogParams): LogEntry {
  const msgRedaction = redactText(params.message, params.redactSensitiveLogs);
  const attrRedaction = sanitizeAttributes(params.attributes || {}, params.redactSensitiveLogs);
  const redactedFields = Array.from(
    new Set([...msgRedaction.redactedFields, ...attrRedaction.redactedFields])
  );

  const entry: LogEntry = {
    id: `log_${crypto.randomBytes(5).toString('hex')}`,
    timestamp: params.timestamp || new Date().toISOString(),
    level: params.level,
    service: params.service,
    provider: params.provider,
    model: params.model,
    environment: params.environment,
    requestId: params.requestId,
    traceId: params.traceId,
    message: msgRedaction.sanitized,
    redactedFields,
    attributes: attrRedaction.attributes,
    source: params.source,
  };

  if (lokiUrl) {
    pushLogToLoki(entry).catch((err) => {
      lokiStats.failedCount += 1;
      lokiStats.lastError = redactText(
        err instanceof Error ? err.message : String(err),
        true
      ).sanitized;
    });
  }

  return entry;
}

async function pushLogToLoki(entry: LogEntry): Promise<void> {
  if (!lokiUrl) return;
  const endpoint = `${lokiUrl}/loki/api/v1/push`;
  const tsNano = (BigInt(new Date(entry.timestamp).getTime()) * 1_000_000n).toString();
  const payload = {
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
            tsNano,
            JSON.stringify({
              message: entry.message,
              model: entry.model,
              request_id: entry.requestId,
              trace_id: entry.traceId,
              attributes: entry.attributes,
            }),
          ],
        ],
      },
    ],
  };

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(2000),
  });

  if (res.ok) {
    lokiStats.exportedCount += 1;
    lokiStats.lastSuccessAt = new Date().toISOString();
  } else {
    lokiStats.failedCount += 1;
    lokiStats.lastError = `Loki push failed with HTTP ${res.status}`;
  }
}
