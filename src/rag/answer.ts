import type { LLMProvider } from "../core/types";
import type { EmbeddingProvider } from "./embeddings";
import { search, type SearchOptions } from "./search";

const SYSTEM = `Responda em português usando SOMENTE os trechos fornecidos.
- Cite a fonte de cada afirmação com o número do trecho, como [1].
- Se os trechos não contiverem a resposta, diga exatamente: "Não encontrei essa informação nos documentos."
- Não use conhecimento próprio para completar lacunas.`;

export async function answer(
  embedder: EmbeddingProvider,
  llm: LLMProvider,
  model: string,
  question: string,
  opts: SearchOptions = {},
) {
  const hits = await search(embedder, question, opts);
  if (hits.length === 0) {
    return {
      answer: "Não encontrei essa informação nos documentos.",
      sources: [],
      hits,
    };
  }

  const context = hits
    .map(
      (h, i) =>
        `[${i + 1}] (${h.title}, ${h.source}, trecho ${h.chunkIndex})\n${h.content}`,
    )
    .join("\n\n");

  const res = await llm.generate({
    model,
    temperature: 0,
    messages: [
      { role: "system", content: SYSTEM },
      {
        role: "user",
        content: `Trechos:\n\n${context}\n\nPergunta: ${question}`,
      },
    ],
  });

  return {
    answer: res.content,
    sources: hits.map((h, i) => ({
      ref: i + 1,
      title: h.title,
      source: h.source,
      chunkIndex: h.chunkIndex,
      score: h.score,
    })),
    usage: res.usage,
  };
}
