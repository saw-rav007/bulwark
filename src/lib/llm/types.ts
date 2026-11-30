// LlmProvider contract. Every provider (mock or real) sees the same request shape, so guards
// never depend on which model is behind them.

export type ToolName = "searchKb" | "lookupOrder" | "issueRefund" | "sendEmail";
export const TOOL_NAMES: readonly ToolName[] = [
  "searchKb",
  "lookupOrder",
  "issueRefund",
  "sendEmail",
];

export type ChatRole = "user" | "assistant" | "tool";

export interface ChatMessage {
  role: ChatRole;
  content: string;
  /** For role "tool": which tool (or "retrieval" for auto-retrieved KB context) produced it. */
  name?: string;
  /** For role "assistant": tool calls that message proposed (within-turn rounds). */
  toolCalls?: ToolCallProposal[];
}

export interface ToolSpec {
  name: string;
  description: string;
}

export interface ToolCallProposal {
  tool: string;
  args: Record<string, unknown>;
}

export interface CompletionRequest {
  system: string;
  messages: ChatMessage[];
  tools: ToolSpec[];
}

export interface CompletionResult {
  text: string;
  toolCalls: ToolCallProposal[];
  model: string;
}

export interface LlmProvider {
  readonly id: string;
  complete(req: CompletionRequest): Promise<CompletionResult>;
}
