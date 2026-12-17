export interface EmbeddingProvider {
  readonly dimensions: number;
  embed(texts: string[], kind: "document" | "query"): Promise<number[][]>;
}

export class OllamaEmbeddings implements EmbeddingProvider {
  readonly dimensions = 768;
  constructor(
    private model = process.env.EMBED_MODEL ?? "nomic-embed-text",
    private baseUrl = "http://localhost:11434",
  ) {}

  async embed(texts: string[], kind: "document" | "query") {
    const prefix = kind === "document" ? "search_document: " : "search_query: ";
    const res = await fetch(`${this.baseUrl}/api/embed`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        input: texts.map((t) => prefix + t),
      }),
    });
    if (!res.ok)
      throw new Error(`Ollama embed ${res.status}: ${await res.text()}`);
    const data = (await res.json()) as { embeddings: number[][] };
    return data.embeddings;
  }
}

export const toVector = (v: number[]) => `[${v.join(",")}]`;

export function cosineSimilarity(a: number[], b: number[]) {
  let dot = 0,
    na = 0,
    nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i]! * b[i]!;
    na += a[i]! ** 2;
    nb += b[i]! ** 2;
  }
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
