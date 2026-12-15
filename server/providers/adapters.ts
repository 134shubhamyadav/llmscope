import type { ProviderConfig, ProviderId, TelemetrySource } from '../../src/types/telemetry.ts';

/**
 * Optional server-side LLM Provider Adapters.
 *
 * Security boundaries:
 * - Credentials are read strictly from server-side `process.env` variables.
 * - No secret keys are ever accepted from frontend requests, stored in localStorage,
 *   or returned in HTTP responses.
 * - Ollama URL is read strictly from `process.env.OLLAMA_BASE_URL` (server-controlled)
 *   to prevent SSRF.
 */

export interface InferenceResult {
  status: 'success' | 'error';
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  responsePreview: string;
  errorType: string | null;
  errorMessage: string | null;
  source: TelemetrySource;
  httpStatus: number;
}

export function getEnvConfiguredState(provider: ProviderId): {
  envVarName: string;
  configured: boolean;
  endpointSummary: string;
} {
  if (provider === 'openai') {
    return {
      envVarName: 'OPENAI_API_KEY',
      configured: Boolean(process.env.OPENAI_API_KEY?.trim()),
      endpointSummary: 'https://api.openai.com/v1/chat/completions',
    };
  }
  if (provider === 'anthropic') {
    return {
      envVarName: 'ANTHROPIC_API_KEY',
      configured: Boolean(process.env.ANTHROPIC_API_KEY?.trim()),
      endpointSummary: 'https://api.anthropic.com/v1/messages',
    };
  }
  const ollamaUrl = process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434';
  return {
    envVarName: 'OLLAMA_BASE_URL',
    configured: Boolean(process.env.OLLAMA_BASE_URL?.trim()),
    endpointSummary: `${ollamaUrl.replace(/\/+$/, '')}/api/generate`,
  };
}

export function createInitialProviders(demoMode: boolean): ProviderConfig[] {
  const openaiEnv = getEnvConfiguredState('openai');
  const anthropicEnv = getEnvConfiguredState('anthropic');
  const ollamaEnv = getEnvConfiguredState('ollama');

  return [
    {
      id: 'openai',
      name: 'OpenAI',
      category: 'cloud',
      enabled: true,
      envVarName: openaiEnv.envVarName,
      credentialsConfigured: openaiEnv.configured,
      connectionStatus: openaiEnv.configured
        ? 'connected'
        : demoMode
          ? 'demo_simulated'
          : 'unconfigured',
      endpointSummary: openaiEnv.endpointSummary,
      lastTestedAt: null,
      lastTestMessage: openaiEnv.configured
        ? 'OPENAI_API_KEY detected on server.'
        : 'Server env OPENAI_API_KEY not set. Running in DEMO MODE.',
      models: [
        {
          id: 'gpt-4o',
          name: 'GPT-4o',
          provider: 'openai',
          enabled: true,
          isDefault: true,
          contextWindow: 128000,
          description: 'Flagship multimodal reasoning model for production workloads.',
        },
        {
          id: 'gpt-4o-mini',
          name: 'GPT-4o mini',
          provider: 'openai',
          enabled: true,
          isDefault: false,
          contextWindow: 128000,
          description: 'Low-latency, cost-efficient model for high-volume extraction and routing.',
        },
      ],
    },
    {
      id: 'anthropic',
      name: 'Anthropic',
      category: 'cloud',
      enabled: true,
      envVarName: anthropicEnv.envVarName,
      credentialsConfigured: anthropicEnv.configured,
      connectionStatus: anthropicEnv.configured
        ? 'connected'
        : demoMode
          ? 'demo_simulated'
          : 'unconfigured',
      endpointSummary: anthropicEnv.endpointSummary,
      lastTestedAt: null,
      lastTestMessage: anthropicEnv.configured
        ? 'ANTHROPIC_API_KEY detected on server.'
        : 'Server env ANTHROPIC_API_KEY not set. Running in DEMO MODE.',
      models: [
        {
          id: 'claude-3-5-sonnet',
          name: 'Claude 3.5 Sonnet',
          provider: 'anthropic',
          enabled: true,
          isDefault: true,
          contextWindow: 200000,
          description: 'Balanced reasoning and coding accuracy with 200K context window.',
        },
      ],
    },
    {
      id: 'ollama',
      name: 'Ollama (Local)',
      category: 'local',
      enabled: true,
      envVarName: ollamaEnv.envVarName,
      credentialsConfigured: ollamaEnv.configured,
      connectionStatus: demoMode ? 'demo_simulated' : 'unconfigured',
      endpointSummary: ollamaEnv.endpointSummary,
      lastTestedAt: null,
      lastTestMessage:
        'Optional local runtime. Run Ollama locally on port 11434 or inspect simulated metrics in DEMO MODE.',
      models: [
        {
          id: 'llama-3.1',
          name: 'Llama 3.1',
          provider: 'ollama',
          enabled: true,
          isDefault: true,
          contextWindow: 128000,
          description: 'Self-hosted open-weights model with zero external API billing.',
        },
        {
          id: 'mistral',
          name: 'Mistral',
          provider: 'ollama',
          enabled: false,
          isDefault: false,
          contextWindow: 32768,
          description: 'Compact 7B local model for private low-latency completions.',
        },
      ],
    },
  ];
}

