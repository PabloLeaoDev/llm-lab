import { readLines } from "../core/http";
import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  StreamChunk,
  Usage,
} from "../core/types";

export class OllamaProvider implements LLMProvider {
  readonly name = "ollama";
  constructor(private readonly baseUrl = "http://localhost:11434") {}

  private async post(req: LLMRequest, stream: boolean) {
    const res = await fetch(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: req.model,
        messages: req.messages,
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
    return { content: d.message.content, model: d.model, usage: this.usage(d) };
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
}
