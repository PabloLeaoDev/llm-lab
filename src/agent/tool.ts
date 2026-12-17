import { z } from "zod";
import type { ToolDefinition } from "../core/types";

export interface Tool<S extends z.ZodType = z.ZodType> {
  name: string;
  description: string;
  schema: S;
  requiresApproval?: boolean;
  execute(args: z.infer<S>): Promise<unknown>;
}

export const defineTool = <S extends z.ZodType>(tool: Tool<S>): Tool<S> => tool;

export function toDefinition(tool: Tool<any>): ToolDefinition {
  const { $schema, ...parameters } = z.toJSONSchema(tool.schema) as Record<
    string,
    unknown
  >;
  return { name: tool.name, description: tool.description, parameters };
}
