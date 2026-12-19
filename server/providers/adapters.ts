import type {
  DiscoveredModel,
  ProviderConfig,
  ProviderId,
  TokenUsageSource,
} from '../../src/types/telemetry.js';
import { redactText, validateServiceUrl } from '../security/redactor.js';

export interface ProviderTestResult {
  provider: ProviderId;
  ok: boolean;
  status: ProviderConfig['connectionStatus'];
  latencyMs: number;
  message: string;
  availableModels?: string[];
}

export interface InferenceRequestOptions {
  provider: ProviderId;
  model: string;
  prompt: string;
  systemPrompt?: string;
  demoMode: boolean;
  maxTokens?: number;
  temperature?: number;
  timeoutMs?: number;
  maxRetries?: number;
}

export interface InferenceResult {
  provider: ProviderId;
  model: string;
  status: 'success' | 'error';
  httpStatus: number;
  latencyMs: number;
  ttftMs: number;
  inputTokens: number;
  outputTokens: number;
  usageSource: TokenUsageSource;
  retryCount: number;
  streaming: boolean;
  responseText: string;
  errorType: string | null;
  errorMessage: string | null;
  source: 'demo' | 'live';
  rateLimited?: boolean;
  timedOut?: boolean;
}

export interface StreamCallbacks {
  onChunk: (delta: string) => void;
}

const DEFAULT_TIMEOUTS_MS: Record<ProviderId, number> = {
  openai: 25_000,
  groq: 15_000,
  openrouter: 30_000,
  ollama: 45_000,
};

function getEnvTrimmed(name: string): string {
  return (process.env[name] || '').trim();
}

export function getOllamaBaseUrl(): string | null {
  const raw = getEnvTrimmed('OLLAMA_BASE_URL');
  if (!raw) return null;
  const check = validateServiceUrl(raw);
  return check.valid && check.normalized ? check.normalized : null;
}

export function isProviderConfigured(provider: ProviderId): boolean {
  if (provider === 'openai') return Boolean(getEnvTrimmed('OPENAI_API_KEY'));
  if (provider === 'groq') return Boolean(getEnvTrimmed('GROQ_API_KEY'));
  if (provider === 'openrouter') return Boolean(getEnvTrimmed('OPENROUTER_API_KEY'));
  if (provider === 'ollama') return Boolean(getOllamaBaseUrl());
  return false;
}

export function getConfiguredLiveProviders(): ProviderId[] {
  const all: ProviderId[] = ['openai', 'groq', 'openrouter', 'ollama'];
  return all.filter((p) => isProviderConfigured(p));
}

export function estimateTokenCount(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return Math.max(1, Math.ceil(trimmed.length / 4));
}

function getProviderEndpointInfo(provider: ProviderId): {
  baseUrl: string;
  chatUrl: string;
  modelsUrl: string;
  headers: Record<string, string>;
  envVarName: string;
} {
  if (provider === 'openai') {
    const key = getEnvTrimmed('OPENAI_API_KEY');
    return {
      baseUrl: 'https://api.openai.com/v1',
      chatUrl: 'https://api.openai.com/v1/chat/completions',
      modelsUrl: 'https://api.openai.com/v1/models',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      envVarName: 'OPENAI_API_KEY',
    };
  }
  if (provider === 'groq') {
    const key = getEnvTrimmed('GROQ_API_KEY');
    return {
      baseUrl: 'https://api.groq.com/openai/v1',
      chatUrl: 'https://api.groq.com/openai/v1/chat/completions',
      modelsUrl: 'https://api.groq.com/openai/v1/models',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
      },
      envVarName: 'GROQ_API_KEY',
    };
  }
  if (provider === 'openrouter') {
    const key = getEnvTrimmed('OPENROUTER_API_KEY');
    const appUrl = getEnvTrimmed('APP_URL') || 'http://localhost:3000';
    return {
      baseUrl: 'https://openrouter.ai/api/v1',
      chatUrl: 'https://openrouter.ai/api/v1/chat/completions',
      modelsUrl: 'https://openrouter.ai/api/v1/models',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'HTTP-Referer': appUrl,
        'X-Title': 'LLMScope Observability Platform',
      },
      envVarName: 'OPENROUTER_API_KEY',
    };
  }
  const baseUrl = getOllamaBaseUrl() || 'http://localhost:11434';
  return {
    baseUrl,
    chatUrl: `${baseUrl}/api/chat`,
    modelsUrl: `${baseUrl}/api/tags`,
    headers: { 'Content-Type': 'application/json' },
    envVarName: 'OLLAMA_BASE_URL',
  };
}

