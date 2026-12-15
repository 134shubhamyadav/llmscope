/**
 * Safe redaction & input validation utilities.
 * Ensures API keys, Bearer tokens, Authorization headers, and passwords
 * are scrubbed before entering logs, traces, or API responses.
 */

const SECRET_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'openai_api_key', regex: /\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/g },
  { label: 'anthropic_api_key', regex: /\bsk-ant-[A-Za-z0-9_-]{16,}\b/g },
  { label: 'google_api_key', regex: /\bAIza[0-9A-Za-z_-]{20,}\b/g },
  { label: 'bearer_token', regex: /(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/gi },
  { label: 'authorization_header', regex: /(authorization["']?\s*[:=]\s*["']?)([^"'\s,;]+)/gi },
  { label: 'api_key_param', regex: /((?:api[_-]?key|x-api-key|secret|token|password|passwd)["']?\s*[:=]\s*["']?)([^"'\s,;]+)/gi },
];

export interface RedactionResult {
  sanitized: string;
  redactedFields: string[];
}

export function redactSensitiveText(input: string, enabled = true): RedactionResult {
  if (!enabled || !input) {
    return { sanitized: input, redactedFields: [] };
  }

  let sanitized = input;
  const matched = new Set<string>();

  for (const rule of SECRET_PATTERNS) {
    rule.regex.lastIndex = 0;
    if (rule.regex.test(sanitized)) {
      matched.add(rule.label);
      rule.regex.lastIndex = 0;
      sanitized = sanitized.replace(rule.regex, (...args) => {
        // Keep header prefix if capturing group 1 exists
        if (args.length >= 4 && typeof args[1] === 'string' && typeof args[2] === 'string') {
          return `${args[1]}[REDACTED]`;
        }
        return '[REDACTED]';
      });
    }
  }

  return {
    sanitized,
    redactedFields: Array.from(matched),
  };
}

export function summarizePrompt(prompt: string, logPromptsEnabled: boolean): string {
  const { sanitized } = redactSensitiveText(prompt.trim(), true);
  if (!logPromptsEnabled) {
    return `[Prompt content omitted by privacy policy — ${sanitized.length} chars]`;
  }
  return sanitized.length > 140 ? `${sanitized.slice(0, 140)}…` : sanitized;
}

export function isNonEmptyString(val: unknown, maxLen = 4000): val is string {
  return typeof val === 'string' && val.trim().length > 0 && val.length <= maxLen;
}

export function isPositiveNumber(val: unknown, max = 1_000_000): val is number {
  return typeof val === 'number' && Number.isFinite(val) && val >= 0 && val <= max;
}
