import type { ToolDefinition } from "./types";

export const toWireTools = (tools?: ToolDefinition[]) =>
  tools?.length
    ? tools.map((t) => ({
        type: "function",
        function: {
          name: t.name,
          description: t.description,
          parameters: t.parameters,
        },
      }))
    : undefined;
