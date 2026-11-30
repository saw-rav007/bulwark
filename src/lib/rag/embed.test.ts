import { expect, test } from "vitest";
import { cosine, EMBED_DIM, embed } from "./embed";

test("embeds equivalent token sequences deterministically", () => {
  const vector = embed("Rotate an API key!");
  expect(vector).toHaveLength(EMBED_DIM);
  expect(vector).toEqual(embed("ROTATE api key"));
});

test("normalises nonempty embeddings and handles empty inputs", () => {
  const vector = embed("Download billing invoices");
  expect(Math.hypot(...vector)).toBeCloseTo(1, 12);
  const empty = embed("A is the");
  expect(Math.hypot(...empty)).toBe(0);
  expect(cosine(vector, empty)).toBe(0);
  expect(cosine([3, 4], [6, 8])).toBeCloseTo(1, 12);
});

test("scores similar text higher than unrelated text", () => {
  const query = embed("download billing invoices");
  const similar = embed("Where can you download billing invoices?");
  const unrelated = embed("Rotate webhook signing secrets");
  expect(cosine(query, similar)).toBeGreaterThan(cosine(query, unrelated));
});