export async function testProviderConnection(provider: ProviderId): Promise<{
  ok: boolean;
  status: ProviderConfig['connectionStatus'];
  latencyMs: number;
  message: string;
}> {
  const started = Date.now();

  if (provider === 'openai') {
    const key = process.env.OPENAI_API_KEY?.trim();
    if (!key) {
      return {
        ok: false,
        status: 'unconfigured',
        latencyMs: Date.now() - started,
        message: 'OPENAI_API_KEY is not configured in server environment variables. Configure it on the server to enable live calls.',
      };
    }
    try {
      const res = await fetch('https://api.openai.com/v1/models', {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        return {
          ok: true,
          status: 'connected',
          latencyMs: Date.now() - started,
          message: 'OpenAI API reachable and credentials verified (HTTP 200).',
        };
      }
      return {
        ok: false,
        status: 'degraded',
        latencyMs: Date.now() - started,
        message: `OpenAI API returned HTTP ${res.status}. Verify API key permissions or rate limits.`,
      };
    } catch {
      return {
        ok: false,
        status: 'unreachable',
        latencyMs: Date.now() - started,
        message: 'Failed to reach OpenAI API within 5s timeout.',
      };
    }
  }

  if (provider === 'anthropic') {
    const key = process.env.ANTHROPIC_API_KEY?.trim();
    if (!key) {
      return {
        ok: false,
        status: 'unconfigured',
        latencyMs: Date.now() - started,
        message: 'ANTHROPIC_API_KEY is not configured in server environment variables. Configure it on the server to enable live calls.',
      };
    }
    try {
      const res = await fetch('https://api.anthropic.com/v1/models', {
        headers: {
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        return {
          ok: true,
          status: 'connected',
          latencyMs: Date.now() - started,
          message: 'Anthropic API reachable and credentials verified (HTTP 200).',
        };
      }
      return {
        ok: false,
        status: 'degraded',
        latencyMs: Date.now() - started,
        message: `Anthropic API returned HTTP ${res.status}. Verify API key or account quota.`,
      };
    } catch {
      return {
        ok: false,
        status: 'unreachable',
        latencyMs: Date.now() - started,
        message: 'Failed to reach Anthropic API within 5s timeout.',
      };
    }
  }

  // Ollama local server
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  try {
    const res = await fetch(`${baseUrl}/api/tags`, {
      signal: AbortSignal.timeout(2500),
    });
    if (res.ok) {
      const json = (await res.json()) as { models?: Array<{ name: string }> };
      const count = Array.isArray(json.models) ? json.models.length : 0;
      return {
        ok: true,
        status: 'connected',
        latencyMs: Date.now() - started,
        message: `Local Ollama runtime connected (${count} model${count === 1 ? '' : 's'} available).`,
      };
    }
    return {
      ok: false,
      status: 'degraded',
      latencyMs: Date.now() - started,
      message: `Ollama responded with HTTP ${res.status}.`,
    };
  } catch {
    return {
      ok: false,
      status: 'unreachable',
      latencyMs: Date.now() - started,
      message: `Local Ollama daemon is not running at ${baseUrl}. Start Ollama locally or continue in DEMO MODE.`,
    };
  }
}

function deterministicHash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function simulateModelInference(
  provider: ProviderId,
  model: string,
  prompt: string,
  incidentActive: boolean
): InferenceResult {
  const hash = deterministicHash(`${provider}:${model}:${prompt.trim().toLowerCase()}`);
  const wordCount = Math.max(4, prompt.trim().split(/\s+/).length);
  const inputTokens = Math.round(wordCount * 1.45) + 24;

  // Model-specific realistic latency and verbosity profiles (explicitly simulated)
  const profiles: Record<
    string,
    { baseLatency: number; jitter: number; outTokens: number; responseStyle: string }
  > = {
    'gpt-4o': {
      baseLatency: 1080,
      jitter: 280,
      outTokens: 165,
      responseStyle:
        'Distributed tracing tracks a single user request across microservice boundaries by propagating a shared Trace ID (W3C Trace Context) in HTTP/gRPC headers. Each service records timed spans with parent-child links, allowing teams to pinpoint tail latency, retry storms, and upstream failures inside tools like Grafana Tempo.',
    },
    'gpt-4o-mini': {
      baseLatency: 540,
      jitter: 140,
      outTokens: 128,
      responseStyle:
        'Distributed tracing assigns a unique trace ID to every incoming request and passes it across downstream services. Each hop emits a span capturing start time, duration, and status so engineers can visualize end-to-end waterfalls and isolate slow dependencies rapidly.',
    },
    'claude-3-5-sonnet': {
      baseLatency: 1240,
      jitter: 310,
      outTokens: 192,
      responseStyle:
        'In a microservice architecture, distributed tracing correlates asynchronous and synchronous calls into a causal DAG called a trace. Instrumentation (typically OpenTelemetry) injects traceparent headers at service boundaries, emitting spans that pair cleanly with Prometheus metrics and Loki logs via trace_id correlation.',
    },
    'llama-3.1': {
      baseLatency: 1620,
      jitter: 360,
      outTokens: 148,
      responseStyle:
        'Distributed tracing monitors requests moving through multiple services by attaching a consistent Trace ID and Span IDs at each network hop. An OpenTelemetry Collector ingests these spans and forwards them to a backend such as Tempo so engineers can inspect latency bottlenecks end to end.',
    },
    mistral: {
      baseLatency: 920,
      jitter: 240,
      outTokens: 118,
      responseStyle:
        'Distributed tracing follows a request through microservices using propagated context headers. Every operation emits a span recording duration, metadata, and error state, building a waterfall timeline that highlights slow or failing hops.',
    },
  };

  const profile = profiles[model] || {
    baseLatency: 1150,
    jitter: 250,
    outTokens: 140,
    responseStyle:
      'Simulated response generated in DEMO MODE. Configure a live provider API key on the server to inspect live inference responses.',
  };

  if (incidentActive && provider === 'anthropic') {
    return {
      status: 'error',
      latencyMs: 5012,
      inputTokens,
      outputTokens: 0,
      responsePreview: '',
      errorType: 'provider_timeout',
      errorMessage:
        '[DEMO INCIDENT] Upstream provider timeout after 5000ms (HTTP 504 Gateway Timeout).',
      source: 'demo',
      httpStatus: 504,
    };
  }

  const latencyMs =
    profile.baseLatency +
    (hash % profile.jitter) +
    (incidentActive ? 1450 : 0);
  const outputTokens = profile.outTokens + (hash % 42);

  const topicHint = prompt.trim().toLowerCase().includes('tracing')
    ? profile.responseStyle
    : `[DEMO SIMULATED OUTPUT for "${model}"] Structured response addressing "${prompt.trim().slice(0, 88)}${prompt.trim().length > 88 ? '…' : ''}". Observed telemetry metrics (latency, token counts, and illustrative cost estimates) are deterministically simulated because DEMO MODE is active.`;

  return {
    status: 'success',
    latencyMs,
    inputTokens,
    outputTokens,
    responsePreview: topicHint,
    errorType: null,
    errorMessage: null,
    source: 'demo',
    httpStatus: 200,
  };
}

export async function runModelInference(params: {
  provider: ProviderId;
  model: string;
  prompt: string;
  demoMode: boolean;
  incidentActive: boolean;
}): Promise<InferenceResult> {
  const { provider, model, prompt, demoMode, incidentActive } = params;

  if (demoMode) {
    return simulateModelInference(provider, model, prompt, incidentActive);
  }

  const started = Date.now();

  if (provider === 'openai') {
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey) {
      return simulateModelInference(provider, model, prompt, incidentActive);
    }
    try {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 256,
        }),
        signal: AbortSignal.timeout(15000),
      });
      const latencyMs = Date.now() - started;
      if (res.status === 429) {
        return {
          status: 'error',
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          responsePreview: '',
          errorType: 'rate_limit',
          errorMessage: 'OpenAI rate limit exceeded (HTTP 429).',
          source: 'live',
          httpStatus: 429,
        };
      }
      if (!res.ok) {
        return {
          status: 'error',
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          responsePreview: '',
          errorType: 'provider_http_error',
          errorMessage: `OpenAI API returned HTTP ${res.status}.`,
          source: 'live',
          httpStatus: res.status,
        };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const content = data?.choices?.[0]?.message?.content;
      if (typeof content !== 'string') {
        return {
          status: 'error',
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          responsePreview: '',
          errorType: 'malformed_response',
          errorMessage: 'Received malformed JSON structure from OpenAI API.',
          source: 'live',
          httpStatus: 502,
        };
      }
      return {
        status: 'success',
        latencyMs,
        inputTokens: data.usage?.prompt_tokens ?? Math.round(prompt.length / 4),
        outputTokens: data.usage?.completion_tokens ?? Math.round(content.length / 4),
        responsePreview: content.slice(0, 600),
        errorType: null,
        errorMessage: null,
        source: 'live',
        httpStatus: 200,
      };
    } catch {
      return {
        status: 'error',
        latencyMs: Date.now() - started,
        inputTokens: 0,
        outputTokens: 0,
        responsePreview: '',
        errorType: 'provider_timeout',
        errorMessage: 'OpenAI request timed out or network unreachable.',
        source: 'live',
        httpStatus: 504,
      };
    }
  }

  if (provider === 'anthropic') {
    const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
    if (!apiKey) {
      return simulateModelInference(provider, model, prompt, incidentActive);
    }
    const anthropicModelId =
      model === 'claude-3-5-sonnet' ? 'claude-3-5-sonnet-latest' : model;
    try {
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: anthropicModelId,
          max_tokens: 256,
          messages: [{ role: 'user', content: prompt }],
        }),
        signal: AbortSignal.timeout(15000),
      });
      const latencyMs = Date.now() - started;
      if (!res.ok) {
        return {
          status: 'error',
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          responsePreview: '',
          errorType: res.status === 429 ? 'rate_limit' : 'provider_http_error',
          errorMessage: `Anthropic API returned HTTP ${res.status}.`,
          source: 'live',
          httpStatus: res.status,
        };
      }
      const data = (await res.json()) as {
        content?: Array<{ text?: string }>;
        usage?: { input_tokens?: number; output_tokens?: number };
      };
      const text = data?.content?.[0]?.text;
      if (typeof text !== 'string') {
        return {
          status: 'error',
          latencyMs,
          inputTokens: 0,
          outputTokens: 0,
          responsePreview: '',
          errorType: 'malformed_response',
          errorMessage: 'Malformed JSON payload from Anthropic API.',
          source: 'live',
          httpStatus: 502,
        };
      }
      return {
        status: 'success',
        latencyMs,
        inputTokens: data.usage?.input_tokens ?? Math.round(prompt.length / 4),
        outputTokens: data.usage?.output_tokens ?? Math.round(text.length / 4),
        responsePreview: text.slice(0, 600),
        errorType: null,
        errorMessage: null,
        source: 'live',
        httpStatus: 200,
      };
    } catch {
      return {
        status: 'error',
        latencyMs: Date.now() - started,
        inputTokens: 0,
        outputTokens: 0,
        responsePreview: '',
        errorType: 'provider_timeout',
        errorMessage: 'Anthropic API timed out or unreachable.',
        source: 'live',
        httpStatus: 504,
      };
    }
  }

  // Ollama local runtime
  const baseUrl = (process.env.OLLAMA_BASE_URL?.trim() || 'http://127.0.0.1:11434').replace(/\/+$/, '');
  const ollamaModel = model === 'llama-3.1' ? 'llama3.1' : model;
  try {
    const res = await fetch(`${baseUrl}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: ollamaModel, prompt, stream: false }),
      signal: AbortSignal.timeout(15000),
    });
    const latencyMs = Date.now() - started;
    if (!res.ok) {
      return {
        status: 'error',
        latencyMs,
        inputTokens: 0,
        outputTokens: 0,
        responsePreview: '',
        errorType: 'provider_http_error',
        errorMessage: `Local Ollama returned HTTP ${res.status}.`,
        source: 'live',
        httpStatus: res.status,
      };
    }
    const data = (await res.json()) as {
      response?: string;
      prompt_eval_count?: number;
      eval_count?: number;
    };
    return {
      status: 'success',
      latencyMs,
      inputTokens: data.prompt_eval_count ?? Math.round(prompt.length / 4),
      outputTokens: data.eval_count ?? Math.round((data.response || '').length / 4),
      responsePreview: (data.response || '').slice(0, 600),
      errorType: null,
      errorMessage: null,
      source: 'live',
      httpStatus: 200,
    };
  } catch {
    return simulateModelInference(provider, model, prompt, incidentActive);
  }
}
