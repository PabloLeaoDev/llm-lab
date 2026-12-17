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

const toWire = (m: Message) => {
  if (m.role === "tool")
    return { role: "tool", tool_call_id: m.toolCallId, content: m.content };
  if (m.role === "assistant" && m.toolCalls?.length) {
    return {
      role: "assistant",
      content: m.content || null,
      tool_calls: m.toolCalls.map((c) => ({
        id: c.id,
        type: "function",
        function: { name: c.name, arguments: c.rawArguments },
      })),
    };
  }
  return { role: m.role, content: m.content };
};

export class OpenRouterProvider implements LLMProvider {
  readonly name = "openrouter";
  constructor(
    private readonly apiKey: string,
    private readonly baseUrl = "https://openrouter.ai/api/v1",
  ) {}

  private async post(req: LLMRequest, stream: boolean) {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: req.model, // ex.: "openai/gpt-4o-mini"
        messages: req.messages.map(toWire),
        tools: toWireTools(req.tools),
        temperature: req.temperature,
        max_tokens: req.maxTokens,
        stream,
        ...(req.jsonSchema && {
          response_format: {
            type: "json_schema",
            json_schema: {
              name: "output",
              strict: true,
              schema: req.jsonSchema,
            },
          },
        }),
      }),
    });
    if (!res.ok)
      throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);
    return res;
  }

  private usage(u: any): Usage {
    return {
      promptTokens: u?.prompt_tokens ?? 0,
      completionTokens: u?.completion_tokens ?? 0,
      totalTokens: u?.total_tokens ?? 0,
    };
  }

  async generate(req: LLMRequest): Promise<LLMResponse> {
    const d: any = await (await this.post(req, false)).json();
    const msg = d.choices[0].message;
    return {
      content: msg.content ?? "",
      model: d.model,
      usage: this.usage(d.usage),
      toolCalls: this.parseToolCalls(msg.tool_calls),
    };
  }

  async *stream(req: LLMRequest): AsyncGenerator<StreamChunk> {
    const res = await this.post(req, true);
    for await (const line of readLines(res.body!)) {
      if (!line.startsWith("data: ")) continue; // ignora comentários SSE
      const payload = line.slice(6).trim();
      if (payload === "[DONE]") return;
      const d = JSON.parse(payload);
      yield {
        delta: d.choices?.[0]?.delta?.content ?? "",
        usage: d.usage ? this.usage(d.usage) : undefined,
      };
    }
  }

  parseToolCalls(raw: any[] | undefined): ToolCall[] {
    return (raw ?? []).map((c) => ({
      id: c.id,
      name: c.function.name,
      rawArguments: c.function.arguments || "{}",
    }));
  }
}
