import { z } from "zod";
import { elevenlabs, ElevenLabsError } from "@/lib/elevenlabs";

const body = z.object({
  text: z.string().trim().min(1).max(450),
  durationSeconds: z.number().min(0.5).max(30).nullable(),
  loop: z.boolean(),
});

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Prompt inválido para Sound Effects." }, { status: 400 });
  const { text, durationSeconds, loop } = parsed.data;
  try {
    const res = await elevenlabs("/v1/sound-generation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        model_id: process.env.ELEVENLABS_SFX_MODEL ?? "eleven_text_to_sound_v3",
        duration_seconds: durationSeconds,
        ...(loop ? { loop } : {}),
      }),
    });
    return new Response(res.body, { headers: { "Content-Type": "audio/mpeg" } });
  } catch (error) {
    if (error instanceof ElevenLabsError) return Response.json({ error: error.message }, { status: 502 });
    throw error;
  }
}
