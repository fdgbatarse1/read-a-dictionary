import { z } from "zod";
import type { Detection } from "./domain";

const slot = z.strictObject({ text: z.string().nullable(), reasonEs: z.string() });

const finding = z.strictObject({ text: z.string(), reasonEs: z.string() });

export const detectionSchema = z.strictObject({
  substance: z.enum(["solid", "liquid", "gas", "designed"]),
  slots: z.strictObject({
    action: slot,
    material: slot,
    setting: slot,
    atmosphere: slot,
    performance: slot,
  }),
  vagueTerms: z.array(
    z.strictObject({
      text: z.string(),
      whyEs: z.string(),
      betterTerms: z.array(z.string()),
    }),
  ),
  events: z.strictObject({ items: z.array(z.string()), reasonEs: z.string() }),
  counts: z.array(finding),
  rewrite: z.strictObject({
    prompts: z.array(z.string().min(1).transform((t) => t.slice(0, 450))).min(1).transform((a) => a.slice(0, 3)),
    learned: z.array(z.strictObject({ term: z.string(), meaningEs: z.string() })),
  }),
  durationSeconds: z.number().transform((n) => Math.min(30, Math.max(0.5, n))).nullable(),
  loop: z.boolean(),
}) satisfies z.ZodType<Detection>;

const UNSUPPORTED = new Set(["$schema", "minItems", "maxItems", "minLength", "maxLength", "minimum", "maximum"]);

function strip(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(strip);
  if (node === null || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node).filter(([key]) => !UNSUPPORTED.has(key)).map(([key, value]) => [key, strip(value)]),
  );
}

export function detectionJsonSchema() {
  return strip(z.toJSONSchema(detectionSchema, { target: "draft-7", io: "input" }));
}
