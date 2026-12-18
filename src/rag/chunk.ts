export function chunkText(
  text: string,
  maxChars = 800,
  overlap = 150,
): string[] {
  maxChars = process.env.MAX_CHARS_CHUNK
    ? Number(process.env.MAX_CHARS_CHUNK)
    : maxChars;
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);
  const chunks: string[] = [];
  let current = "";

  for (const p of paragraphs) {
    if (current && current.length + p.length + 2 > maxChars) {
      chunks.push(current);
      current = current.slice(-overlap) + "\n\n" + p;
    } else {
      current = current ? `${current}\n\n${p}` : p;
    }
    while (current.length > maxChars * 1.5) {
      chunks.push(current.slice(0, maxChars));
      current = current.slice(maxChars - overlap);
    }
  }
  if (current) chunks.push(current);
  return chunks;
}
