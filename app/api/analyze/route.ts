import { z } from "zod";
import { detect, LlmError } from "@/lib/llm";

const body = z.object({ prompt: z.string().trim().min(1).max(1000) });

export async function POST(request: Request) {
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Escribe un prompt (máximo 1000 caracteres)." }, { status: 400 });
  try {
    return Response.json(await detect(parsed.data.prompt));
  } catch (error) {
    if (error instanceof LlmError) return Response.json({ error: error.message }, { status: 502 });
    throw error;
  }
}
