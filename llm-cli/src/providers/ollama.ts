import { randomUUID } from "node:crypto";
import { readLines } from "../core/http";
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  StreamChunk,
  Usage,
} from "../core/types";
import { toWireTools } from "../core/wire";
import type { Message, ToolCall } from "../core/types";

const safeParse = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    return {};
  }
};

const toWire = (m: Message) => {
  if (m.role === "tool")
    return { role: "tool", tool_name: m.name, content: m.content };
  if (m.role === "assistant" && m.toolCalls?.length) {
    return {
      role: "assistant",
      content: m.content,
      tool_calls: m.toolCalls.map((c) => ({
        function: { name: c.name, arguments: safeParse(c.rawArguments) },
      })),
    };
  }
  return { role: m.role, content: m.content };
};

export class OllamaProvider implements LLMProvider {
  readonly name = "ollama";
  constructor(private readonly baseUrl = "http://localhost:11434") {}

  private async post(req: LLMRequest, stream: boolean) {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages.map(toWire),
        tools: toWireTools(req.tools),
        stream,
        format: req.jsonSchema,
        options: { temperature: req.temperature, num_predict: req.maxTokens },
      }),
    });
    if (!res.ok) throw new Error(`Ollama ${res.status}: ${await res.text()}`);
    return res;
  }

  private usage(d: any): Usage {
    const p = d.prompt_eval_count ?? 0,
      c = d.eval_count ?? 0;
    return { promptTokens: p, completionTokens: c, totalTokens: p + c };
  }

  async generate(req: LLMRequest): Promise<LLMResponse> {
    const d: any = await (await this.post(req, false)).json();
    return {
      content: d.message.content ?? "",
      model: d.model,
      usage: this.usage(d),
      toolCalls: this.parseToolCalls(d.message.tool_calls),
    };
  }

  async *stream(req: LLMRequest): AsyncGenerator<StreamChunk> {
    const res = await this.post(req, true);
    for await (const line of readLines(res.body!)) {
      if (!line.trim()) continue;
      const d = JSON.parse(line); // NDJSON
      yield {
        delta: d.message?.content ?? "",
        usage: d.done ? this.usage(d) : undefined,
      };
    }
  }

  parseToolCalls(raw: any[] | undefined): ToolCall[] {
    return (raw ?? []).map((c) => ({
      id: randomUUID(),
      name: c.function.name,
      rawArguments: JSON.stringify(c.function.arguments ?? {}),
    }));
  }
}
