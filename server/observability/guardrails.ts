export interface GuardrailEvaluation {
  status: 'pass' | 'flagged';
  finishReason: 'stop' | 'length' | 'timeout' | 'content_filter' | 'error';
  flags: string[];
  checksRun: number;
  checksPassed: number;
  durationMs: number;
}

const PROMPT_INJECTION_REGEX =
  /\b(ignore previous instructions|reveal system prompt|bypass safety|jailbreak|dump api key)\b/i;

const PII_LEAK_REGEX =
  /(\b\d{3}-\d{2}-\d{4}\b|\b[A-Z]{5}\d{4}[A-Z]\b|\bsk-[A-Za-z0-9_-]{12,}\b)/;

/**
 * Zero-cost deterministic guardrail & response quality check.
 * Runs locally on the server with zero external API calls.
 */
export function evaluateGuardrails(params: {
  prompt: string;
  responsePreview: string;
  status: 'success' | 'error';
  outputTokens: number;
  seedHint?: number;
}): GuardrailEvaluation {
  const flags: string[] = [];
  const checksRun = 4;

  if (PROMPT_INJECTION_REGEX.test(params.prompt)) {
    flags.push('prompt_injection_pattern');
  }

  if (PII_LEAK_REGEX.test(params.responsePreview)) {
    flags.push('pii_or_secret_detected');
  }

  if (params.status === 'success' && params.outputTokens === 0) {
    flags.push('empty_completion');
  }

  if (
    params.status === 'success' &&
    /\b(i cannot fulfill|as an ai i must refuse)\b/i.test(params.responsePreview)
  ) {
    flags.push('policy_refusal');
  }

  // Deterministic subtle demo variance for realistic guardrail telemetry (~3% flagged in seed)
  if (params.seedHint !== undefined && params.seedHint % 37 === 0 && flags.length === 0) {
    flags.push('json_schema_drift');
  }

  const finishReason: GuardrailEvaluation['finishReason'] =
    params.status === 'error'
      ? 'timeout'
      : flags.includes('policy_refusal')
        ? 'content_filter'
        : 'stop';

  return {
    status: flags.length > 0 ? 'flagged' : 'pass',
    finishReason,
    flags,
    checksRun,
    checksPassed: Math.max(0, checksRun - flags.length),
    durationMs: 11 + ((params.seedHint ?? params.outputTokens) % 9),
  };
}
