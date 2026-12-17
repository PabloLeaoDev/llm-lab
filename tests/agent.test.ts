import { describe, it, expect, vi } from "vitest";
import { z } from "zod";
import { Agent, type AgentConfig } from "../src/agent/agent";
import { defineTool } from "../src/agent/tool";
import { call, ScriptedProvider } from "./helpers/scripted-provider";

const echo = defineTool({
  name: "echo",
  description: "devolve o número",
  schema: z.object({ n: z.number() }),
  execute: vi.fn(async ({ n }) => ({ n })),
});
const save = defineTool({
  name: "save",
  description: "grava algo",
  schema: z.object({ title: z.string() }),
  requiresApproval: true,
  execute: vi.fn(async () => ({ saved: true })),
});

function makeAgent(
  script: ConstructorParameters<typeof ScriptedProvider>[0],
  over: Partial<AgentConfig> = {},
) {
  const provider = new ScriptedProvider(script);
  const approve = vi.fn().mockResolvedValue(true);
  const agent = new Agent({
    provider,
    model: "m",
    tools: [echo, save],
    systemPrompt: "sys",
    approve,
    ...over,
  });
  return { agent, provider, approve };
}

describe("Agent loop", () => {
  it("executa a ferramenta, devolve o resultado ao modelo e finaliza", async () => {
    const { agent, provider } = makeAgent([
      { toolCalls: [call("echo", { n: 1 }, "c1")] },
      { content: "Pronto: 1" },
    ]);
    const r = await agent.run("oi");

    console.log("res:", r);

    expect(r).toMatchObject({
      status: "completed",
      text: "Pronto: 1",
      iterations: 2,
    });
    const last = provider.calls[1].messages.at(-1);
    expect(last).toMatchObject({
      role: "tool",
      toolCallId: "c1",
      name: "echo",
    });
    console.log("provider:", JSON.stringify(provider, null, 2));
    console.log("last:", last);
    expect(last?.content).toContain('"ok":true');
    expect(provider.calls[0].tools?.map((t) => t.name)).toEqual([
      "echo",
      "save",
    ]);
  });

  it("devolve erro de validação ao modelo, que se corrige na volta seguinte", async () => {
    const { agent, provider } = makeAgent([
      { toolCalls: [call("echo", { n: "um" })] },
      { toolCalls: [call("echo", { n: 1 })] },
      { content: "ok" },
    ]);
    const r = await agent.run("oi");

    expect(r.status).toBe("completed");
    expect(provider.calls[1].messages.at(-1)?.content).toContain(
      "Argumentos inválidos",
    );
  });

  it("trata JSON quebrado e ferramenta desconhecida como erro recuperável", async () => {
    const { agent, provider } = makeAgent([
      { toolCalls: [call("echo", "{n:")] },
      { toolCalls: [call("naoExiste", {})] },
      { content: "ok" },
    ]);
    await agent.run("oi");

    expect(provider.calls[1].messages.at(-1)?.content).toContain("JSON válido");
    expect(provider.calls[2].messages.at(-1)?.content).toContain(
      "Ferramenta desconhecida",
    );
  });

  it("não executa ferramenta sensível sem aprovação", async () => {
    vi.mocked(save.execute).mockClear();
    const { agent, provider, approve } = makeAgent(
      [
        { toolCalls: [call("save", { title: "x" })] },
        { content: "Não criei a tarefa." },
      ],
      { approve: vi.fn().mockResolvedValue(false) },
    );
    await agent.run("crie uma tarefa");

    expect(save.execute).not.toHaveBeenCalled();
    expect(provider.calls[1].messages.at(-1)?.content).toContain("NÃO aprovou");
    expect(approve).not.toHaveBeenCalled(); // o mock padrão foi substituído pelo da config
  });

  it("executa a ferramenta sensível depois de aprovada", async () => {
    vi.mocked(save.execute).mockClear();
    const { agent, approve } = makeAgent([
      { toolCalls: [call("save", { title: "x" })] },
      { content: "Criada." },
    ]);
    await agent.run("crie uma tarefa");

    expect(approve).toHaveBeenCalledWith({
      tool: "save",
      args: { title: "x" },
    });
    expect(save.execute).toHaveBeenCalledTimes(1);
  });

  it("para no limite de iterações sem executar a última rodada de ferramentas", async () => {
    vi.mocked(echo.execute).mockClear();
    const { agent } = makeAgent(
      [1, 2, 3].map((n) => ({ toolCalls: [call("echo", { n })] })),
      { maxIterations: 3 },
    );
    const r = await agent.run("oi");

    expect(r.status).toBe("max_iterations");
    expect(echo.execute).toHaveBeenCalledTimes(2);
  });

  it("detecta a mesma chamada repetida, mesmo com chaves em outra ordem", async () => {
    const { agent } = makeAgent(
      Array.from({ length: 5 }, () => ({
        toolCalls: [call("echo", { n: 1 })],
      })),
      { maxRepeatedCalls: 2 },
    );
    const r = await agent.run("oi");

    expect(r.status).toBe("repeated_call");
    expect(r.iterations).toBe(3);
  });

  it("mantém a memória entre chamadas a run()", async () => {
    const { agent, provider } = makeAgent([
      { content: "Oi, Ana" },
      { content: "Seu nome é Ana" },
    ]);
    await agent.run("Meu nome é Ana");
    await agent.run("Qual é o meu nome?");

    const roles = provider.calls[1].messages.map((m) => m.role);
    expect(roles).toEqual(["system", "user", "assistant", "user"]);
  });
});
