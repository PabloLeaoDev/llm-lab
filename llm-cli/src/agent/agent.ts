import { z } from "zod";
import type { LLMProvider, Message, ToolCall, Usage } from "../core/types";
import { toDefinition, type Tool } from "./tool";

export type StopReason = "completed" | "max_iterations" | "repeated_call";

export interface AgentResult {
  status: StopReason;
  text: string;
  iterations: number;
  usage: Usage;
}

export type AgentEvent =
  | { type: "thought"; text: string }
  | { type: "tool_call"; name: string; args: string }
  | { type: "approval"; name: string; approved: boolean }
  | { type: "tool_result"; name: string; ok: boolean; content: string };

export interface ApprovalRequest {
  tool: string;
  args: unknown;
}

export interface AgentConfig {
  provider: LLMProvider;
  model: string;
  tools: Tool<any>[];
  systemPrompt: string;
  approve: (req: ApprovalRequest) => Promise<boolean>;
  onEvent?: (e: AgentEvent) => void;
  temperature?: number;
  maxIterations?: number;
  maxRepeatedCalls?: number;
}

const stable = (v: unknown): string =>
  Array.isArray(v)
    ? `[${v.map(stable).join(",")}]`
    : v && typeof v === "object"
      ? `{${Object.entries(v as object)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, x]) => `${JSON.stringify(k)}:${stable(x)}`)
          .join(",")}}`
      : JSON.stringify(v);

const fingerprint = (c: ToolCall) => {
  try {
    return `${c.name}:${stable(JSON.parse(c.rawArguments))}`;
  } catch {
    return `${c.name}:${c.rawArguments}`;
  }
};

async function withRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  baseMs = 500,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      const transient = /\b(429|500|502|503|504)\b/.test(String(err));
      if (!transient || attempt >= retries) throw err;
      await new Promise((r) => setTimeout(r, baseMs * 2 ** attempt));
    }
  }
}

const withReason = (t: Tool<any>) =>
  (t.schema as z.ZodObject).extend({
    reason: z
      .string()
      .min(5)
      .describe("Uma frase: por que você precisa desta ferramenta agora"),
  });

const isEmpty = (obj: Object) => {
  if (obj == null) return true;
  return Object.keys(obj).length === 0 && obj.constructor === Object;
};

export class Agent {
  private messages: Message[];
  private tools: Map<string, Tool<any>>;
  private definitions;

  constructor(private cfg: AgentConfig) {
    this.messages = [{ role: "system", content: cfg.systemPrompt }];
    this.tools = new Map(cfg.tools.map((t) => [t.name, t]));
    this.definitions = cfg.tools.map((t) =>
      toDefinition({ ...t, schema: withReason(t) }),
    );
  }

  private emit(e: AgentEvent) {
    this.cfg.onEvent?.(e);
  }

  async run(userInput: string): Promise<AgentResult> {
    const {
      provider,
      model,
      temperature = 0,
      maxIterations = 8,
      maxRepeatedCalls = 2,
    } = this.cfg;
    this.messages.push({ role: "user", content: userInput });

    const seen = new Map<string, number>();
    const usage: Usage = {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
    };

    const stop = (
      status: StopReason,
      text: string,
      iterations: number,
    ): AgentResult => {
      this.messages.push({
        role: "assistant",
        content: `(execução interrompida: ${status})`,
      });
      return { status, text, iterations, usage };
    };

    for (let i = 1; i <= maxIterations; i++) {
      const res = await withRetry(() =>
        provider.generate({
          model,
          temperature,
          messages: this.messages,
          tools: this.definitions,
        }),
      );
      usage.promptTokens += res.usage.promptTokens;
      usage.completionTokens += res.usage.completionTokens;
      usage.totalTokens += res.usage.totalTokens;

      const calls = res.toolCalls ?? [];

      if (calls.length === 0) {
        this.messages.push({ role: "assistant", content: res.content });
        return { status: "completed", text: res.content, iterations: i, usage };
      }

      if (i === maxIterations)
        return stop("max_iterations", "Limite de iterações atingido.", i);

      const repeated = calls.find((c) => {
        const key = fingerprint(c);
        seen.set(key, (seen.get(key) ?? 0) + 1);
        return seen.get(key)! > maxRepeatedCalls;
      });
      if (repeated)
        return stop("repeated_call", `Chamada repetida: ${repeated.name}`, i);

      if (res.content) this.emit({ type: "thought", text: res.content });
      this.messages.push({
        role: "assistant",
        content: res.content,
        toolCalls: calls,
      });
      for (const call of calls) {
        const { content, ok } = await this.execute(call);
        this.emit({ type: "tool_result", name: call.name, ok, content });
        this.messages.push({
          role: "tool",
          toolCallId: call.id,
          name: call.name,
          content,
        });
      }
    }
    throw new Error("inalcançável");
  }

  private async execute(
    call: ToolCall,
  ): Promise<{ content: string; ok: boolean }> {
    const fail = (error: string) => ({
      ok: false,
      content: JSON.stringify({ ok: false, error }),
    });
    this.emit({ type: "tool_call", name: call.name, args: call.rawArguments });

    const tool = this.tools.get(call.name);
    if (!tool)
      return fail(
        `Ferramenta desconhecida: ${call.name}. Disponíveis: ${[...this.tools.keys()].join(", ")}`,
      );

    let raw: unknown;
    try {
      raw = JSON.parse(call.rawArguments || "{}");
    } catch {
      return fail("Os argumentos não são um JSON válido.");
    }

    const parsed = withReason(tool).safeParse(raw);
    if (!parsed.success)
      return fail(`Argumentos inválidos:\n${z.prettifyError(parsed.error)}`);
    const { reason, ...args } = parsed.data;
    if (reason && !isEmpty(reason))
      this.emit({ type: "thought", text: reason as string });

    if (tool.requiresApproval) {
      const approved = await this.cfg.approve({
        tool: tool.name,
        args,
      });
      this.emit({ type: "approval", name: tool.name, approved });
      if (!approved)
        return fail(
          "O usuário NÃO aprovou esta ação. Nada foi alterado. Não tente de novo sem que ele peça.",
        );
    }

    try {
      const data = await tool.execute(args);
      return { ok: true, content: JSON.stringify({ ok: true, data }) };
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err));
    }
  }
}
