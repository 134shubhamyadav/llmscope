import type { ModelPricing, ProviderId } from '../../src/types/telemetry.js';

/**
 * Configurable model pricing registry.
 * Default rates are illustrative estimates clearly labeled with pricingSource & lastUpdated.
 * Users can update any model rate at runtime via Settings or Cost Analytics.
 */
const DEFAULT_UPDATED_AT = '2026-01-15';

const DEFAULT_PRICING: ModelPricing[] = [
  {
    modelId: 'gpt-4o',
    provider: 'openai',
    displayName: 'gpt-4o',
    inputPer1MUsd: 2.5,
    outputPer1MUsd: 10.0,
    verified: false,
    pricingSource: 'Illustrative public reference (configurable)',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Illustrative default — verify against current OpenAI billing rates.',
  },
  {
    modelId: 'gpt-4o-mini',
    provider: 'openai',
    displayName: 'gpt-4o-mini',
    inputPer1MUsd: 0.15,
    outputPer1MUsd: 0.6,
    verified: false,
    pricingSource: 'Illustrative public reference (configurable)',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Illustrative default — low-cost fast OpenAI tier.',
  },
  {
    modelId: 'llama-3.3-70b-versatile',
    provider: 'groq',
    displayName: 'llama-3.3-70b-versatile',
    inputPer1MUsd: 0.59,
    outputPer1MUsd: 0.79,
    verified: false,
    pricingSource: 'Illustrative public reference (configurable)',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Illustrative default — verify against current Groq Console rates.',
  },
  {
    modelId: 'llama-3.1-8b-instant',
    provider: 'groq',
    displayName: 'llama-3.1-8b-instant',
    inputPer1MUsd: 0.05,
    outputPer1MUsd: 0.08,
    verified: false,
    pricingSource: 'Illustrative public reference (configurable)',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Illustrative default — ultra-low-latency Groq tier.',
  },
  {
    modelId: 'openai/gpt-4o-mini',
    provider: 'openrouter',
    displayName: 'openai/gpt-4o-mini',
    inputPer1MUsd: 0.15,
    outputPer1MUsd: 0.6,
    verified: false,
    pricingSource: 'Illustrative public reference (configurable)',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Illustrative default — routed via OpenRouter; check model card for live rates.',
  },
  {
    modelId: 'meta-llama/llama-3.3-70b-instruct',
    provider: 'openrouter',
    displayName: 'meta-llama/llama-3.3-70b-instruct',
    inputPer1MUsd: 0.4,
    outputPer1MUsd: 0.4,
    verified: false,
    pricingSource: 'Illustrative public reference (configurable)',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Illustrative default — OpenRouter serverless Llama 3.3 70B.',
  },
  {
    modelId: 'llama3.1',
    provider: 'ollama',
    displayName: 'llama3.1 (Local)',
    inputPer1MUsd: 0.0,
    outputPer1MUsd: 0.0,
    verified: true,
    pricingSource: 'Self-hosted local inference',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Self-hosted local Ollama model (API fee = $0; excludes local compute/power).',
  },
  {
    modelId: 'mistral',
    provider: 'ollama',
    displayName: 'mistral (Local)',
    inputPer1MUsd: 0.0,
    outputPer1MUsd: 0.0,
    verified: true,
    pricingSource: 'Self-hosted local inference',
    lastUpdated: DEFAULT_UPDATED_AT,
    notes: 'Self-hosted local Ollama model (API fee = $0; excludes local compute/power).',
  },
];

export class PricingRegistry {
  private rates = new Map<string, ModelPricing>();

  constructor() {
    for (const item of DEFAULT_PRICING) {
      this.rates.set(item.modelId, { ...item });
    }
  }

  list(): ModelPricing[] {
    return Array.from(this.rates.values());
  }

  get(modelId: string, provider?: ProviderId): ModelPricing {
    const exact = this.rates.get(modelId);
    if (exact) return exact;

    // Fallback for custom discovered models
    const isLocal = provider === 'ollama';
    return {
      modelId,
      provider: provider || 'openai',
      displayName: modelId,
      inputPer1MUsd: isLocal ? 0 : 0.5,
      outputPer1MUsd: isLocal ? 0 : 1.5,
      verified: isLocal,
      pricingSource: isLocal ? 'Self-hosted local inference' : 'Unconfigured model fallback estimate',
      lastUpdated: DEFAULT_UPDATED_AT,
      notes: isLocal
        ? 'Local model API fee = $0'
        : 'Custom model not in pricing registry — using fallback estimate until configured.',
    };
  }

  upsert(entry: Partial<ModelPricing> & { modelId: string }): ModelPricing {
    const existing = this.rates.get(entry.modelId);
    const updated: ModelPricing = {
      modelId: entry.modelId,
      provider: entry.provider ?? existing?.provider ?? 'openai',
      displayName: entry.displayName ?? existing?.displayName ?? entry.modelId,
      inputPer1MUsd: Math.max(0, Number(entry.inputPer1MUsd ?? existing?.inputPer1MUsd ?? 0)),
      outputPer1MUsd: Math.max(0, Number(entry.outputPer1MUsd ?? existing?.outputPer1MUsd ?? 0)),
      verified: entry.verified ?? true,
      pricingSource: entry.pricingSource ?? (entry.verified === false ? 'Illustrative public reference' : 'User-configured rate'),
      lastUpdated: new Date().toISOString().slice(0, 10),
      notes: entry.notes ?? existing?.notes ?? 'User-configured pricing rate',
    };
    this.rates.set(updated.modelId, updated);
    return updated;
  }

  calculateCost(
    modelId: string,
    inputTokens: number,
    outputTokens: number,
    usdToInrRate: number,
    provider?: ProviderId
  ): { usd: number; inr: number } {
    const rate = this.get(modelId, provider);
    const safeIn = Math.max(0, inputTokens);
    const safeOut = Math.max(0, outputTokens);
    const usd =
      (safeIn / 1_000_000) * rate.inputPer1MUsd +
      (safeOut / 1_000_000) * rate.outputPer1MUsd;
    const roundedUsd = Math.round(usd * 1_000_000) / 1_000_000;
    const roundedInr = Math.round(roundedUsd * usdToInrRate * 10_000) / 10_000;
    return { usd: roundedUsd, inr: roundedInr };
  }
}
