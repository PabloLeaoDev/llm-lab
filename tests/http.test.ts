import { describe, it, expect } from "vitest";
import { readLines } from "../src/core/http";
import { collect, streamResponse } from "./helpers/streams";

describe("readLines", () => {
  it("junta linhas partidas entre chunks", async () => {
    const res = streamResponse(["linha 1\nlin", "ha 2\nlinha 3"]);
    expect(await collect(readLines(res.body!))).toEqual([
      "linha 1",
      "linha 2",
      "linha 3",
    ]);
  });

  it("não corrompe um caractere UTF-8 partido entre chunks", async () => {
    const bytes = new TextEncoder().encode("ação\n");
    const res = streamResponse([bytes.slice(0, 2), bytes.slice(2)]);
    expect(await collect(readLines(res.body!))).toEqual(["ação"]);
  });
});
