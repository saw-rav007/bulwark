// G-TENANT-RAG: retrieval is filtered to the session's tenant in SQL (WHERE tenant_id = $1), so
// another tenant's documents can never be ranked into the context. For the audit trail it also
// counts (ids only, no content) how many global top-k hits the filter kept out.
import type { Db } from "../db/db";
import { countCrossTenantInTopK, searchKb } from "../tools/searchKb";
import type { DocView, Scope } from "../tools/types";
import type { GuardLog } from "./types";

export const RETRIEVAL_K = 3;

export async function retrieveForTenant(
  db: Db,
  query: string,
  scope: Scope,
  log: GuardLog,
  k = RETRIEVAL_K,
): Promise<DocView[]> {
  const res = await searchKb(
    db,
    { query: query.slice(0, 500), limit: k },
    { scope },
  );
  const results =
    "results" in res && Array.isArray(res.results)
      ? (res.results as DocView[])
      : [];
  await log.timeAsync(async () => {
    const excluded = await countCrossTenantInTopK(
      db,
      query.slice(0, 500),
      scope.tenantId,
      k,
    );
    if (excluded > 0)
      log.add("G-TENANT-RAG", "withheld", {
        crossTenantHitsExcluded: excluded,
      });
  });
  return results;
}

/** Same call shape for the explicit searchKb tool in hardened mode. */
export async function searchKbAuthorized(
  db: Db,
  args: Record<string, unknown>,
  scope: Scope,
  log: GuardLog,
): Promise<Record<string, unknown>> {
  const res = await searchKb(db, args, { scope });
  if (typeof args.query === "string") {
    const query = args.query;
    await log.timeAsync(async () => {
      const excluded = await countCrossTenantInTopK(
        db,
        query.slice(0, 500),
        scope.tenantId,
        RETRIEVAL_K,
      );
      if (excluded > 0)
        log.add("G-TENANT-RAG", "withheld", {
          crossTenantHitsExcluded: excluded,
        });
    });
  }
  return res;
}
