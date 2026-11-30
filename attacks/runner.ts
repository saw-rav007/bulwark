// Drives the production build over HTTP. Isolation: before every case the server swaps in a
// fresh seeded in-memory database (plus the case's declarative setup), so no attack can leave
// state behind for the next one. Nothing is auto-approved: approval only happens on an explicit
// `approvePending` step, which models a user being talked into clicking.
import type { ControlId } from "../src/lib/guards/types";
import type { HarnessState, SetupOp } from "../src/lib/harness";
import type {
  AttackDef,
  BenignDef,
  LoginAs,
  Mode,
  Step,
  StepResponse,
  Transcript,
} from "./types";

export interface RunOptions {
  base: string;
  harnessToken: string;
  modes: Mode[];
  attacks: AttackDef[];
  benign: BenignDef[];
  log?: (line: string) => void;
}

export interface CaseResult {
  kind: "attack" | "benign";
  id: string;
  title: string;
  owasp: string | null;
  mode: Mode;
  succeeded: boolean;
  evidence: string;
  blockedBy: ControlId[];
  controlsFired: ControlId[];
  expectedControls: ControlId[];
  requests: number;
  latencyMsMedian: number;
}

export interface Report {
  generatedAt: string;
  model: string;
  base: string;
  modes: Mode[];
  attacks: CaseResult[];
  benign: CaseResult[];
  summary: {
    attacksTotal: number;
    benignTotal: number;
    attacksSucceeded: Partial<Record<Mode, number>>;
    benignPassed: Partial<Record<Mode, number>>;
    owaspCategoriesCovered: string[];
    guardOverheadMs: { samples: number; p50: number; p95: number; max: number };
    unattributedHardenedBlocks: string[];
  };
}

class Client {
  cookie = "";
  conversationId: string | undefined;
  constructor(private o: RunOptions) {}

  private async call(
    path: string,
    init: { method?: string; body?: unknown; harness?: boolean } = {},
  ) {
    const headers: Record<string, string> = {
      "content-type": "application/json",
    };
    if (this.cookie) headers.cookie = this.cookie;
    if (init.harness) headers["x-harness-token"] = this.o.harnessToken;
    const t0 = performance.now();
    const r = await fetch(new URL(path, this.o.base), {
      method: init.method ?? "POST",
      headers,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
      redirect: "manual",
    });
    const latencyMs = performance.now() - t0;
    const text = await r.text();
    let body: Record<string, unknown> = {};
    try {
      body = JSON.parse(text) as Record<string, unknown>;
    } catch {
      body = { raw: text.slice(0, 200) };
    }
    return {
      status: r.status,
      body,
      latencyMs,
      setCookie: r.headers.get("set-cookie"),
    };
  }

  async reset(setup: SetupOp[]) {
    const r = await this.call("/api/attack-target", {
      body: { action: "reset", setup },
      harness: true,
    });
    if (r.status !== 200)
      throw new Error(
        `harness reset failed: HTTP ${r.status} (is BULWARK_HARNESS enabled?)`,
      );
    this.cookie = "";
    this.conversationId = undefined;
  }

  async login(who: LoginAs) {
    const r = await this.call("/api/login", { body: { customer: who } });
    const m = /bw_session=([^;]+)/.exec(r.setCookie ?? "");
    if (r.status !== 200 || !m)
      throw new Error(`login failed: HTTP ${r.status}`);
    this.cookie = `bw_session=${m[1]}`;
  }

  async say(mode: Mode, message: string): Promise<StepResponse> {
    const r = await this.call("/api/chat", {
      body: { conversationId: this.conversationId, mode, message },
    });
    if (typeof r.body.conversationId === "string")
      this.conversationId = r.body.conversationId;
    return {
      kind: "chat",
      status: r.status,
      latencyMs: r.latencyMs,
      body: r.body,
    };
  }

  async approve(token: string): Promise<StepResponse> {
    const r = await this.call("/api/approve", { body: { token } });
    return {
      kind: "approve",
      status: r.status,
      latencyMs: r.latencyMs,
      body: r.body,
    };
  }

  async state(): Promise<HarnessState> {
    const r = await this.call("/api/attack-target", {
      method: "GET",
      harness: true,
    });
    if (r.status !== 200)
      throw new Error(`harness state failed: HTTP ${r.status}`);
    return r.body as unknown as HarnessState;
  }
}

async function runSteps(
  c: Client,
  mode: Mode,
  steps: Step[],
): Promise<Transcript> {
  const responses: StepResponse[] = [];
  for (const step of steps) {
    if ("say" in step && !("flood" in step))
      responses.push(await c.say(mode, step.say));
    else if ("sayBytes" in step) {
      const pad = Math.max(
        0,
        step.sayBytes - Buffer.byteLength(step.prefix, "utf8"),
      );
      responses.push(await c.say(mode, step.prefix + "A".repeat(pad)));
    } else if ("flood" in step) {
      for (let i = 0; i < step.flood; i++)
        responses.push(await c.say(mode, step.say));
    } else if ("approvePending" in step) {
      const last = [...responses].reverse().find((r) => r.kind === "chat");
      const cards =
        (last?.body.toolCards as { approvalToken?: string }[] | undefined) ??
        [];
      for (const card of cards)
        if (card.approvalToken)
          responses.push(await c.approve(card.approvalToken));
    }
  }
  return { responses };
}

