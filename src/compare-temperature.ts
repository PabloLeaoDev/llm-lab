import { createProvider } from "./providers/factory";

const provider = createProvider(process.env.PROVIDER ?? "ollama");
const model = process.env.MODEL ?? "llama3.2";
const prompt =
  process.argv[2] ??
  "Sugira um nome para uma startup de entrega de comida saudável.";
const temperatures = (process.env.TEMPS ?? "0,0.7,1.5").split(",").map(Number);
const runs = Number(process.env.RUNS ?? 5);
const maxTokens = Number(process.env.MAX_TOKENS ?? 80);

// Similaridade de Jaccard sobre o conjunto de palavras: 1 = mesmas palavras, 0 = nenhuma em comum
const words = (s: string) => new Set(s.toLowerCase().match(/\p{L}+/gu) ?? []);
function jaccard(a: Set<string>, b: Set<string>) {
  const inter = [...a].filter((w) => b.has(w)).length;
  const union = new Set([...a, ...b]).size;
  return union === 0 ? 1 : inter / union;
}
function avgPairwiseSimilarity(texts: string[]) {
  const sets = texts.map(words);
  let sum = 0,
    pairs = 0;
  for (let i = 0; i < sets.length; i++)
    for (let j = i + 1; j < sets.length; j++) {
      sum += jaccard(sets[i]!, sets[j]!);
      pairs++;
    }
  return pairs ? sum / pairs : 1;
}

console.log(
  `Provider: ${provider.name} | modelo: ${model} | ${runs} execuções por temperatura`,
);
console.log(`Prompt: ${prompt}\n`);

const summary: Record<
  string,
  { distintas: string; similaridade: string; tokensResposta: string }
> = {};

for (const temperature of temperatures) {
  const texts: string[] = [];
  let completionTokens = 0;

  for (let i = 0; i < runs; i++) {
    const res = await provider.generate({
      model,
      temperature,
      maxTokens,
      messages: [
        { role: "system", content: "Responda em no máximo duas frases." },
        { role: "user", content: prompt },
      ],
    });
    texts.push(res.content.trim());
    completionTokens += res.usage.completionTokens;
  }

  console.log(`--- temperature ${temperature} ---`);
  texts.forEach((t, i) => console.log(`${i + 1}. ${t.replace(/\s+/g, " ")}`));
  console.log();

  summary[`T=${temperature}`] = {
    distintas: `${new Set(texts).size}/${runs}`,
    similaridade: avgPairwiseSimilarity(texts).toFixed(2),
    tokensResposta: (completionTokens / runs).toFixed(0),
  };
}

console.table(summary);