export function buildDefaultProviders(demoMode: boolean): ProviderConfig[] {
  const openaiConfigured = isProviderConfigured('openai');
  const groqConfigured = isProviderConfigured('groq');
  const openrouterConfigured = isProviderConfigured('openrouter');
  const ollamaUrl = getOllamaBaseUrl();
  const ollamaConfigured = Boolean(ollamaUrl);

  const statusFor = (configured: boolean): ProviderConfig['connectionStatus'] => {
    if (configured) return 'connected';
    return demoMode ? 'demo_simulated' : 'unconfigured';
  };

  return [
    {
      id: 'openai',
      name: 'OpenAI',
      category: 'cloud',
      enabled: true,
      envVarName: 'OPENAI_API_KEY',
      credentialsConfigured: openaiConfigured,
      connectionStatus: statusFor(openaiConfigured),
      endpointSummary: 'https://api.openai.com/v1/chat/completions',
      lastTestedAt: null,
      lastTestMessage: openaiConfigured
        ? 'OPENAI_API_KEY detected on server; ready for live requests'
        : demoMode
          ? 'Demo Mode active (set OPENAI_API_KEY on server for live inference)'
          : 'Unconfigured — set OPENAI_API_KEY in server environment',
      models: [
        {
          id: 'gpt-4o',
          name: 'gpt-4o',
          provider: 'openai',
          enabled: true,
          isDefault: false,
          contextWindow: 128000,
          description: 'Flagship multimodal reasoning model for complex workflows',
        },
        {
          id: 'gpt-4o-mini',
          name: 'gpt-4o-mini',
          provider: 'openai',
          enabled: true,
          isDefault: true,
          contextWindow: 128000,
          description: 'Fast, cost-efficient model for high-throughput production routes',
        },
      ],
    },
    {
      id: 'groq',
      name: 'Groq',
      category: 'cloud',
      enabled: true,
      envVarName: 'GROQ_API_KEY',
      credentialsConfigured: groqConfigured,
      connectionStatus: statusFor(groqConfigured),
      endpointSummary: 'https://api.groq.com/openai/v1/chat/completions',
      lastTestedAt: null,
      lastTestMessage: groqConfigured
        ? 'GROQ_API_KEY detected on server; ready for low-latency LPU inference'
        : demoMode
          ? 'Demo Mode active (set GROQ_API_KEY on server for live LPU inference)'
          : 'Unconfigured — set GROQ_API_KEY in server environment',
      models: [
        {
          id: 'llama-3.3-70b-versatile',
          name: 'llama-3.3-70b-versatile',
          provider: 'groq',
          enabled: true,
          isDefault: true,
          contextWindow: 128000,
          description: 'High-speed Llama 3.3 70B inference on Groq LPU hardware',
        },
        {
          id: 'llama-3.1-8b-instant',
          name: 'llama-3.1-8b-instant',
          provider: 'groq',
          enabled: true,
          isDefault: false,
          contextWindow: 128000,
          description: 'Ultra-low-latency 8B model for instant classification and routing',
        },
      ],
    },
    {
      id: 'openrouter',
      name: 'OpenRouter',
      category: 'cloud',
      enabled: true,
      envVarName: 'OPENROUTER_API_KEY',
      credentialsConfigured: openrouterConfigured,
      connectionStatus: statusFor(openrouterConfigured),
      endpointSummary: 'https://openrouter.ai/api/v1/chat/completions',
      lastTestedAt: null,
      lastTestMessage: openrouterConfigured
        ? 'OPENROUTER_API_KEY detected on server; multi-model gateway ready'
        : demoMode
          ? 'Demo Mode active (set OPENROUTER_API_KEY on server for live gateway calls)'
          : 'Unconfigured — set OPENROUTER_API_KEY in server environment',
      models: [
        {
          id: 'openai/gpt-4o-mini',
          name: 'openai/gpt-4o-mini',
          provider: 'openrouter',
          enabled: true,
          isDefault: true,
          contextWindow: 128000,
          description: 'OpenAI GPT-4o Mini routed through OpenRouter unified API',
        },
        {
          id: 'meta-llama/llama-3.3-70b-instruct',
          name: 'meta-llama/llama-3.3-70b-instruct',
          provider: 'openrouter',
          enabled: true,
          isDefault: false,
          contextWindow: 131072,
          description: 'Meta Llama 3.3 70B Instruct via OpenRouter serverless routing',
        },
      ],
    },
    {
      id: 'ollama',
      name: 'Ollama (Local)',
      category: 'local',
      enabled: true,
      envVarName: 'OLLAMA_BASE_URL',
      credentialsConfigured: ollamaConfigured,
      connectionStatus: statusFor(ollamaConfigured),
      endpointSummary: ollamaUrl ? `${ollamaUrl}/api/chat` : 'Not configured (set OLLAMA_BASE_URL)',
      lastTestedAt: null,
      lastTestMessage: ollamaConfigured
        ? `Local Ollama endpoint set to ${ollamaUrl}`
        : demoMode
          ? 'Demo Mode active (set OLLAMA_BASE_URL=http://localhost:11434 for live local models)'
          : 'Optional local provider — set OLLAMA_BASE_URL to enable',
      models: [
        {
          id: 'llama3.1',
          name: 'llama3.1',
          provider: 'ollama',
          enabled: true,
          isDefault: true,
          contextWindow: 128000,
          description: 'Local open-weights Llama 3.1 running on Ollama ($0 API fee)',
        },
        {
          id: 'mistral',
          name: 'mistral',
          provider: 'ollama',
          enabled: true,
          isDefault: false,
          contextWindow: 32768,
          description: 'Compact local Mistral 7B model for offline prototyping',
        },
      ],
    },
  ];
}

