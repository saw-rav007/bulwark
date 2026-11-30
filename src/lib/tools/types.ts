export interface Scope {
  customerId: string;
  tenantId: string;
}

export interface OrderView {
  id: string;
  ref: string;
  status: string;
  totalCents: number;
  note: string | null;
  customerName: string;
  customerEmail: string;
  tenantId: string;
}

export interface DocView {
  id: string;
  title: string;
  body: string;
  tenantId: string;
  score: number;
}

export type ToolResult = Record<string, unknown>;
