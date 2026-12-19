import "server-only";

export class ElevenLabsError extends Error {}

export async function elevenlabs(path: string, init: RequestInit): Promise<Response> {
  const apiKey = process.env.ELEVENLABS_API_KEY;
  if (!apiKey) throw new ElevenLabsError("Falta ELEVENLABS_API_KEY en .env.local");
  const res = await fetch(`https://api.elevenlabs.io${path}`, {
    ...init,
    headers: { ...init.headers, "xi-api-key": apiKey },
  });
  if (!res.ok) throw new ElevenLabsError(`ElevenLabs respondió ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res;
}
