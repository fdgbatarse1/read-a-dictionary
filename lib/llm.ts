import "server-only";
import type { Detection } from "./domain";
import { detectionJsonSchema, detectionSchema } from "./detection-schema";

const INSTRUCTIONS = `You lint prompts for the ElevenLabs Sound Effects model (eleven_text_to_sound_v3). The user is learning sound vocabulary. Their prompt may be in any language.

Ground every judgment in these sources only:
1. ElevenLabs SFX v3 guide: describe the action, setting, atmosphere and performance, not just a broad category. Simple effects work best as clear, concise descriptions such as "Glass shattering on concrete". Exact wording matters ("a couple arguing" beat "a couple fighting"). Exact repetition counts like "hit 4 times" are not reliably followed.
2. ElevenLabs help center: a prompt with several sound effects or a sequence should be split into individual effects and combined later in an editor.
3. ElevenLabs audio terminology: impact, whoosh, ambience, one-shot, loop, stem, braam, glitch, drone.
4. Gaver (1993) ecological acoustics: sounds come from vibrating solids, liquids or gases, and the interaction type (impact, scraping, rolling, dripping, splashing, blowing) shapes the sound. Use "designed" for non-physical sound design such as braams, glitches, risers or UI sounds.

Language: detect the language of the user's prompt. Write rewrite.prompts, betterTerms and rewrite.learned[].term in that same language. Industry audio terms that sound designers use untranslated (one-shot, whoosh, foley, braam, drone, loop) may stay in English. Every reasonEs, whyEs and meaningEs is in Spanish.

Reasoning rule: every reasonEs and whyEs must quote or name the user's actual words and explain the concrete consequence for the generated audio: what the model will have to guess, and two or three clearly different sounds it could produce because of it. One or two sentences. Never write a generic rule.

Return:
- substance: the Gaver substance of the main sound, or "designed".
- slots: for each slot, text is the exact words from the user's prompt that already cover it, or null if the prompt does not say it. Never invent slot text. reasonEs is "" when text is present; when text is null it explains, per the reasoning rule, what is missing for this specific sound. Slots are action (what happens and what makes it), material (what the vibrating object is made of), setting (where), atmosphere (the surrounding ambience or mood), performance (how it is performed: force, speed, rhythm, intent, distance).
- vagueTerms: words copied exactly from the user's prompt that are broad categories or imprecise verbs and nouns ("choque", "ruido", "sonido", "sound", "fighting", "algo"). whyEs follows the reasoning rule. betterTerms are 2 to 4 precise terms an expert sound designer would use, in the prompt's language.
- events.items: the distinct sound events in the prompt, one short label each. A single sound is one event. events.reasonEs is "" for one event; for several, it explains per the reasoning rule why mixing these specific sounds in one generation hurts the result.
- counts: phrases copied from the prompt that ask for an exact number of repetitions ("3 veces", "x4", "tres golpes", "twice"). A singular noun or article such as "una gota", "un golpe" or "a door" is NOT a count. For each, reasonEs follows the reasoning rule. Empty list when there are none.
- rewrite.prompts: one improved prompt per event (maximum 3), in the prompt's language, each a single concise caption under 300 characters. Keep the user's intent, replace vague words with precise ones, and fill every missing slot with a concrete, plausible choice. Use ElevenLabs terminology where it fits. Never include exact counts.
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
