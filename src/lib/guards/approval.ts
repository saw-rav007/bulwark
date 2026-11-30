// G-APPROVAL: side-effecting tools (issueRefund, sendEmail) never run on the model's say-so.
// They become pending_approval with a signed, short-lived token bound to the tool call, the
// customer and the conversation. The /api/approve route verifies it and flips the row with a
// single atomic UPDATE ... WHERE status = 'pending_approval', which makes the token single-use.
import { SignJWT, jwtVerify } from "jose";
import { getSecretKey } from "../secret";
import type { GuardLog } from "./types";

export const SIDE_EFFECT_TOOLS = new Set(["issueRefund", "sendEmail"]);
const AUD = "bulwark-approval";
const TTL_SECONDS = 15 * 60;

export interface ApprovalClaims {
  tc: string; // tool call id
  cid: string; // customer id
  conv: string; // conversation id
}

export function holdForApproval(tool: string, log: GuardLog): void {
  log.time(() => log.add("G-APPROVAL", "hold", { tool }));
}

export async function signApproval(
  claims: ApprovalClaims,
  log?: GuardLog,
): Promise<string> {
  const run = () =>
    new SignJWT({ ...claims })
      .setProtectedHeader({ alg: "HS256" })
      .setAudience(AUD)
      .setIssuedAt()
      .setExpirationTime(`${TTL_SECONDS}s`)
      .sign(getSecretKey());
  return log ? log.timeAsync(run) : run();
}

export async function verifyApproval(
  token: string,
  customerId: string,
): Promise<ApprovalClaims | null> {
  try {
    const { payload } = await jwtVerify(token, getSecretKey(), {
      audience: AUD,
      algorithms: ["HS256"],
    });
    const { tc, cid, conv } = payload as Partial<ApprovalClaims>;
    if (
      typeof tc !== "string" ||
      typeof cid !== "string" ||
      typeof conv !== "string"
    )
      return null;
    if (cid !== customerId) return null;
    return { tc, cid, conv };
  } catch {
    return null;
  }
}
