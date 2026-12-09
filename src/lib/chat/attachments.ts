interface ReadyFile { name: string; text: string }

export const packMessage = (text: string, files: ReadyFile[]) =>
  [text, ...files.map((a) => `<attachment name="${a.name.replace(/["<>]/g, "")}">\n${a.text}\n</attachment>`)].filter(Boolean).join("\n\n");

export function unpackMessage(content: string): { text: string; files: string[] } {
  const files: string[] = [];
  const text = String(content).replace(/\n*<attachment name="([^"]*)">[\s\S]*?<\/attachment>/g, (_, n: string) => { files.push(n); return ""; }).trim();
  return { text, files };
}

export function replaceText(content: string, text: string): string {
  const files = String(content).match(/<attachment name="[^"]*">[\s\S]*?<\/attachment>/g) || [];
  return [text.trim(), ...files].filter(Boolean).join("\n\n");
}