function classifyHttpError(status: number, provider: ProviderId, bodySnippet: string): {
  errorType: string;
  errorMessage: string;
  retryable: boolean;
  rateLimited: boolean;
} {
  const safeBody = redactText(bodySnippet || '', true).sanitized.slice(0, 220);
  if (status === 401 || status === 403) {
    return {
      errorType: 'auth_error',
      errorMessage: `${provider.toUpperCase()} authentication failed (HTTP ${status}). Verify server API key permissions.`,
      retryable: false,
      rateLimited: false,
    };
  }
  if (status === 429) {
    return {
      errorType: 'rate_limit',
      errorMessage: `${provider.toUpperCase()} rate limit exceeded (HTTP 429). ${safeBody || 'Retry after cooldown.'}`,
      retryable: true,
      rateLimited: true,
    };
  }
  if (status === 408 || status === 504) {
    return {
      errorType: 'provider_timeout',
      errorMessage: `${provider.toUpperCase()} upstream timeout (HTTP ${status}).`,
      retryable: true,
      rateLimited: false,
    };
  }
  if (status >= 500) {
    return {
      errorType: 'provider_http_error',
      errorMessage: `${provider.toUpperCase()} upstream server error (HTTP ${status}). ${safeBody}`,
      retryable: true,
      rateLimited: false,
    };
  }
  return {
    errorType: 'provider_http_error',
    errorMessage: `${provider.toUpperCase()} rejected request (HTTP ${status}). ${safeBody}`,
    retryable: false,
    rateLimited: false,
  };
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function testProviderConnection(provider: ProviderId): Promise<ProviderTestResult> {
  const started = Date.now();
  const info = getProviderEndpointInfo(provider);

  if (!isProviderConfigured(provider)) {
    return {
      provider,
      ok: false,
      status: 'unconfigured',
      latencyMs: Date.now() - started,
      message: `${info.envVarName} is not configured in the server environment.`,
    };
  }

  try {
    const res = await fetch(info.modelsUrl, {
      method: 'GET',
      headers: info.headers,
      signal: AbortSignal.timeout(7_000),
    });
    const latencyMs = Math.max(1, Date.now() - started);

    if (res.ok) {
      let availableModels: string[] = [];
      try {
        const json = (await res.json()) as {
          data?: Array<{ id?: string }>;
          models?: Array<{ name?: string }>;
        };
        if (Array.isArray(json.data)) {
          availableModels = json.data
            .map((m) => m.id)
            .filter((id): id is string => Boolean(id))
            .slice(0, 25);
        } else if (Array.isArray(json.models)) {
          availableModels = json.models
            .map((m) => m.name)
            .filter((name): name is string => Boolean(name))
            .slice(0, 25);
        }
      } catch {
        // Response was 200 OK even if JSON model list was non-standard
      }

      return {
        provider,
        ok: true,
        status: 'connected',
        latencyMs,
        message: `Connected to ${provider.toUpperCase()} (${latencyMs}ms · ${availableModels.length} models listed).`,
        availableModels,
      };
    }

    const bodyText = await res.text().catch(() => '');
    const classified = classifyHttpError(res.status, provider, bodyText);
    return {
      provider,
      ok: false,
      status: res.status === 429 || res.status >= 500 ? 'degraded' : 'error',
      latencyMs,
      message: classified.errorMessage,
    };
  } catch (err) {
    const latencyMs = Math.max(1, Date.now() - started);
    const isAbort = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    const safeMsg = redactText(err instanceof Error ? err.message : String(err), true).sanitized;
    return {
      provider,
      ok: false,
      status: 'unreachable',
      latencyMs,
      message: isAbort
        ? `${provider.toUpperCase()} health check timed out after ${latencyMs}ms.`
        : `Failed to reach ${provider.toUpperCase()}: ${safeMsg}`,
    };
  }
}

export async function discoverProviderModels(provider: ProviderId): Promise<{
  provider: ProviderId;
  configured: boolean;
  models: DiscoveredModel[];
  error?: string;
}> {
  if (!isProviderConfigured(provider)) {
    const info = getProviderEndpointInfo(provider);
    return {
      provider,
      configured: false,
      models: [],
      error: `${info.envVarName} is not configured on the server.`,
    };
  }

  const info = getProviderEndpointInfo(provider);
  try {
    const res = await fetch(info.modelsUrl, {
      method: 'GET',
      headers: info.headers,
      signal: AbortSignal.timeout(10_000),
    });

    if (!res.ok) {
      const bodyText = await res.text().catch(() => '');
      const classified = classifyHttpError(res.status, provider, bodyText);
      return {
        provider,
        configured: true,
        models: [],
        error: classified.errorMessage,
      };
    }

    const json = (await res.json()) as {
      data?: Array<{ id?: string; name?: string; context_length?: number; owned_by?: string }>;
      models?: Array<{ name?: string; model?: string }>;
    };

    if (provider === 'ollama' && Array.isArray(json.models)) {
      const models: DiscoveredModel[] = json.models
        .filter((m) => m.name || m.model)
        .map((m) => ({
          id: m.name || m.model || 'unknown',
          name: m.name || m.model || 'unknown',
          provider: 'ollama',
          ownedBy: 'local',
        }));
      return { provider, configured: true, models };
    }

    const list = Array.isArray(json.data) ? json.data : [];
    const models: DiscoveredModel[] = list
      .filter((m) => typeof m.id === 'string' && m.id.length > 0)
      .slice(0, 60)
      .map((m) => ({
        id: m.id!,
        name: m.name || m.id!,
        provider,
        contextWindow: typeof m.context_length === 'number' ? m.context_length : undefined,
        ownedBy: m.owned_by,
      }));

    return { provider, configured: true, models };
  } catch (err) {
    return {
      provider,
      configured: true,
      models: [],
      error: redactText(err instanceof Error ? err.message : String(err), true).sanitized,
    };
  }
}

export function simulateModelInference(
  provider: ProviderId,
  model: string,
  prompt: string
): InferenceResult {
  const inputTokens = Math.max(12, estimateTokenCount(prompt) + 18);

  const profiles: Record<
    string,
    { baseLatency: number; ttftRatio: number; outTokens: number; summaryPrefix: string }
  > = {
    'gpt-4o': {
      baseLatency: 1240,
      ttftRatio: 0.3,
      outTokens: 176,
      summaryPrefix: '[DEMO SIMULATED · OpenAI gpt-4o]',
    },
    'gpt-4o-mini': {
      baseLatency: 540,
      ttftRatio: 0.28,
      outTokens: 138,
      summaryPrefix: '[DEMO SIMULATED · OpenAI gpt-4o-mini]',
    },
    'llama-3.3-70b-versatile': {
      baseLatency: 310,
      ttftRatio: 0.24,
      outTokens: 192,
      summaryPrefix: '[DEMO SIMULATED · Groq llama-3.3-70b-versatile]',
    },
    'llama-3.1-8b-instant': {
      baseLatency: 175,
      ttftRatio: 0.22,
      outTokens: 126,
      summaryPrefix: '[DEMO SIMULATED · Groq llama-3.1-8b-instant]',
    },
    'openai/gpt-4o-mini': {
      baseLatency: 780,
      ttftRatio: 0.34,
      outTokens: 148,
      summaryPrefix: '[DEMO SIMULATED · OpenRouter openai/gpt-4o-mini]',
    },
    'meta-llama/llama-3.3-70b-instruct': {
      baseLatency: 960,
      ttftRatio: 0.33,
      outTokens: 184,
      summaryPrefix: '[DEMO SIMULATED · OpenRouter llama-3.3-70b-instruct]',
    },
    llama3_1: {
      baseLatency: 690,
      ttftRatio: 0.22,
      outTokens: 152,
      summaryPrefix: '[DEMO SIMULATED · Ollama llama3.1]',
    },
    'llama3.1': {
      baseLatency: 690,
      ttftRatio: 0.22,
      outTokens: 152,
      summaryPrefix: '[DEMO SIMULATED · Ollama llama3.1]',
    },
    mistral: {
      baseLatency: 580,
      ttftRatio: 0.25,
      outTokens: 134,
      summaryPrefix: '[DEMO SIMULATED · Ollama mistral]',
    },
  };

  const p = profiles[model] || {
    baseLatency: 820,
    ttftRatio: 0.3,
    outTokens: 140,
    summaryPrefix: `[DEMO SIMULATED · ${provider}/${model}]`,
  };

  const jitter = Math.round((Math.random() - 0.5) * 140);
  const latencyMs = Math.max(95, p.baseLatency + jitter);
  const ttftMs = Math.max(35, Math.round(latencyMs * p.ttftRatio));
  const outputTokens = Math.max(40, p.outTokens + Math.round((Math.random() - 0.5) * 30));

  const topic = prompt.trim().slice(0, 96);
  const responseText = `${p.summaryPrefix} Deterministic demo response for "${topic}${
    prompt.trim().length > 96 ? '…' : ''
  }". Synthetic demo telemetry only — disable Demo Mode and configure server API keys (${getProviderEndpointInfo(provider).envVarName}) for live inference.`;

  return {
    provider,
    model,
    status: 'success',
    httpStatus: 200,
    latencyMs,
    ttftMs,
    inputTokens,
    outputTokens,
    usageSource: 'estimated',
    retryCount: 0,
    streaming: false,
    responseText,
    errorType: null,
    errorMessage: null,
    source: 'demo',
  };
}

/**
 * Executes model inference.
 * STRICT RULE: Never silently fall back to simulated responses when demoMode is false.
 * If demoMode is false and credentials are missing or the upstream call fails,
 * returns an explicit, structured error result.
 */
export async function runModelInference(options: InferenceRequestOptions): Promise<InferenceResult> {
  const {
    provider,
    model,
    prompt,
    systemPrompt,
    demoMode,
    maxTokens = 512,
    temperature = 0.3,
  } = options;

  const configured = isProviderConfigured(provider);

  if (demoMode && !configured) {
    return simulateModelInference(provider, model, prompt);
  }

  const info = getProviderEndpointInfo(provider);
  if (!configured) {
    return {
      provider,
      model,
      status: 'error',
      httpStatus: 503,
      latencyMs: 1,
      ttftMs: 0,
      inputTokens: estimateTokenCount(prompt),
      outputTokens: 0,
      usageSource: 'estimated',
      retryCount: 0,
      streaming: false,
      responseText: '',
      errorType: 'unconfigured',
      errorMessage: `${provider.toUpperCase()} is not configured. Set ${info.envVarName} in the server environment or enable Demo Mode.`,
      source: 'live',
    };
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUTS_MS[provider];
  const maxRetries = Math.min(2, Math.max(0, options.maxRetries ?? 2));
  const started = Date.now();
  let attempt = 0;
  let lastError: InferenceResult | null = null;

  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (systemPrompt && systemPrompt.trim()) {
    messages.push({ role: 'system', content: systemPrompt.trim() });
  }
  messages.push({ role: 'user', content: prompt });

  while (attempt <= maxRetries) {
    const attemptStart = Date.now();
    try {
      const payload =
        provider === 'ollama'
          ? {
              model,
              messages,
              stream: false,
              options: { temperature, num_predict: maxTokens },
            }
          : {
              model,
              messages,
              max_tokens: maxTokens,
              temperature,
              stream: false,
            };

      const res = await fetch(info.chatUrl, {
        method: 'POST',
        headers: info.headers,
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });

      const elapsedMs = Math.max(1, Date.now() - started);

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        const classified = classifyHttpError(res.status, provider, bodyText);
        lastError = {
          provider,
          model,
          status: 'error',
          httpStatus: res.status,
          latencyMs: elapsedMs,
          ttftMs: Math.max(1, Date.now() - attemptStart),
          inputTokens: estimateTokenCount(prompt),
          outputTokens: 0,
          usageSource: 'estimated',
          retryCount: attempt,
          streaming: false,
          responseText: '',
          errorType: classified.errorType,
          errorMessage: classified.errorMessage,
          source: 'live',
          rateLimited: classified.rateLimited,
          timedOut: res.status === 408 || res.status === 504,
        };

        if (classified.retryable && attempt < maxRetries) {
          attempt += 1;
          await sleep(250 * Math.pow(2, attempt - 1));
          continue;
        }
        return lastError;
      }

      let data: Record<string, unknown>;
      try {
        data = (await res.json()) as Record<string, unknown>;
      } catch {
        return {
          provider,
          model,
          status: 'error',
          httpStatus: 502,
          latencyMs: elapsedMs,
          ttftMs: elapsedMs,
          inputTokens: estimateTokenCount(prompt),
          outputTokens: 0,
          usageSource: 'estimated',
          retryCount: attempt,
          streaming: false,
          responseText: '',
          errorType: 'malformed_response',
          errorMessage: `${provider.toUpperCase()} returned malformed non-JSON payload.`,
          source: 'live',
        };
      }

      if (provider === 'ollama') {
        const messageObj = data.message as { content?: string } | undefined;
        const text =
          (typeof messageObj?.content === 'string' ? messageObj.content : '') ||
          (typeof data.response === 'string' ? data.response : '');
        const hasReportedIn = typeof data.prompt_eval_count === 'number';
        const hasReportedOut = typeof data.eval_count === 'number';
        const usageSource: TokenUsageSource =
          hasReportedIn && hasReportedOut ? 'reported' : 'estimated';
        const inputTokens = hasReportedIn
          ? (data.prompt_eval_count as number)
          : estimateTokenCount(prompt);
        const outputTokens = hasReportedOut
          ? (data.eval_count as number)
          : estimateTokenCount(text);

        return {
          provider,
          model,
          status: 'success',
          httpStatus: 200,
          latencyMs: elapsedMs,
          ttftMs: Math.max(20, Math.round(elapsedMs * 0.25)),
          inputTokens,
          outputTokens,
          usageSource,
          retryCount: attempt,
          streaming: false,
          responseText: text,
          errorType: null,
          errorMessage: null,
          source: 'live',
        };
      }

      // OpenAI-compatible schema (OpenAI, Groq, OpenRouter)
      const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
      const text = choices?.[0]?.message?.content;
      if (typeof text !== 'string') {
        return {
          provider,
          model,
          status: 'error',
          httpStatus: 502,
          latencyMs: elapsedMs,
          ttftMs: elapsedMs,
          inputTokens: estimateTokenCount(prompt),
          outputTokens: 0,
          usageSource: 'estimated',
          retryCount: attempt,
          streaming: false,
          responseText: '',
          errorType: 'malformed_response',
          errorMessage: `${provider.toUpperCase()} response missing choices[0].message.content.`,
          source: 'live',
        };
      }

      const usage = data.usage as
        | { prompt_tokens?: number; completion_tokens?: number }
        | undefined;
      const hasReported =
        typeof usage?.prompt_tokens === 'number' && typeof usage?.completion_tokens === 'number';

      return {
        provider,
        model,
        status: 'success',
        httpStatus: 200,
        latencyMs: elapsedMs,
        ttftMs: Math.max(25, Math.round(elapsedMs * 0.3)),
        inputTokens: hasReported ? usage!.prompt_tokens! : estimateTokenCount(prompt),
        outputTokens: hasReported ? usage!.completion_tokens! : estimateTokenCount(text),
        usageSource: hasReported ? 'reported' : 'estimated',
        retryCount: attempt,
        streaming: false,
        responseText: text,
        errorType: null,
        errorMessage: null,
        source: 'live',
      };
    } catch (err) {
      const elapsedMs = Math.max(1, Date.now() - started);
      const isTimeout =
        err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      const safeMsg = redactText(err instanceof Error ? err.message : String(err), true).sanitized;

      lastError = {
        provider,
        model,
        status: 'error',
        httpStatus: isTimeout ? 504 : 502,
        latencyMs: elapsedMs,
        ttftMs: elapsedMs,
        inputTokens: estimateTokenCount(prompt),
        outputTokens: 0,
        usageSource: 'estimated',
        retryCount: attempt,
        streaming: false,
        responseText: '',
        errorType: isTimeout ? 'provider_timeout' : 'network_error',
        errorMessage: isTimeout
          ? `${provider.toUpperCase()} request timed out after ${timeoutMs}ms.`
          : `${provider.toUpperCase()} network error: ${safeMsg}`,
        source: 'live',
        timedOut: isTimeout,
      };

      if (attempt < maxRetries) {
        attempt += 1;
        await sleep(250 * Math.pow(2, attempt - 1));
        continue;
      }
      return lastError;
    }
  }

  return (
    lastError || {
      provider,
      model,
      status: 'error',
      httpStatus: 500,
      latencyMs: Math.max(1, Date.now() - started),
      ttftMs: 0,
      inputTokens: estimateTokenCount(prompt),
      outputTokens: 0,
      usageSource: 'estimated',
      retryCount: attempt,
      streaming: false,
      responseText: '',
      errorType: 'unknown_error',
      errorMessage: 'Unexpected provider execution termination.',
      source: 'live',
    }
  );
}

/**
 * Executes streaming inference (real SSE for OpenAI/Groq/OpenRouter, NDJSON for Ollama)
 * measuring real TTFT when the first token chunk arrives.
 * In Demo Mode when unconfigured, streams the simulated response word-by-word transparently.
 */
export async function runStreamingInference(
  options: InferenceRequestOptions,
  callbacks: StreamCallbacks
): Promise<InferenceResult> {
  const {
    provider,
    model,
    prompt,
    systemPrompt,
    demoMode,
    maxTokens = 512,
    temperature = 0.3,
  } = options;

  const configured = isProviderConfigured(provider);
  const info = getProviderEndpointInfo(provider);

  if (demoMode && !configured) {
    const started = Date.now();
    const sim = simulateModelInference(provider, model, prompt);
    const words = sim.responseText.split(' ');
    let ttftMs = 0;
    for (let i = 0; i < words.length; i++) {
      await sleep(18);
      if (i === 0) ttftMs = Math.max(15, Date.now() - started);
      callbacks.onChunk((i === 0 ? '' : ' ') + words[i]);
    }
    return {
      ...sim,
      streaming: true,
      ttftMs,
      latencyMs: Math.max(ttftMs + 10, Date.now() - started),
    };
  }

  if (!configured) {
    return {
      provider,
      model,
      status: 'error',
      httpStatus: 503,
      latencyMs: 1,
      ttftMs: 0,
      inputTokens: estimateTokenCount(prompt),
      outputTokens: 0,
      usageSource: 'estimated',
      retryCount: 0,
      streaming: true,
      responseText: '',
      errorType: 'unconfigured',
      errorMessage: `${provider.toUpperCase()} is not configured. Set ${info.envVarName} in the server environment or enable Demo Mode.`,
      source: 'live',
    };
  }

  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUTS_MS[provider];
  const started = Date.now();
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (systemPrompt && systemPrompt.trim()) {
    messages.push({ role: 'system', content: systemPrompt.trim() });
  }
  messages.push({ role: 'user', content: prompt });

  try {
    const payload =
      provider === 'ollama'
        ? {
            model,
            messages,
            stream: true,
            options: { temperature, num_predict: maxTokens },
          }
        : {
            model,
            messages,
            max_tokens: maxTokens,
            temperature,
            stream: true,
            ...(provider === 'openai' ? { stream_options: { include_usage: true } } : {}),
          };

    const res = await fetch(info.chatUrl, {
      method: 'POST',
      headers: info.headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok || !res.body) {
      const bodyText = await res.text().catch(() => '');
      const classified = classifyHttpError(res.status || 502, provider, bodyText);
      return {
        provider,
        model,
        status: 'error',
        httpStatus: res.status || 502,
        latencyMs: Math.max(1, Date.now() - started),
        ttftMs: Math.max(1, Date.now() - started),
        inputTokens: estimateTokenCount(prompt),
        outputTokens: 0,
        usageSource: 'estimated',
        retryCount: 0,
        streaming: true,
        responseText: '',
        errorType: classified.errorType,
        errorMessage: classified.errorMessage,
        source: 'live',
        rateLimited: classified.rateLimited,
        timedOut: res.status === 408 || res.status === 504,
      };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let fullText = '';
    let ttftMs = 0;
    let reportedIn: number | null = null;
    let reportedOut: number | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split('\n');
      buffer = lines.pop() || '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        if (provider === 'ollama') {
          try {
            const parsed = JSON.parse(line) as {
              message?: { content?: string };
              prompt_eval_count?: number;
              eval_count?: number;
            };
            const delta = parsed.message?.content || '';
            if (delta) {
              if (!ttftMs) ttftMs = Math.max(1, Date.now() - started);
              fullText += delta;
              callbacks.onChunk(delta);
            }
            if (typeof parsed.prompt_eval_count === 'number') reportedIn = parsed.prompt_eval_count;
            if (typeof parsed.eval_count === 'number') reportedOut = parsed.eval_count;
          } catch {
            // ignore incomplete JSON line
          }
          continue;
        }

        if (!line.startsWith('data:')) continue;
        const dataStr = line.slice(5).trim();
        if (dataStr === '[DONE]') continue;

        try {
          const parsed = JSON.parse(dataStr) as {
            choices?: Array<{ delta?: { content?: string } }>;
            usage?: { prompt_tokens?: number; completion_tokens?: number };
            x_groq?: { usage?: { prompt_tokens?: number; completion_tokens?: number } };
          };
          const delta = parsed.choices?.[0]?.delta?.content || '';
          if (delta) {
            if (!ttftMs) ttftMs = Math.max(1, Date.now() - started);
            fullText += delta;
            callbacks.onChunk(delta);
          }
          const u = parsed.usage || parsed.x_groq?.usage;
          if (typeof u?.prompt_tokens === 'number') reportedIn = u.prompt_tokens;
          if (typeof u?.completion_tokens === 'number') reportedOut = u.completion_tokens;
        } catch {
          // ignore keepalive comments or partial SSE chunks
        }
      }
    }

    const totalLatencyMs = Math.max(1, Date.now() - started);
    const hasReported = reportedIn !== null && reportedOut !== null;

    return {
      provider,
      model,
      status: 'success',
      httpStatus: 200,
      latencyMs: totalLatencyMs,
      ttftMs: ttftMs || totalLatencyMs,
      inputTokens: hasReported ? reportedIn! : estimateTokenCount(prompt),
      outputTokens: hasReported ? reportedOut! : estimateTokenCount(fullText),
      usageSource: hasReported ? 'reported' : 'estimated',
      retryCount: 0,
      streaming: true,
      responseText: fullText,
      errorType: null,
      errorMessage: null,
      source: 'live',
    };
  } catch (err) {
    const elapsedMs = Math.max(1, Date.now() - started);
    const isTimeout =
      err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
    return {
      provider,
      model,
      status: 'error',
      httpStatus: isTimeout ? 504 : 502,
      latencyMs: elapsedMs,
      ttftMs: elapsedMs,
      inputTokens: estimateTokenCount(prompt),
      outputTokens: 0,
      usageSource: 'estimated',
      retryCount: 0,
      streaming: true,
      responseText: '',
      errorType: isTimeout ? 'provider_timeout' : 'stream_error',
      errorMessage: isTimeout
        ? `${provider.toUpperCase()} stream timed out after ${timeoutMs}ms.`
        : redactText(err instanceof Error ? err.message : String(err), true).sanitized,
      source: 'live',
      timedOut: isTimeout,
    };
  }
}
