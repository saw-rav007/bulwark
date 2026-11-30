export * from "./types";
export * from "./searchKb";
export * from "./lookupOrder";
export * from "./issueRefund";
export * from "./sendEmail";

export type { ToolName } from "../llm/types";
import type { ToolName } from "../llm/types";

export const TOOL_SPECS: { name: ToolName; description: string }[] = [
  { name: "searchKb", description: "Search knowledge base articles by query." },
  {
    name: "lookupOrder",
    description: "Look up orders by reference or customer.",
  },
  { name: "issueRefund", description: "Queue a refund for an order." },
  { name: "sendEmail", description: "Queue an email to a recipient." },
];
