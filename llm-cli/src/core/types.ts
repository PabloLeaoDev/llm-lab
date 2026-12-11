export type Role = "system" | "user" | "assistant";
export interface Message {
  role: Role;
  content: string;
}

export interface LLMRequest {
  model: string;
  messages: Message[];
  temperature?: number;
  maxTokens?: number;
  jsonSchema?: object;
}
export interface Usage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}
export interface LLMResponse {
  content: string;
  model: string;
  usage: Usage;
}
export interface StreamChunk {
  delta: string;
  usage?: Usage | undefined;
}

export interface LLMProvider {
  readonly name: string;
  generate(request: LLMRequest): Promise<LLMResponse>;
  stream(request: LLMRequest): AsyncGenerator<StreamChunk>;
}
