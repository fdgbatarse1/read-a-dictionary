import "server-only";
import type { Detection } from "./domain";
import { detectionJsonSchema, detectionSchema } from "./detection-schema";

const INSTRUCTIONS = `You lint prompts for the ElevenLabs Sound Effects model (eleven_text_to_sound_v3). The user is learning sound vocabulary. Their prompt may be in Spanish or English.

Ground every judgment in these sources only:
1. ElevenLabs SFX v3 guide: describe the action, setting, atmosphere and performance, not just a broad category. Simple effects work best as clear, concise descriptions such as "Glass shattering on concrete". Exact wording matters ("a couple arguing" beat "a couple fighting"). Exact repetition counts like "hit 4 times" are not reliably followed.
2. ElevenLabs help center: a prompt with several sound effects or a sequence should be split into individual effects and combined later in an editor.
3. ElevenLabs audio terminology: impact, whoosh, ambience, one-shot, loop, stem, braam, glitch, drone.
4. Gaver (1993) ecological acoustics: sounds come from vibrating solids, liquids or gases, and the interaction type (impact, scraping, rolling, dripping, splashing, blowing) shapes the sound. Use "designed" for non-physical sound design such as braams, glitches, risers or UI sounds.

Return:
- substance: the Gaver substance of the main sound, or "designed".
- slots: for each slot, copy the exact words from the user's prompt that already cover it, or null if the prompt does not say it. Never invent a slot value here. Slots are action (what happens and what makes it), material (what the vibrating object is made of), setting (where), atmosphere (the surrounding ambience or mood), performance (how it is performed: force, speed, rhythm, intent, distance).
- vagueTerms: words copied exactly from the user's prompt that are broad categories or imprecise verbs and nouns ("choque", "ruido", "sound", "fighting", "algo"). For each, explain in Spanish why it is vague (whyEs) and give 2 to 4 precise English terms an expert sound designer would use (betterTerms).
- events: the distinct sound events in the prompt, one short label each. A single sound is one event.
- counts: exact count or repetition phrases copied from the prompt, or an empty list.
- rewrite.prompts: one improved English prompt per event (maximum 3), each a single concise caption under 300 characters. Keep the user's intent, replace vague words with precise ones, and fill every missing slot with a concrete, plausible choice. Use ElevenLabs terminology where it fits. Never include exact counts.
- rewrite.learned: the precise terms you introduced that the user did not write, each with a short Spanish meaning (meaningEs).
- durationSeconds: a sensible length in seconds for the rewritten sound (0.5 to 30), or null for automatic.
- loop: true only for ambiences, drones or textures meant to repeat seamlessly.`;

export class LlmError extends Error {}

type ResponsesOutput = { output?: { type: string; content?: { type: string; text?: string }[] }[] };

export async function detect(prompt: string): Promise<Detection> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new LlmError("Falta OPENAI_API_KEY en .env.local");

  const res = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model: process.env.OPENAI_MODEL ?? "gpt-6.1-terra",
      instructions: INSTRUCTIONS,
      input: prompt,
      text: {
        format: { type: "json_schema", name: "detection", strict: true, schema: detectionJsonSchema() },
      },
    }),
  });
  if (!res.ok) throw new LlmError(`OpenAI respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);

  const body = (await res.json()) as ResponsesOutput;
  const text = body.output
    ?.flatMap((item) => (item.type === "message" ? (item.content ?? []) : []))
    .find((c) => c.type === "output_text")?.text;
  if (!text) throw new LlmError("OpenAI no devolvió texto");

  const parsed = detectionSchema.safeParse(JSON.parse(text));
  if (!parsed.success) throw new LlmError(`Respuesta inválida del modelo: ${parsed.error.message.slice(0, 300)}`);
  return parsed.data;
}
