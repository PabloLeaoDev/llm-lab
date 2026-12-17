import { readFile, writeFile } from "node:fs/promises";
import { z } from "zod";
import { defineTool } from "./tool";

// ====== MOCK DATA ======
const DOCS = [
  {
    id: "doc-1",
    title: "Política de reembolso",
    text: "Reembolsos podem ser solicitados em até 7 dias após a compra.",
  },
  {
    id: "doc-2",
    title: "Guia de onboarding",
    text: "Novos clientes recebem acesso ao painel em até 24 horas.",
  },
  {
    id: "doc-3",
    title: "SLA de suporte",
    text: "Chamados críticos são respondidos em até 2 horas úteis.",
  },
];

const RECORDS = new Map([
  [1, { id: 1, nome: "Ana Souza", plano: "pro", status: "ativo" }],
  [2, { id: 2, nome: "Bruno Lima", plano: "free", status: "inadimplente" }],
]);
// =======================

const TASKS_FILE = process.env.TASKS_FILE ?? "tasks.json";

export const getCurrentDate = defineTool({
  name: "getCurrentDate",
  description:
    "Retorna a data e a hora atuais. Use sempre que a resposta depender de 'hoje' ou 'agora'.",
  schema: z.object({}),
  async execute() {
    return {
      iso: new Date().toISOString(),
      local: new Date().toLocaleString("pt-BR"),
    };
  },
});

export const searchDocuments = defineTool({
  name: "searchDocuments",
  description:
    "Busca documentos internos por palavras-chave. Retorna até 3 trechos.",
  schema: z.object({
    query: z.string().min(2).describe("palavras-chave da busca"),
  }),
  async execute({ query }) {
    const terms = query.toLowerCase().split(/\s+/);
    const results = DOCS.map((d) => ({
      ...d,
      score: terms.filter((t) =>
        `${d.title} ${d.text}`.toLowerCase().includes(t),
      ).length,
    }))
      .filter((d) => d.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);

    return results.length
      ? results
      : {
          results: [],
          note: "Nenhum documento encontrado. Não repita a busca.",
        };
  },
});

export const getDatabaseRecord = defineTool({
  name: "getDatabaseRecord",
  description: "Busca um registro de cliente pelo id numérico.",
  schema: z.object({ id: z.number().int().positive() }),
  async execute({ id }) {
    const record = RECORDS.get(id);
    if (!record) throw new Error(`Registro ${id} não encontrado`);
    return record;
  },
});

export const createTask = defineTool({
  name: "createTask",
  description: "Cria uma tarefa persistente. Exige aprovação humana.",
  schema: z.object({
    title: z.string().min(3).max(100),
    description: z.string().min(3),
  }),
  requiresApproval: true,
  async execute({ title, description }) {
    let tasks: unknown[] = [];
    try {
      tasks = JSON.parse(await readFile(TASKS_FILE, "utf8"));
    } catch {}
    const task = {
      id: tasks.length + 1,
      title,
      description,
      createdAt: new Date().toISOString(),
    };
    await writeFile(TASKS_FILE, JSON.stringify([...tasks, task], null, 2));
    return task;
  },
});

export const allTools = [
  getCurrentDate,
  searchDocuments,
  getDatabaseRecord,
  createTask,
];
