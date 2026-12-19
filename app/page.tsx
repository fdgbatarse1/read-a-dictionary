"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  entropy,
  highlight,
  ISSUE_RULES,
  REQUIRED_SLOTS,
  SLOTS,
  SUBSTANCE_LABEL,
  type Detection,
  type Issue,
  type Source,
} from "@/lib/domain";

type Analysis =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; prompt: string; detection: Detection }
  | { status: "error"; message: string };

type Clip = { status: "idle" } | { status: "loading" } | { status: "ready"; url: string } | { status: "error"; message: string };

type Mic = "idle" | "recording" | "transcribing";

const EXAMPLES = ["un choque", "ruido de pelea y luego alguien cae 3 veces", "una puerta de metal que se cierra fuerte"];

async function readError(res: Response) {
  const body = (await res.json().catch(() => null)) as { error?: string } | null;
  return body?.error ?? `Error ${res.status}`;
}

export default function Home() {
  const [prompt, setPrompt] = useState("");
  const [analysis, setAnalysis] = useState<Analysis>({ status: "idle" });
  const [clips, setClips] = useState<Record<string, Clip>>({});
  const [mic, setMic] = useState<Mic>("idle");
  const recorder = useRef<MediaRecorder | null>(null);

  async function analyze(text = prompt) {
    if (!text.trim()) return;
    setPrompt(text);
    setClips({});
    setAnalysis({ status: "loading" });
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt: text }),
    });
    if (!res.ok) return setAnalysis({ status: "error", message: await readError(res) });
    setAnalysis({ status: "done", prompt: text, detection: (await res.json()) as Detection });
  }

  async function toggleMic() {
    if (mic === "recording") return recorder.current?.stop();
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true }).catch(() => null);
    if (!stream) return setAnalysis({ status: "error", message: "No hay permiso para usar el micrófono." });
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => chunks.push(e.data);
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop());
      setMic("transcribing");
      const form = new FormData();
      form.append("file", new Blob(chunks, { type: rec.mimeType }));
      const res = await fetch("/api/transcribe", { method: "POST", body: form });
      setMic("idle");
      if (!res.ok) return setAnalysis({ status: "error", message: await readError(res) });
      const { text } = (await res.json()) as { text: string };
      if (text) await analyze(text);
    };
    recorder.current = rec;
    rec.start();
    setMic("recording");
  }

  async function generate(key: string, text: string, detection: Detection) {
    setClips((c) => ({ ...c, [key]: { status: "loading" } }));
    const res = await fetch("/api/sfx", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: text.slice(0, 450), durationSeconds: detection.durationSeconds, loop: detection.loop }),
    });
    const clip: Clip = res.ok
      ? { status: "ready", url: URL.createObjectURL(await res.blob()) }
      : { status: "error", message: await readError(res) };
    setClips((c) => ({ ...c, [key]: clip }));
  }

  function generateAll(original: string, detection: Detection) {
    void generate("original", original, detection);
    detection.rewrite.prompts.forEach((p, i) => void generate(`rewrite-${i}`, p, detection));
  }

  return (
    <main className="mx-auto max-w-3xl px-6 py-14">
      <header className="border-b border-rule pb-8">
        <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">Build Night · ElevenLabs Sound Effects</p>
        <h1 className="mt-4 font-serif text-6xl leading-none sm:text-7xl">Read a dictionary.</h1>
        <p className="mt-4 font-serif text-xl italic text-muted">
          read a dic·tion·ar·y <span className="not-italic">/riːd ə ˈdɪkʃəˌnɛri/</span>
        </p>
        <p className="mt-3 max-w-xl text-[15px] leading-relaxed">
          <span className="font-semibold">1.</span> Consejo de poteto a xQc para escribir mejores prompts: &ldquo;learn more words&rdquo;.{" "}
          <span className="font-semibold">2.</span> Esta app. Mide la entropía de tu prompt de sonido, te marca lo que el modelo va a tener que adivinar y te enseña las palabras que sí entiende.
        </p>
      </header>

      <section className="mt-10">
        <label htmlFor="prompt" className="font-mono text-xs uppercase tracking-[0.2em] text-muted">
          Tu prompt
        </label>
        <textarea
          id="prompt"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void analyze();
          }}
          rows={3}
          placeholder="un choque bien fuerte"
          className="mt-2 w-full resize-none rounded-md border border-rule bg-card p-4 text-lg outline-none focus:border-ink"
        />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <button
            onClick={() => void analyze()}
            disabled={analysis.status === "loading" || !prompt.trim()}
            className="rounded-md bg-ink px-5 py-2.5 text-sm font-medium text-paper disabled:opacity-40"
          >
            {analysis.status === "loading" ? "Midiendo…" : "Medir entropía"}
          </button>
          <button
            onClick={() => void toggleMic()}
            disabled={mic === "transcribing"}
            className={`rounded-md border px-4 py-2.5 text-sm ${mic === "recording" ? "border-mark text-mark" : "border-rule"}`}
          >
            {mic === "recording" ? "● Detener" : mic === "transcribing" ? "Transcribiendo…" : "Dictar"}
          </button>
          <span className="text-sm text-muted">Prueba:</span>
          {EXAMPLES.map((ex) => (
            <button key={ex} onClick={() => void analyze(ex)} className="text-sm underline decoration-rule underline-offset-4 hover:decoration-ink">
              {ex}
            </button>
          ))}
        </div>
      </section>

      {analysis.status === "error" && <p className="mt-8 rounded-md border border-mark/40 bg-card p-4 text-sm text-mark">{analysis.message}</p>}

      {analysis.status === "done" && (
        <Report prompt={analysis.prompt} detection={analysis.detection} clips={clips} onGenerate={() => generateAll(analysis.prompt, analysis.detection)} />
      )}

      <footer className="mt-16 border-t border-rule pt-6 text-xs leading-relaxed text-muted">
        Reglas tomadas de la guía de prompts de ElevenLabs Sound Effects y de la acústica ecológica de Gaver (1993). Cada hallazgo enlaza a su fuente.
      </footer>
    </main>
  );
}

