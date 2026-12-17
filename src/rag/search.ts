import { pool } from "../infra/db";
import { toVector, type EmbeddingProvider } from "./embeddings";

export type SearchMode = "vector" | "keyword" | "hybrid";

export interface Hit {
  id: number;
  content: string;
  title: string;
  source: string;
  chunkIndex: number;
  score: number;
}

export interface SearchOptions {
  mode?: SearchMode | undefined;
  k?: number | undefined;
  company?: string | undefined;
}

const SELECT = `c.id, c.content, c.chunk_index AS "chunkIndex", d.title, d.source`;

async function vectorSearch(
  qVec: string,
  k: number,
  company?: string,
): Promise<Hit[]> {
  // cosine similarity
  const { rows } = await pool.query(
    `SELECT ${SELECT}, 1 - (c.embedding <=> $1::vector) AS score
     FROM chunks c JOIN documents d ON d.id = c.document_id
     WHERE ($3::text IS NULL OR d.company = $3)
     ORDER BY c.embedding <=> $1::vector
     LIMIT $2`,
    [qVec, k, company ?? null],
  );
  return rows;
}

async function keywordSearch(
  query: string,
  k: number,
  company?: string,
): Promise<Hit[]> {
  // websearch_to_tsquery requires all terms (AND). Swap & for | makes the search more tolerant
  const { rows } = await pool.query(
    `WITH q AS (
       SELECT replace(websearch_to_tsquery('portuguese', $1)::text, '&', '|')::tsquery AS query
     )
     SELECT ${SELECT}, ts_rank_cd(c.fts, q.query) AS score
     FROM chunks c JOIN documents d ON d.id = c.document_id, q
     WHERE c.fts @@ q.query AND ($3::text IS NULL OR d.company = $3)
     ORDER BY score DESC
     LIMIT $2`,
    [query, k, company ?? null],
  );
  return rows;
}

async function hybridSearch(
  query: string,
  qVec: string,
  k: number,
  company?: string,
): Promise<Hit[]> {
  const { rows } = await pool.query(
    `WITH q AS (
       SELECT replace(websearch_to_tsquery('portuguese', $1)::text, '&', '|')::tsquery AS query
     ),
     semantic AS (
       SELECT c.id, row_number() OVER (ORDER BY c.embedding <=> $2::vector) AS rank
       FROM chunks c JOIN documents d ON d.id = c.document_id
       WHERE ($4::text IS NULL OR d.company = $4)
       ORDER BY c.embedding <=> $2::vector
       LIMIT 20
     ),
     keyword AS (
       SELECT c.id, row_number() OVER (ORDER BY ts_rank_cd(c.fts, q.query) DESC) AS rank
       FROM chunks c JOIN documents d ON d.id = c.document_id, q
       WHERE c.fts @@ q.query AND ($4::text IS NULL OR d.company = $4)
       ORDER BY ts_rank_cd(c.fts, q.query) DESC
       LIMIT 20
     )
     SELECT ${SELECT},
            coalesce(1.0 / (60 + semantic.rank), 0) + coalesce(1.0 / (60 + keyword.rank), 0) AS score
     FROM semantic
     FULL OUTER JOIN keyword ON keyword.id = semantic.id
     JOIN chunks c ON c.id = coalesce(semantic.id, keyword.id)
     JOIN documents d ON d.id = c.document_id
     ORDER BY score DESC
     LIMIT $3`,
    [query, qVec, k, company ?? null],
  );
  return rows;
}

export async function search(
  embedder: EmbeddingProvider,
  query: string,
  opts: SearchOptions = {},
): Promise<Hit[]> {
  const { mode = "hybrid", k = 4, company } = opts;
  if (mode === "keyword") return keywordSearch(query, k, company);
  const [vec] = await embedder.embed([query], "query");
  return mode === "vector"
    ? vectorSearch(toVector(vec!), k, company)
    : hybridSearch(query, toVector(vec!), k, company);
}
