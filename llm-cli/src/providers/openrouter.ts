import { readLines } from "../core/http";
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  StreamChunk,
  Usage,
} from "../core/types";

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
        messages: req.messages,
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
    return {
      content: d.choices[0].message.content,
      model: d.model,
      usage: this.usage(d.usage),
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
}
