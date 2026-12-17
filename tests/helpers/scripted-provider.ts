import type {
  LLMProvider,
  LLMRequest,
  LLMResponse,
  StreamChunk,
  ToolCall,
} from "../../src/core/types";

export const call = (
  name: string,
  args: unknown,
  id = `c-${Math.random()}`,
): ToolCall => ({
  id,
  name,
  rawArguments: typeof args === "string" ? args : JSON.stringify(args),
});

export class ScriptedProvider implements LLMProvider {
  readonly name = "scripted";
  calls: LLMRequest[] = [];
  constructor(
    private script: Array<{ content?: string; toolCalls?: ToolCall[] }>,
  ) {}

  async generate(req: LLMRequest): Promise<LLMResponse> {
    this.calls.push(structuredClone(req));
    const step = this.script.shift();
    if (!step) throw new Error("script esgotado");
    return {
      content: step.content ?? "",
      model: "scripted",
      usage: { promptTokens: 1, completionTokens: 1, totalTokens: 2 },
      toolCalls: step.toolCalls ?? [],
    };
  }

  async *stream(): AsyncGenerator<StreamChunk> {
    throw new Error("não usado");
  }
}
