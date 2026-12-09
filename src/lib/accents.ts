export const ACCENTS = [
  { id: "green", name: "Goblin green", swatch: "#2f6b3a" },
  { id: "ocean", name: "Ocean blue", swatch: "#1f5fa8" },
  { id: "lagoon", name: "Lagoon teal", swatch: "#0b6b6b" },
  { id: "grape", name: "Grape purple", swatch: "#6a3fa0" },
  { id: "berry", name: "Berry pink", swatch: "#a3305b" },
  { id: "ember", name: "Ember orange", swatch: "#a2451a" },
] as const;
export type Accent = (typeof ACCENTS)[number]["id"];
export const isAccent = (v: unknown): v is Accent => ACCENTS.some((a) => a.id === v);
