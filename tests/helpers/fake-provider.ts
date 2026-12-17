import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  StreamChunk,
} from "../../src/core/types";

export class FakeProvider implements LLMProvider {
  readonly name = "fake";
  calls: LLMRequest[] = [];

  constructor(private responses: string[]) {}

  async generate(req: LLMRequest): Promise<LLMResponse> {
    // clone: generateObject acrescenta mensagens ao array entre as tentativas
    this.calls.push(structuredClone(req));
    const content = this.responses.shift() ?? "";
    return {
      content,
      model: "fake",
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
    };
  }

  async *stream(req: LLMRequest): AsyncGenerator<StreamChunk> {
    const { content } = await this.generate(req);
    for (const ch of content) yield { delta: ch };
  }
}
