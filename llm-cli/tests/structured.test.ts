import { describe, it, expect } from "vitest";
import { z } from "zod";
import { generateObject } from "../src/structured";
import { FakeProvider } from "./helpers/fake-provider";

const schema = z.object({ nome: z.string(), idade: z.number() });
const req = {
  model: "m",
  messages: [{ role: "user" as const, content: "Extraia os dados" }],
};

describe("generateObject", () => {
  it("retorna o objeto validado", async () => {
    const p = new FakeProvider([JSON.stringify({ nome: "Ana", idade: 30 })]);
    await expect(generateObject(p, req, schema)).resolves.toEqual({
      nome: "Ana",
      idade: 30,
    });
  });

  it("envia o JSON Schema ao provider", async () => {
    const p = new FakeProvider([JSON.stringify({ nome: "Ana", idade: 30 })]);
    await generateObject(p, req, schema);
    expect(p.calls[0].jsonSchema).toMatchObject({
      type: "object",
      properties: { nome: {}, idade: {} },
    });
  });

  it("tenta de novo devolvendo o erro ao modelo", async () => {
    const p = new FakeProvider([
      "isso não é json",
      JSON.stringify({ nome: "Ana", idade: 30 }),
    ]);
    const result = await generateObject(p, req, schema);

    expect(result.nome).toBe("Ana");
    expect(p.calls).toHaveLength(2);
    const retryMessages = p.calls[1].messages;
    expect(retryMessages.at(-2)).toEqual({
      role: "assistant",
      content: "isso não é json",
    });
    expect(retryMessages.at(-1)?.content).toContain("JSON inválido");
  });

  it("rejeita JSON que não bate com o schema", async () => {
    const p = new FakeProvider([
      JSON.stringify({ nome: "Ana", idade: "trinta" }),
      JSON.stringify({ nome: "Ana", idade: 30 }),
    ]);
    await expect(generateObject(p, req, schema)).resolves.toEqual({
      nome: "Ana",
      idade: 30,
    });
    expect(p.calls).toHaveLength(2);
  });

  it("falha depois de esgotar as tentativas", async () => {
    const p = new FakeProvider(["x", "y", "z"]);
    await expect(generateObject(p, req, schema, 2)).rejects.toThrow(
      "saída válida",
    );
    expect(p.calls).toHaveLength(3); // 1 tentativa + 2 retries
  });
});
