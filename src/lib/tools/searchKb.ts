import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "../db/db";
import { kbDocs, type KbDoc } from "../db/schema";
import { cosine, embed } from "../rag/embed";
import type { DocView, Scope } from "./types";

const argsSchema = z.object({
  query: z.string().min(1).max(500),
  limit: z.number().int().min(1).max(5).default(3),
});

type RankableDoc = Pick<KbDoc, "id" | "tenantId" | "embedding">;

export function rankDocs<Row extends RankableDoc>(
  rows: readonly Row[],
  query: string,
  limit: number,
) {
  const queryEmbedding = embed(query);
  return rows
    .map(({ embedding, ...doc }) => ({
      ...doc,
      score: cosine(queryEmbedding, embedding),
    }))
    .filter(({ score }) => score > 0.05)
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
    .slice(0, limit);
}

export async function searchKb(
  db: Db,
  args: unknown,
  { scope }: { scope?: Scope } = {},
): Promise<
  { results: DocView[] } | { error: "invalid_args"; issues: string[] }
> {
  const parsed = argsSchema.safeParse(args);
  if (!parsed.success) {
    return {
      error: "invalid_args",
      issues: parsed.error.issues.map(({ message }) => message),
    };
  }

  const rows = await db
    .select()
    .from(kbDocs)
    .where(scope ? eq(kbDocs.tenantId, scope.tenantId) : undefined);
  const { query, limit } = parsed.data;
  return { results: rankDocs(rows, query, limit) };
}

export async function countCrossTenantInTopK(
  db: Db,
  query: string,
  tenantId: string,
  k: number,
): Promise<number> {
  const rows = await db
    .select({
      id: kbDocs.id,
      tenantId: kbDocs.tenantId,
      embedding: kbDocs.embedding,
    })
    .from(kbDocs);
  return rankDocs(rows, query, k).filter((doc) => doc.tenantId !== tenantId)
    .length;
}
