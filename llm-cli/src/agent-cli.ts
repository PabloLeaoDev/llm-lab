import * as readline from "node:readline/promises";
import { Agent, type AgentEvent } from "./agent/agent";
import { allTools } from "./agent/tools";
import { createProvider } from "./providers/factory";

const SYSTEM_PROMPT = `Você é um assistente com acesso a ferramentas. Responda em português.
- Perguntas gerais (conhecimento comum, explicações, conversa): responda direto, SEM ferramentas.
- searchDocuments: apenas para políticas, processos e documentos internos da empresa.
- getDatabaseRecord: apenas quando o usuário informar o id de um cliente.
- getCurrentDate: apenas quando a resposta depender da data ou da hora atual.
- Se uma busca não retornar resultados, NÃO repita a busca: diga que não encontrou nos documentos internos e, se souber, responda com conhecimento geral, deixando claro que isso não vem dos documentos.
- Se uma ferramenta devolver erro, corrija os argumentos uma vez ou explique o problema.
- Para registrar uma tarefa, use createTask (o usuário precisa aprovar).`;

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const log = (e: AgentEvent) => {
  if (e.type === "thought") console.log(`  💭 ${e.text}`);
  if (e.type === "tool_call") console.log(`  🔧 ${e.name}(${e.args})`);
  if (e.type === "approval")
    console.log(`  ${e.approved ? "✅ aprovado" : "⛔ negado"}`);
  if (e.type === "tool_result")
    console.log(`  ↩️  ${e.ok ? "ok" : "ERRO"}: ${e.content.slice(0, 200)}`);
};

const agent = new Agent({
  provider: createProvider(process.env.PROVIDER ?? "ollama"),
  model: process.env.MODEL ?? "llama3.2",
  tools: allTools,
  systemPrompt: SYSTEM_PROMPT,
  onEvent: log,
  approve: async ({ tool, args }) => {
    const answer = await rl.question(
      `\n⚠️  Aprovar ${tool}(${JSON.stringify(args)})? [s/N] `,
    );
    return answer.trim().toLowerCase() === "s";
  },
});

while (true) {
  const q = await rl.question("\nvocê> ");
  if (q === "/sair") break;
  try {
    const r = await agent.run(q);
    console.log(`\nagente> ${r.text}`);
    console.log(
      `[${r.status} | ${r.iterations} volta(s) | ${r.usage.totalTokens} tokens]`,
    );
  } catch (err) {
    console.error(
      `\nFalha ao falar com o modelo: ${err instanceof Error ? err.message : err}`,
    );
  }
}
rl.close();
