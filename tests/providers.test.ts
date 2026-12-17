import { describe, it, expect, vi, afterEach } from "vitest";
import { OllamaProvider } from "../src/providers/ollama";
import { OpenRouterProvider } from "../src/providers/openrouter";
import { collect, streamResponse } from "./helpers/streams";

const messages = [
  { role: "system" as const, content: "Seja breve." },
  { role: "user" as const, content: "Oi" },
];

afterEach(() => vi.unstubAllGlobals());

function mockFetch(response: Response) {
  const fn = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fn);
  return fn;
}

describe("OllamaProvider", () => {
  it("generate: monta a requisição e normaliza a resposta", async () => {
    const fetchMock = mockFetch(
      Response.json({
        model: "llama3.2",
        message: { content: "Olá!" },
        prompt_eval_count: 10,
        eval_count: 5,
      }),
    );

    const res = await new OllamaProvider().generate({
      model: "llama3.2",
      messages,
      temperature: 0.2,
      maxTokens: 50,
    });

    expect(res).toEqual({
      content: "Olá!",
      model: "llama3.2",
      toolCalls: [],
      usage: { promptTokens: 10, completionTokens: 5, totalTokens: 15 },
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:11434/api/chat");
    expect(JSON.parse(init.body)).toMatchObject({
      model: "llama3.2",
      stream: false,
      options: { temperature: 0.2, num_predict: 50 },
    });
  });

  it("stream: lê NDJSON mesmo com linha cortada no meio e devolve o uso no fim", async () => {
    const l1 =
      JSON.stringify({ message: { content: "Olá" }, done: false }) + "\n";
    const l2 =
      JSON.stringify({ message: { content: " mundo" }, done: false }) + "\n";
    const l3 =
      JSON.stringify({
        message: { content: "" },
        done: true,
        prompt_eval_count: 10,
        eval_count: 5,
      }) + "\n";
    mockFetch(streamResponse([l1.slice(0, 10), l1.slice(10) + l2, l3]));

    const chunks = await collect(
      new OllamaProvider().stream({ model: "llama3.2", messages }),
    );

    expect(chunks.map((c) => c.delta).join("")).toBe("Olá mundo");
    expect(chunks.at(-1)?.usage).toEqual({
      promptTokens: 10,
      completionTokens: 5,
      totalTokens: 15,
    });
  });

  it("lança erro legível em resposta não-OK", async () => {
    mockFetch(new Response("model not found", { status: 404 }));
    await expect(
      new OllamaProvider().generate({ model: "x", messages }),
    ).rejects.toThrow("Ollama 404");
  });
});

describe("OpenRouterProvider", () => {
  it("generate: envia Authorization e normaliza a resposta", async () => {
    const fetchMock = mockFetch(
      Response.json({
        model: "openai/gpt-4o-mini",
        choices: [{ message: { content: "Olá!" } }],
        usage: { prompt_tokens: 8, completion_tokens: 2, total_tokens: 10 },
      }),
    );

    const res = await new OpenRouterProvider("chave-falsa").generate({
      model: "openai/gpt-4o-mini",
      messages,
    });

    expect(res.content).toBe("Olá!");
    expect(res.usage).toEqual({
      promptTokens: 8,
      completionTokens: 2,
      totalTokens: 10,
    });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    expect(init.headers.Authorization).toBe("Bearer chave-falsa");
  });

  it("generate: converte jsonSchema em response_format", async () => {
    const fetchMock = mockFetch(
      Response.json({ model: "m", choices: [{ message: { content: "{}" } }] }),
    );
    await new OpenRouterProvider("k").generate({
      model: "m",
      messages,
      jsonSchema: { type: "object" },
    });
    expect(
      JSON.parse(fetchMock.mock.calls[0][1].body).response_format,
    ).toMatchObject({
      type: "json_schema",
      json_schema: { strict: true, schema: { type: "object" } },
    });
  });

  it("stream: ignora comentários SSE, para no [DONE] e entrega o uso", async () => {
    const sse = [
      ": OPENROUTER PROCESSING\n\n",
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Olá" } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [{ delta: { content: " mundo" } }] })}\n\n`,
      `data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 8, completion_tokens: 2, total_tokens: 10 } })}\n\n`,
      "data: [DONE]\n\n",
    ];
    mockFetch(streamResponse(sse));

    const chunks = await collect(
      new OpenRouterProvider("k").stream({ model: "m", messages }),
    );

    expect(chunks.map((c) => c.delta).join("")).toBe("Olá mundo");
    expect(chunks.at(-1)?.usage?.totalTokens).toBe(10);
  });
});
