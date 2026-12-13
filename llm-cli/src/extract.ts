import { z } from "zod";
import { createProvider } from "./providers/factory";
import { generateObject } from "./structured";

const Ticket = z.object({
  categoria: z.enum(["bug", "feature", "duvida"]),
  urgencia: z.number().int().min(1).max(5),
  resumo: z.string().max(120),
});

const provider = createProvider(process.env.PROVIDER ?? "ollama");
const texto =
  process.argv[2] ??
  "O botão de pagamento some no Safari e os clientes não conseguem comprar!";

const ticket = await generateObject(
  provider,
  {
    model: process.env.MODEL ?? "llama3.2",
    temperature: 0,
    messages: [
      {
        role: "system",
        content: "Classifique o chamado de suporte. Responda apenas com JSON.",
      },
      { role: "user", content: texto },
    ],
  },
  Ticket,
);

console.log(ticket);
