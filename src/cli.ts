import * as readline from "node:readline/promises";
import { createProvider } from "./providers/factory";
import type { Message } from "./core/types";

const provider = createProvider(process.env.PROVIDER ?? "ollama");
const model = process.env.MODEL ?? "llama3.2";
const temperature = Number(process.env.TEMPERATURE ?? 0.7);

const history: Message[] = [
  {
    role: "system",
    content: "Você é um assistente conciso e responde em português.",
  },
];
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});
let totalTokens = 0;

while (true) {
  const q = await rl.question("\nvocê> ");
  if (q === "/sair") break;
  history.push({ role: "user", content: q });

  let answer = "";
  process.stdout.write("modelo> ");
  for await (const chunk of provider.stream({
    model,
    messages: history,
    temperature,
  })) {
    process.stdout.write(chunk.delta);
    answer += chunk.delta;
    if (chunk.usage) {
      totalTokens += chunk.usage.totalTokens;
      console.log(
        `\n[prompt ${chunk.usage.promptTokens} | resposta ${chunk.usage.completionTokens} | acumulado ${totalTokens}]`,
      );
    }
  }
  history.push({ role: "assistant", content: answer });
}
rl.close();