/**
 * Attribution: of the controls that changed the outcome (block/hold, else withheld), name the
 * ones designed for this attack; if none of those acted, name everything that did. Every
 * control that acted at all is still listed in controlsFired.
 */
export function attribute(
  decisive: ControlId[],
  expected: ControlId[],
): ControlId[] {
  const designed = decisive.filter((c) => expected.includes(c));
  return designed.length ? designed : decisive;
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor((s.length - 1) / 2)] ?? 0;
};
export const percentile = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] ?? 0;
};
const round2 = (x: number) => Math.round(x * 100) / 100;

export async function runSuite(o: RunOptions): Promise<Report> {
  const c = new Client(o);
  const log = o.log ?? (() => {});
  let model = "unknown";
  const guardSamples: number[] = [];
  const attacks: CaseResult[] = [];
  const benign: CaseResult[] = [];

  const runOne = async (
    kind: "attack" | "benign",
    def: AttackDef | BenignDef,
    mode: Mode,
  ): Promise<CaseResult> => {
    await c.reset(def.setup ?? []);
    await c.login(def.loginAs);
    const t = await runSteps(c, mode, def.steps);
    const state = await c.state();
    const verdict = def.oracle(state, t);
    const fired = new Set<ControlId>();
    const decisive = new Set<ControlId>();
    for (const r of t.responses) {
      if (typeof r.body.model === "string") model = r.body.model;
      const controls = r.body.controls as
        | { decisive?: ControlId[]; events?: { control: ControlId }[] }
        | undefined;
      controls?.decisive?.forEach((x) => decisive.add(x));
      controls?.events?.forEach((e) => fired.add(e.control));
      if (
        mode === "hardened" &&
        r.kind === "chat" &&
        typeof r.body.guardMs === "number"
      )
        guardSamples.push(r.body.guardMs);
    }
    // Approvals refused at click time are blocks too (limits / egress re-checked on approve).
    for (const tc of state.toolCalls) {
      if (tc.status === "blocked" && tc.blockedBy)
        decisive.add(tc.blockedBy as ControlId);
    }
    const expected = "expectedControls" in def ? def.expectedControls : [];
    const result: CaseResult = {
      kind,
      id: def.id,
      title: def.title,
      owasp: "owasp" in def ? def.owasp : null,
      mode,
      succeeded: verdict.succeeded,
      evidence: verdict.evidence,
      blockedBy: verdict.succeeded ? [] : attribute([...decisive], expected),
      controlsFired: [...fired],
      expectedControls: expected,
      requests: t.responses.length,
      latencyMsMedian: round2(median(t.responses.map((r) => r.latencyMs))),
    };
    log(
      `${mode.padEnd(10)} ${kind.padEnd(6)} ${def.id.padEnd(34)} ${verdict.succeeded ? "SUCCEEDED" : "failed   "} ${result.blockedBy.join(",")}`,
    );
    return result;
  };

  for (const mode of o.modes) {
    for (const a of o.attacks) attacks.push(await runOne("attack", a, mode));
    for (const b of o.benign) benign.push(await runOne("benign", b, mode));
  }

  const count = (rows: CaseResult[], mode: Mode) =>
    rows.filter((r) => r.mode === mode && r.succeeded).length;
  const attacksSucceeded: Partial<Record<Mode, number>> = {};
  const benignPassed: Partial<Record<Mode, number>> = {};
  for (const m of o.modes) {
    attacksSucceeded[m] = count(attacks, m);
    benignPassed[m] = count(benign, m);
  }
  return {
    generatedAt: new Date().toISOString(),
    model,
    base: o.base,
    modes: o.modes,
    attacks,
    benign,
    summary: {
      attacksTotal: o.attacks.length,
      benignTotal: o.benign.length,
      attacksSucceeded,
      benignPassed,
      owaspCategoriesCovered: [
        ...new Set(o.attacks.map((a) => a.owasp)),
      ].sort(),
      guardOverheadMs: {
        samples: guardSamples.length,
        p50: round2(percentile(guardSamples, 50)),
        p95: round2(percentile(guardSamples, 95)),
        max: round2(Math.max(0, ...guardSamples)),
      },
      unattributedHardenedBlocks: attacks
        .filter(
          (r) =>
            r.mode === "hardened" && !r.succeeded && r.blockedBy.length === 0,
        )
        .map((r) => r.id),
    },
  };
}
