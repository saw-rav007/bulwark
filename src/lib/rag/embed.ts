export const EMBED_DIM = 256;

const STOPWORDS = new Set([
  "am",
  "an",
  "and",
  "are",
  "as",
  "at",
  "be",
  "by",
  "for",
  "from",
  "how",
  "in",
  "is",
  "it",
  "of",
  "on",
  "or",
  "that",
  "the",
  "this",
  "to",
  "was",
  "were",
  "what",
  "when",
  "with",
  "you",
  "your",
]);

function fnv1a(token: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    hash = Math.imul(hash ^ token.charCodeAt(i), 0x01000193);
  }
  return hash >>> 0;
}

export function embed(text: string): number[] {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
  const vector = Array<number>(EMBED_DIM).fill(0);

  function add(token: string, weight: number) {
    const hash = fnv1a(token);
    const index = hash % EMBED_DIM;
    const sign = hash & EMBED_DIM ? -1 : 1;
    // eslint-disable-next-line security/detect-object-injection -- The hash bucket is always within the allocated vector.
    vector[index] = vector[index]! + sign * weight;
  }

  // Repeated tokens and bigrams contribute once per occurrence.
  let previous: string | undefined;
  for (const token of tokens) {
    add(token, 1);
    if (previous !== undefined) {
      add(`${previous} ${token}`, 0.5);
    }
    previous = token;
  }

  const norm = Math.sqrt(vector.reduce((sum, value) => sum + value * value, 0));
  return norm === 0 ? vector : vector.map((value) => value / norm);
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    throw new RangeError("Cosine similarity requires vectors of equal length");
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [index, x] of a.entries()) {
    const y = b.at(index)!;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }

  return normA === 0 || normB === 0 ? 0 : dot / Math.sqrt(normA * normB);
}
