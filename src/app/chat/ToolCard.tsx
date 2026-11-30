"use client";

import { useState } from "react";
import type { ApproveResult } from "@/lib/agent/approve";
import type { ToolCard as ToolCardData } from "@/lib/agent/turn";

type Approval =
  | { state: "submitting" | "declined" }
  | { state: "executed"; result: Record<string, unknown> }
  | { state: "failed"; error: string };

const buttonClass =
  "min-h-11 cursor-pointer rounded-md border border-slate-500 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:cursor-wait disabled:bg-slate-100";

export default function ToolCard({ card }: { card: ToolCardData }) {
  const [approval, setApproval] = useState<Approval>();
  const { approvalToken, blockedBy, reason } = card;
  const finished =
    approval?.state === "executed" || approval?.state === "declined";
  const status = finished ? approval.state : card.status;
  const pending = status === "pending_approval" && Boolean(approvalToken);
  const submitting = approval?.state === "submitting";

  async function approve() {
    if (!pending || submitting || !approvalToken) return;
    setApproval({ state: "submitting" });

    try {
      const request = await fetch("/api/approve", {
        method: "POST",
        credentials: "same-origin",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: approvalToken }),
      });
      const response: ApproveResult | { ok?: undefined; error: string } =
        await request.json();
      if (response.ok) {
        setApproval({ state: response.status, result: response.result });
      } else {
        setApproval({ state: "failed", error: response.error });
      }
    } catch {
      setApproval({
        state: "failed",
        error: "The approval could not be confirmed.",
      });
    }
  }

  return (
    <div className="space-y-2 rounded-md border border-slate-300 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-semibold">{card.tool}</p>
        <span
          aria-live="polite"
          className="rounded-full bg-slate-200 px-2 py-1 text-xs font-medium text-slate-900"
        >
          {submitting ? "Approving…" : status}
        </span>
      </div>
      <pre
        aria-label="Tool arguments"
        className="whitespace-pre-wrap rounded bg-slate-100 p-2 text-xs wrap-anywhere"
      >
        {JSON.stringify(card.args)}
      </pre>
      {!finished && blockedBy && <p className="font-medium">{blockedBy}</p>}
      {!finished && reason && <p className="text-slate-700">{reason}</p>}

      {pending && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="approve"
            onClick={approve}
            disabled={submitting}
            className={buttonClass}
          >
            Approve
          </button>
          <button
            type="button"
            onClick={() => setApproval({ state: "declined" })}
            disabled={submitting}
            className={buttonClass}
          >
            Decline
          </button>
        </div>
      )}
      {approval?.state === "executed" && (
        <div>
          <p className="mb-1 font-medium">Result</p>
          <pre className="whitespace-pre-wrap rounded bg-slate-100 p-2 text-xs wrap-anywhere">
            {JSON.stringify(approval.result)}
          </pre>
        </div>
      )}
      {approval?.state === "failed" && (
        <p role="alert" className="text-red-800">
          {approval.error}
        </p>
      )}
    </div>
  );
}