function Report({
  prompt,
  detection,
  clips,
  onGenerate,
}: {
  prompt: string;
  detection: Detection;
  clips: Record<string, Clip>;
  onGenerate: () => void;
}) {
  const { score, issues, rank } = entropy(detection);
  const others = issues.filter((i): i is Exclude<Issue, { kind: "missing_slot" }> => i.kind !== "missing_slot");

  return (
    <div className="mt-12 space-y-12">
      <section className="flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">Entropía</p>
          <p className="font-serif text-8xl leading-none">
            {score}
            <span className="text-3xl text-muted">/10</span>
          </p>
        </div>
        <div className="sm:text-right">
          <p className="font-serif text-3xl">{rank.name}</p>
          <p className="text-sm text-muted">{rank.line}</p>
        </div>
      </section>
      <div className="-mt-8 flex gap-1" aria-hidden>
        {Array.from({ length: 10 }, (_, i) => (
          <div key={i} className={`h-2 flex-1 rounded-sm ${i < score ? "bg-mark" : "bg-rule"}`} />
        ))}
      </div>

      <section>
        <SectionTitle>Lo que escribiste</SectionTitle>
        <p className="mt-3 rounded-md border border-rule bg-card p-4 text-lg">
          {highlight(prompt, detection.vagueTerms).map((seg, i) => (
            <span key={i} className={seg.vague ? "vague" : undefined} title={seg.vague?.whyEs}>
              {seg.text}
            </span>
          ))}
        </p>
        {detection.vagueTerms.length > 0 && (
          <dl className="mt-4 space-y-3">
            {detection.vagueTerms.map((t) => (
              <div key={t.text}>
                <dt className="font-serif text-xl">
                  <span className="vague">{t.text}</span> <span className="text-muted">→</span>{" "}
                  <span className="font-mono text-base">{t.betterTerms.join(" · ")}</span>
                </dt>
                <dd className="text-sm text-muted">{t.whyEs}</dd>
              </div>
            ))}
          </dl>
        )}
      </section>

      <section>
        <SectionTitle>
          La escena <span className="normal-case tracking-normal">· {SUBSTANCE_LABEL[detection.substance]}</span>
        </SectionTitle>
        <ul className="mt-3 divide-y divide-rule rounded-md border border-rule bg-card">
          {REQUIRED_SLOTS[detection.substance].map((slot) => {
            const value = detection.slots[slot];
            return (
              <li key={slot} className="flex items-baseline gap-4 px-4 py-3">
                <span className={`w-5 font-mono ${value ? "text-good" : "text-mark"}`}>{value ? "✓" : "✗"}</span>
                <span className="w-32 shrink-0 font-medium">{SLOTS[slot].label}</span>
                <span className="flex-1 text-sm">
                  {value ? <q>{value}</q> : <span className="text-muted">Falta. {SLOTS[slot].hint}.</span>}
                </span>
                <SourceLink source={SLOTS[slot].source} />
              </li>
            );
          })}
        </ul>
      </section>

      {others.length > 0 && (
        <section>
          <SectionTitle>Otros problemas</SectionTitle>
          <ul className="mt-3 space-y-3">
            {others.map((issue) => (
              <li key={issue.kind} className="rounded-md border border-rule bg-card p-4">
                <p className="font-medium">{ISSUE_RULES[issue.kind].title}</p>
                <p className="mt-1 text-sm">{issueDetail(issue)}</p>
                <p className="mt-1 text-sm text-muted">
                  {ISSUE_RULES[issue.kind].why} <SourceLink source={ISSUE_RULES[issue.kind].source} />
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        <SectionTitle>{detection.rewrite.prompts.length > 1 ? "Prompts corregidos (uno por sonido)" : "Prompt corregido"}</SectionTitle>
        <div className="mt-3 space-y-3">
          {detection.rewrite.prompts.map((p) => (
            <div key={p} className="flex items-start gap-3 rounded-md border border-ink bg-card p-4">
              <p className="flex-1 font-mono text-sm leading-relaxed">{p}</p>
              <button onClick={() => void navigator.clipboard.writeText(p)} className="text-xs underline underline-offset-4">
                Copiar
              </button>
            </div>
          ))}
        </div>
        <p className="mt-2 font-mono text-xs text-muted">
          duración: {detection.durationSeconds ? `${detection.durationSeconds}s` : "automática"} · loop: {detection.loop ? "sí" : "no"}
        </p>
      </section>

      {detection.rewrite.learned.length > 0 && (
        <section>
          <SectionTitle>Palabras que aprendiste</SectionTitle>
          <dl className="mt-3 grid gap-x-8 gap-y-4 sm:grid-cols-2">
            {detection.rewrite.learned.map((w) => (
              <div key={w.term} className="border-l-2 border-ink pl-3">
                <dt className="font-serif text-2xl">{w.term}</dt>
                <dd className="text-sm text-muted">{w.meaningEs}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <SectionTitle>Escúchalo: antes y después</SectionTitle>
          <button onClick={onGenerate} className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper">
            Generar con ElevenLabs
          </button>
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Player label="Antes" text={prompt} clip={clips.original} />
          {detection.rewrite.prompts.map((p, i) => (
            <Player key={p} label={detection.rewrite.prompts.length > 1 ? `Después · ${i + 1}` : "Después"} text={p} clip={clips[`rewrite-${i}`]} />
          ))}
        </div>
      </section>
    </div>
  );
}

function issueDetail(issue: Exclude<Issue, { kind: "missing_slot" }>) {
  switch (issue.kind) {
    case "vague_terms":
      return issue.terms.map((t) => `"${t.text}"`).join(", ");
    case "multiple_events":
      return issue.events.join(" · ");
    case "exact_count":
      return issue.counts.map((c) => `"${c}"`).join(", ");
  }
}

function Player({ label, text, clip }: { label: string; text: string; clip: Clip | undefined }) {
  return (
    <div className="rounded-md border border-rule bg-card p-4">
      <p className="font-mono text-xs uppercase tracking-[0.2em] text-muted">{label}</p>
      <p className="mt-1 line-clamp-2 text-sm">{text}</p>
      <div className="mt-3 min-h-10">
        {clip?.status === "loading" && <p className="text-sm text-muted">Generando…</p>}
        {clip?.status === "ready" && <audio controls src={clip.url} className="w-full" />}
        {clip?.status === "error" && <p className="text-sm text-mark">{clip.message}</p>}
      </div>
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="font-mono text-xs uppercase tracking-[0.2em] text-muted">{children}</h2>;
}

function SourceLink({ source }: { source: Source }) {
  return (
    <a href={source.url} target="_blank" rel="noreferrer" className="shrink-0 text-xs text-muted underline underline-offset-2 hover:text-ink">
      fuente
    </a>
  );
}
