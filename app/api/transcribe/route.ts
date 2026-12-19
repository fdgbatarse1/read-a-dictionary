import { elevenlabs, ElevenLabsError } from "@/lib/elevenlabs";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof Blob) || file.size === 0) return Response.json({ error: "No llegó audio." }, { status: 400 });

  const upstream = new FormData();
  upstream.append("file", file, "dictation.webm");
  upstream.append("model_id", process.env.ELEVENLABS_STT_MODEL ?? "scribe_v2");
  try {
    const res = await elevenlabs("/v1/speech-to-text", { method: "POST", body: upstream });
    const { text } = (await res.json()) as { text?: string };
    return Response.json({ text: text?.trim() ?? "" });
  } catch (error) {
    if (error instanceof ElevenLabsError) return Response.json({ error: error.message }, { status: 502 });
    throw error;
  }
}
