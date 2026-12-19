export type Substance = "solid" | "liquid" | "gas" | "designed";

export type Slot = "action" | "material" | "setting" | "atmosphere" | "performance";

export type Source = { label: string; url: string };

export const SOURCES = {
  elevenlabsGuide: {
    label: "ElevenLabs · Sound effects prompting guide",
    url: "https://elevenlabs.io/docs/overview/capabilities/sound-effects",
  },
  elevenlabsHelp: {
    label: "ElevenLabs · How do I prompt for sound effects?",
    url: "https://elevenlabs.io/docs/help-center/product/core-capabilities/sound-effects/how-do-i-prompt-for-sound-effects",
  },
  gaver: {
    label: "Gaver (1993) · What in the world do we hear?",
    url: "https://doi.org/10.1207/s15326969eco0501_1",
  },
} as const satisfies Record<string, Source>;

export const SLOTS: Record<Slot, { label: string; hint: string; source: Source }> = {
  action: { label: "Acción", hint: "Qué pasa y qué lo produce", source: SOURCES.elevenlabsGuide },
  material: { label: "Material", hint: "De qué está hecho lo que suena", source: SOURCES.gaver },
  setting: { label: "Lugar", hint: "Dónde ocurre", source: SOURCES.elevenlabsGuide },
  atmosphere: { label: "Atmósfera", hint: "El ambiente alrededor del sonido", source: SOURCES.elevenlabsGuide },
  performance: { label: "Interpretación", hint: "Cómo se ejecuta: fuerza, ritmo, intención", source: SOURCES.elevenlabsGuide },
};

const SCENE: readonly Slot[] = ["action", "setting", "atmosphere", "performance"];

export const REQUIRED_SLOTS: Record<Substance, readonly Slot[]> = {
  solid: ["action", "material", "setting", "atmosphere", "performance"],
  liquid: SCENE,
  gas: SCENE,
  designed: SCENE,
};

export const SUBSTANCE_LABEL: Record<Substance, string> = {
  solid: "Sólido",
  liquid: "Líquido",
  gas: "Gas o aire",
  designed: "Sonido diseñado",
};

export type VagueTerm = { text: string; whyEs: string; betterTerms: string[] };

export type SlotFinding = { text: string | null; reasonEs: string };

export type Finding = { text: string; reasonEs: string };

export type LearnedTerm = { term: string; meaningEs: string };

export type Detection = {
  substance: Substance;
  slots: Record<Slot, SlotFinding>;
  vagueTerms: VagueTerm[];
  events: { items: string[]; reasonEs: string };
  counts: Finding[];
  rewrite: { prompts: string[]; learned: LearnedTerm[] };
  durationSeconds: number | null;
  loop: boolean;
};

export type Issue =
  | { kind: "missing_slot"; slot: Slot; reasonEs: string }
  | { kind: "vague_terms"; terms: VagueTerm[] }
  | { kind: "multiple_events"; events: string[]; reasonEs: string }
  | { kind: "exact_count"; counts: Finding[] };

export const ISSUE_RULES: Record<Issue["kind"], { title: string; why: string; source: Source }> = {
  missing_slot: {
    title: "Le falta una parte de la escena",
    why: "SFX v3 responde mejor cuando describes la acción, el lugar, la atmósfera y la interpretación, no solo una categoría.",
    source: SOURCES.elevenlabsGuide,
  },
  vague_terms: {
    title: "Palabras vagas",
    why: "La palabra exacta cambia el resultado: \"arguing\" funcionó mejor que \"fighting\" en las pruebas de ElevenLabs.",
    source: SOURCES.elevenlabsGuide,
  },
  multiple_events: {
    title: "Varios sonidos en un solo prompt",
    why: "ElevenLabs recomienda generar cada efecto por separado y combinarlos después en un editor.",
    source: SOURCES.elevenlabsHelp,
  },
  exact_count: {
    title: "Conteos exactos",
    why: "El modelo no siempre respeta repeticiones exactas como \"triangle hit 4 times\".",
    source: SOURCES.elevenlabsGuide,
  },
};

export function findIssues(d: Detection): Issue[] {
  const missing: Issue[] = REQUIRED_SLOTS[d.substance]
    .filter((slot) => !d.slots[slot].text?.trim())
    .map((slot) => ({ kind: "missing_slot", slot, reasonEs: d.slots[slot].reasonEs }));
  const extra: Issue[] = [];
  if (d.vagueTerms.length > 0) extra.push({ kind: "vague_terms", terms: d.vagueTerms });
  if (d.events.items.length > 1) extra.push({ kind: "multiple_events", events: d.events.items, reasonEs: d.events.reasonEs });
  if (d.counts.length > 0) extra.push({ kind: "exact_count", counts: d.counts });
  return [...missing, ...extra];
}

export type Entropy = { score: number; issues: Issue[]; rank: Rank };

export type Rank = { min: number; name: string; line: string };

export const RANKS: readonly Rank[] = [
  { min: 9, name: "Goblin", line: "Esto es pura entropía. Read a dictionary." },
  { min: 6, name: "Rage prompter", line: "El modelo va a adivinar casi todo." },
  { min: 3, name: "Leyó medio diccionario", line: "Vas bien, faltan palabras clave." },
  { min: 0, name: "Prompt lord", line: "El modelo sabe exactamente qué hacer." },
];

export function entropy(d: Detection): Entropy {
  const issues = findIssues(d);
  const possible = REQUIRED_SLOTS[d.substance].length + 1;
  const score = Math.min(10, Math.round((10 * issues.length) / possible));
  const rank = RANKS.find((r) => score >= r.min) ?? RANKS[RANKS.length - 1];
  return { score, issues, rank };
}

export type Segment = { text: string; vague: VagueTerm | null };

export function highlight(prompt: string, terms: VagueTerm[]): Segment[] {
  const lower = prompt.toLowerCase();
  const hits = terms
    .map((term) => ({ term, at: lower.indexOf(term.text.toLowerCase()) }))
    .filter((h) => h.at >= 0 && h.term.text.length > 0)
    .sort((a, b) => a.at - b.at);
  const segments: Segment[] = [];
  let cursor = 0;
  for (const { term, at } of hits) {
    if (at < cursor) continue;
    if (at > cursor) segments.push({ text: prompt.slice(cursor, at), vague: null });
    segments.push({ text: prompt.slice(at, at + term.text.length), vague: term });
    cursor = at + term.text.length;
  }
  if (cursor < prompt.length) segments.push({ text: prompt.slice(cursor), vague: null });
  return segments;
}
