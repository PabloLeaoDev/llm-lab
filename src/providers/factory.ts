import { OllamaProvider } from "./ollama";
import { OpenRouterProvider } from "./openrouter";
import type { LLMProvider } from "../core/types";

export function createProvider(name: string): LLMProvider {
  switch (name) {
    case "ollama":
      return new OllamaProvider();
    case "openrouter":
      return new OpenRouterProvider(process.env.OPENROUTER_API_KEY!);
    default:
      throw new Error(`Provider desconhecido: ${name}`);
  }
}
