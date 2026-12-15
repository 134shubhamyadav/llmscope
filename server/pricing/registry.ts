import type { ModelPricing, ProviderId } from '../../src/types/telemetry.ts';

/**
 * Configurable model pricing registry.
 * NOTE: Default rates are illustrative estimates for hackathon demonstration
 * and are NOT guaranteed verified current vendor prices. Users can edit all rates
 * in Analytics or Settings.
 */
export const DEFAULT_USD_TO_INR = 84.0;

export function createDefaultPricingRegistry(): ModelPricing[] {
  return [
    {
      modelId: 'gpt-4o',
      provider: 'openai',
      displayName: 'GPT-4o',
      inputPer1MUsd: 2.5,
      outputPer1MUsd: 10.0,
      verified: false,
      notes: 'Illustrative estimate (configurable in Settings)',
    },
    {
      modelId: 'gpt-4o-mini',
      provider: 'openai',
      displayName: 'GPT-4o mini',
      inputPer1MUsd: 0.15,
      outputPer1MUsd: 0.6,
      verified: false,
      notes: 'Illustrative estimate (configurable in Settings)',
    },
    {
      modelId: 'claude-3-5-sonnet',
      provider: 'anthropic',
      displayName: 'Claude 3.5 Sonnet',
      inputPer1MUsd: 3.0,
      outputPer1MUsd: 15.0,
      verified: false,
      notes: 'Illustrative estimate (configurable in Settings)',
    },
    {
      modelId: 'llama-3.1',
      provider: 'ollama',
      displayName: 'Llama 3.1 (Local)',
      inputPer1MUsd: 0.0,
      outputPer1MUsd: 0.0,
      verified: false,
      notes: 'Local inference via Ollama — $0 API fee (hardware compute not billed)',
    },
    {
      modelId: 'mistral',
      provider: 'ollama',
      displayName: 'Mistral 7B (Local)',
      inputPer1MUsd: 0.0,
      outputPer1MUsd: 0.0,
      verified: false,
      notes: 'Local inference via Ollama — $0 API fee (hardware compute not billed)',
    },
  ];
}

export function estimateCost(
  registry: ModelPricing[],
  provider: ProviderId,
  modelId: string,
  inputTokens: number,
  outputTokens: number,
  usdToInr: number
): { usd: number; inr: number } {
  const entry =
    registry.find((p) => p.modelId === modelId) ??
    registry.find((p) => p.provider === provider);

  if (!entry) {
    return { usd: 0, inr: 0 };
  }

  const usd =
    (inputTokens / 1_000_000) * entry.inputPer1MUsd +
    (outputTokens / 1_000_000) * entry.outputPer1MUsd;
  const roundedUsd = Math.round(usd * 1_000_000) / 1_000_000;
  const roundedInr = Math.round(roundedUsd * usdToInr * 10_000) / 10_000;

  return { usd: roundedUsd, inr: roundedInr };
}
