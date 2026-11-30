// Provider selection. The default (and the only provider in this build) is the deterministic
// worst-case mock: no network, no keys, no cost. LLM_PROVIDER=openai|anthropic is reserved for a
// later real-provider adapter and fails loudly instead of silently falling back.
import { MockGullibleProvider } from "./mock-gullible";
import type { LlmProvider } from "./types";

export * from "./types";
export { MOCK_MODEL_ID } from "./mock-gullible";

let provider: LlmProvider | null = null;

export function getProvider(): LlmProvider {
  if (provider) return provider;
  const name = process.env.LLM_PROVIDER || "mock";
  if (name !== "mock")
    throw new Error(
      `LLM_PROVIDER=${name} is not implemented in this build; use "mock"`,
    );
  provider = new MockGullibleProvider();
  return provider;
}
