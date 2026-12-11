import { z } from "zod";
import type { LLMProvider, LLMRequest } from "./core/types";

export async function generateObject<T extends z.ZodType>(
  provider: LLMProvider,
  req: Omit<LLMRequest, "jsonSchema">,
  schema: T,
  maxRetries = 2,
): Promise<z.infer<T>> {
  const jsonSchema = z.toJSONSchema(schema);
  const messages = [...req.messages];
  for (let i = 0; i <= maxRetries; i++) {
    const res = await provider.generate({ ...req, messages, jsonSchema });
    try {
      return schema.parse(JSON.parse(res.content));
    } catch (err) {
      // devolve o erro ao modelo para ele se corrigir
      messages.push(
        { role: "assistant", content: res.content },
        {
          role: "user",
          content: `JSON inválido: ${String(err)}. Responda só com JSON válido.`,
        },
      );
    }
  }
  throw new Error("O modelo não produziu uma saída válida.");
}
