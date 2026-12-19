/**
 * Security Redactor & URL Safety Utilities
 * Strips API keys, Bearer tokens, Authorization headers, JWTs, and sensitive credentials
 * before any log entry, error string, or telemetry attribute is persisted or exported.
 */

export interface RedactionResult {
  sanitized: string;
  redactedFields: string[];
}

const SECRET_PATTERNS: Array<{ name: string; regex: RegExp; replacement: string }> = [
  {
    name: 'openrouter_api_key',
    regex: /sk-or-v1-[A-Za-z0-9_-]{16,}/g,
    replacement: '[REDACTED_OPENROUTER_KEY]',
  },
  {
    name: 'groq_api_key',
    regex: /gsk_[A-Za-z0-9_-]{16,}/g,
    replacement: '[REDACTED_GROQ_KEY]',
  },
  {
    name: 'anthropic_api_key',
    regex: /sk-ant-[A-Za-z0-9_-]{16,}/g,
    replacement: '[REDACTED_API_KEY]',
  },
  {
    name: 'openai_api_key',
    regex: /sk-(?:proj-)?[A-Za-z0-9_-]{16,}/g,
    replacement: '[REDACTED_OPENAI_KEY]',
  },
  {
    name: 'bearer_token',
    regex: /Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi,
    replacement: 'Bearer [REDACTED]',
  },
  {
    name: 'jwt_token',
    regex: /eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
    replacement: '[REDACTED_JWT]',
  },
  {
    name: 'authorization_header',
    regex: /(authorization|x-api-key|api[-_]?key|secret|password|token)\s*[:=]\s*["']?([^\s"',;}{]+)["']?/gi,
    replacement: '$1=[REDACTED]',
  },
  {
    name: 'email_pii',
    regex: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
    replacement: '[REDACTED_EMAIL]',
  },
  {
    name: 'indian_pan_id',
    regex: /\b[A-Z]{5}\d{4}[A-Z]\b/g,
    replacement: '[REDACTED_PAN]',
  },
  {
    name: 'phone_number',
    regex: /(?<![A-Za-z0-9])(?:\+91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}(?![A-Za-z0-9])/g,
    replacement: '[REDACTED_PHONE]',
  },
  {
    name: 'url_userinfo',
    regex: /(https?:\/\/)([^:@/\s]+):([^@/\s]+)@/gi,
    replacement: '$1[REDACTED]:[REDACTED]@',
  },
];

export function redactText(input: string, enabled = true): RedactionResult {
  if (!enabled || !input) {
    return { sanitized: input || '', redactedFields: [] };
  }

  let sanitized = input;
  const redactedSet = new Set<string>();

  for (const pattern of SECRET_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(sanitized)) {
      redactedSet.add(pattern.name);
      pattern.regex.lastIndex = 0;
      sanitized = sanitized.replace(pattern.regex, pattern.replacement);
    }
  }

  return {
    sanitized,
    redactedFields: Array.from(redactedSet),
  };
}

export function sanitizeAttributes(
  attrs: Record<string, string | number | boolean>,
  enabled = true
): { attributes: Record<string, string | number | boolean>; redactedFields: string[] } {
  const result: Record<string, string | number | boolean> = {};
  const redactedSet = new Set<string>();

  for (const [key, value] of Object.entries(attrs)) {
    const lowerKey = key.toLowerCase();
    if (
      enabled &&
      (lowerKey.includes('key') ||
        lowerKey.includes('secret') ||
        lowerKey.includes('token') ||
        lowerKey.includes('auth') ||
        lowerKey.includes('password') ||
        lowerKey.includes('cookie')) &&
      !lowerKey.includes('tokens') &&
      !lowerKey.includes('token_count') &&
      !lowerKey.includes('token_rate') &&
      !lowerKey.includes('usage')
    ) {
      result[key] = '[REDACTED]';
      redactedSet.add(key);
    } else if (typeof value === 'string') {
      const r = redactText(value, enabled);
      result[key] = r.sanitized;
      for (const f of r.redactedFields) redactedSet.add(f);
    } else {
      result[key] = value;
    }
  }

  return {
    attributes: result,
    redactedFields: Array.from(redactedSet),
  };
}

export function summarizePromptSafe(prompt: string, logPromptsEnabled: boolean): string {
  const { sanitized } = redactText(prompt, true);
  if (!logPromptsEnabled) {
    return `[Prompt content redacted by policy · ${prompt.length} chars]`;
  }
  const trimmed = sanitized.trim().replace(/\s+/g, ' ');
  return trimmed.length > 140 ? `${trimmed.slice(0, 140)}…` : trimmed;
}

/**
 * Validates configured service URLs (Ollama, OTLP, Loki) to ensure only http/https
 * schemes are used and blocks cloud metadata IP ranges (169.254.169.254 / metadata.google.internal).
 */
export function validateServiceUrl(rawUrl: string | undefined): { valid: boolean; normalized?: string; reason?: string } {
  if (!rawUrl || !rawUrl.trim()) {
    return { valid: false, reason: 'URL is empty' };
  }
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { valid: false, reason: `Unsupported protocol: ${parsed.protocol}` };
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === '169.254.169.254' ||
      host === 'metadata.google.internal' ||
      host === 'metadata' ||
      host.startsWith('169.254.')
    ) {
      return { valid: false, reason: 'Cloud metadata addresses are blocked' };
    }
    return { valid: true, normalized: parsed.toString().replace(/\/$/, '') };
  } catch {
    return { valid: false, reason: 'Malformed URL' };
  }
}
