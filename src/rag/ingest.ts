import { pool } from "../infra/db";
import { chunkText } from "./chunk";
import { toVector, type EmbeddingProvider } from "./embeddings";

export async function ingest(
  embedder: EmbeddingProvider,
  doc: {
    title: string;
    source: string;
    content: string;
    company?: string | undefined;
  },
) {
  const chunks = chunkText(doc.content);
  const vectors = await embedder.embed(chunks, "document");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      "INSERT INTO documents (title, source, company) VALUES ($1, $2, $3) RETURNING id",
      [doc.title, doc.source, doc.company ?? null],
    );
    const documentId = rows[0].id as number;
    for (let i = 0; i < chunks.length; i++) {
      await client.query(
        "INSERT INTO chunks (document_id, chunk_index, content, embedding) VALUES ($1, $2, $3, $4::vector)",
        [documentId, i, chunks[i], toVector(vectors[i]!)],
      );
    }
    await client.query("COMMIT");
    return { documentId, chunks: chunks.length };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}
