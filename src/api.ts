import { Hono } from "hono";
import { serve } from "@hono/node-server";
import { z } from "zod";
import { createProvider } from "./providers/factory";
import { OllamaEmbeddings } from "./rag/embeddings";
import { ingest } from "./rag/ingest";
import { search } from "./rag/search";
import { answer } from "./rag/answer";

const app = new Hono();
const embedder = new OllamaEmbeddings();
const llm = createProvider(process.env.PROVIDER ?? "ollama");
const model = process.env.MODEL ?? "llama3.2";

const DocumentInput = z.object({
  title: z.string().min(1),
  source: z.string().min(1),
  content: z.string().min(1),
  company: z.string().optional(),
});

const AskInput = z.object({
  question: z.string().min(1),
  mode: z.enum(["vector", "keyword", "hybrid"]).optional(),
  k: z.number().int().min(1).max(20).optional(),
  company: z.string().optional(),
});

app.post("/documents", async (c) => {
  const parsed = DocumentInput.safeParse(await c.req.json());
  if (!parsed.success)
    return c.json({ error: z.prettifyError(parsed.error) }, 400);
  return c.json(await ingest(embedder, parsed.data), 201);
});

app.post("/search", async (c) => {
  const parsed = AskInput.safeParse(await c.req.json());
  if (!parsed.success)
    return c.json({ error: z.prettifyError(parsed.error) }, 400);
  const { question, ...opts } = parsed.data;
  return c.json(await search(embedder, question, opts));
});

app.post("/ask", async (c) => {
  const parsed = AskInput.safeParse(await c.req.json());
  if (!parsed.success)
    return c.json({ error: z.prettifyError(parsed.error) }, 400);
  const { question, ...opts } = parsed.data;
  return c.json(await answer(embedder, llm, model, question, opts));
});

serve({ fetch: app.fetch, port: 3000 }, () =>
  console.log("RAG em http://localhost:3000"),
);
