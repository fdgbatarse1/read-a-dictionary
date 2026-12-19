"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { formatTime, peaks } from "@/lib/audio";
import {
  entropy,
  highlight,
  ISSUE_RULES,
  REQUIRED_SLOTS,
  SLOTS,
  SUBSTANCE_LABEL,
  type Detection,
  type Finding,
  type Issue,
  type Source,
} from "@/lib/domain";

type Analysis =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; prompt: string; detection: Detection }
  | { status: "error"; message: string };

type Clip =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "ready"; url: string; peaks: number[]; duration: number }
  | { status: "error"; message: string };

const BARS = 56;

async function toClip(blob: Blob): Promise<Clip> {
  const url = URL.createObjectURL(blob);
  const ctx = new AudioContext();
  try {
    const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
    return { status: "ready", url, peaks: peaks(buffer.getChannelData(0), BARS), duration: buffer.duration };
  } catch {
    return { status: "ready", url, peaks: Array<number>(BARS).fill(0.15), duration: 0 };
  } finally {
    void ctx.close();
  }
}

type Mic = "idle" | "recording" | "transcribing";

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
    const clip: Clip = res.ok ? await toClip(await res.blob()) : { status: "error", message: await readError(res) };
    setClips((c) => ({ ...c, [key]: clip }));
  }

  function generateAll(original: string, detection: Detection) {
    void generate("original", original, detection);
    detection.rewrite.prompts.forEach((p, i) => void generate(`rewrite-${i}`, p, detection));
  }

  return (
    <div className="flex min-h-screen flex-col">
      <nav className="sticky top-0 z-10 border-b border-border bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-6">
          <a href="#" className="text-sm font-semibold tracking-tight">
            Read a dictionary
          </a>
        </div>
      </nav>

      <header className="relative overflow-hidden border-b border-border">
        <div className="grid-bg pointer-events-none absolute inset-0" aria-hidden />
        <div className="glow pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative mx-auto max-w-3xl px-6 pb-16 pt-20 text-center sm:pt-28">
          <h1 className="text-5xl font-semibold tracking-tighter sm:text-7xl">Read a dictionary.</h1>
          <p className="mt-3 font-mono text-sm text-muted">/riːd ə ˈdɪkʃəˌnɛri/</p>
          <p className="mx-auto mt-6 max-w-xl text-lg leading-relaxed text-muted">
            Esta app mide la entropía de tu prompt de sonido, te marca lo que el modelo va a tener que adivinar y te enseña las palabras que sí entiende.
          </p>
        </div>
      </header>

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 pb-16">
        <section className="-mt-8 relative rounded-xl border border-border bg-background p-2 shadow-[0_8px_30px_rgba(0,0,0,0.06)]">
          <label htmlFor="prompt" className="sr-only">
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
            placeholder="Describe el sonido, por ejemplo: un choque bien fuerte"
            className="w-full resize-none rounded-lg bg-transparent p-4 text-lg outline-none placeholder:text-muted"
          />
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-2 pt-2">
            <button
              onClick={() => void toggleMic()}
              disabled={mic === "transcribing"}
              className={`h-9 rounded-full border px-4 text-sm transition-colors ${mic === "recording" ? "border-danger text-danger" : "border-border hover:bg-surface"}`}
            >
              {mic === "recording" ? "● Detener" : mic === "transcribing" ? "Transcribiendo…" : "Dictar"}
            </button>
            <button
              onClick={() => void analyze()}
              disabled={analysis.status === "loading" || !prompt.trim()}
              className="h-9 rounded-full bg-foreground px-5 text-sm font-medium text-background transition-opacity hover:opacity-90 disabled:opacity-30"
            >
              {analysis.status === "loading" ? "Midiendo…" : "Medir entropía"}
              <kbd className="ml-2 hidden font-mono text-[11px] opacity-60 sm:inline">Ctrl ↵</kbd>
            </button>
          </div>
        </section>
        {analysis.status === "error" && (
          <p className="mt-8 rounded-xl border border-danger/40 bg-danger/5 p-4 text-sm text-danger">{analysis.message}</p>
        )}

        {analysis.status === "done" && (
          <Report prompt={analysis.prompt} detection={analysis.detection} clips={clips} onGenerate={() => generateAll(analysis.prompt, analysis.detection)} />
        )}
      </main>

      <footer className="border-t border-border">
        <div className="mx-auto max-w-5xl px-6 py-5 text-xs leading-relaxed text-muted">
          <strong>Fun fact:</strong> esta app se inspira en el meme de Poteto y xQc: "learn more words". Aquí, la idea es encontrar palabras más precisas para describir un sonido y dejar menos cosas a la imaginación del modelo.
        </div>
      </footer>
    </div>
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
  const locked = Object.keys(clips).length === 0;
  const others = issues.filter((i): i is Exclude<Issue, { kind: "missing_slot" }> => i.kind !== "missing_slot");

  return (
    <div className="mt-16 space-y-6">
      <Card>
        <div className="flex flex-col gap-6 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Label>Entropía</Label>
            <p className="mt-2 text-7xl font-semibold tabular-nums tracking-tighter">
              {score}
              <span className="text-2xl font-normal text-muted">/10</span>
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-2xl font-semibold tracking-tight">{rank.name}</p>
            <p className="mt-1 text-sm text-muted">{rank.line}</p>
          </div>
        </div>
        <div className="flex gap-1 px-6 pb-6" aria-hidden>
          {Array.from({ length: 10 }, (_, i) => (
            <div key={i} className={`h-1.5 flex-1 rounded-full ${i < score ? "bg-danger" : "bg-border"}`} />
          ))}
        </div>
      </Card>

      <Card title="Lo que escribiste">
        <p className="p-6 text-lg">
          {highlight(prompt, detection.vagueTerms).map((seg, i) => (
            <span key={i} className={seg.vague ? "vague" : undefined} title={seg.vague?.whyEs}>
              {seg.text}
            </span>
          ))}
        </p>
        {detection.vagueTerms.length > 0 && (
          <dl className="divide-y divide-border border-t border-border">
            {detection.vagueTerms.map((t) => (
              <div key={t.text} className="px-6 py-4">
                <dt className="flex flex-wrap items-center gap-2">
                  <span className="vague font-medium">{t.text}</span>
                  <span className="text-muted">→</span>
                  {t.betterTerms.map((b) => (
                    <code key={b} className="rounded-md border border-border bg-surface px-2 py-0.5 font-mono text-xs">
                      {b}
                    </code>
                  ))}
                </dt>
                <dd className="mt-2 text-sm text-muted">{t.whyEs}</dd>
              </div>
            ))}
          </dl>
        )}
      </Card>

      <Card title="La escena" aside={SUBSTANCE_LABEL[detection.substance]}>
        <p className="border-b border-border px-6 py-4 text-sm text-muted">
          Esta sección muestra la situación que el modelo usará para crear el sonido: qué ocurre, dónde pasa, qué lo produce y qué ambiente tiene. Las marcas indican qué detalles incluiste y cuáles el modelo aún tendría que imaginar.
        </p>
        <ul className="divide-y divide-border">
          {REQUIRED_SLOTS[detection.substance].map((slot) => {
            const { text: value, reasonEs } = detection.slots[slot];
            return (
              <li key={slot} className="flex items-baseline gap-4 px-6 py-3 text-sm">
                <span className={`grid size-5 shrink-0 translate-y-0.5 place-items-center rounded-full text-[11px] ${value ? "bg-success/15 text-success" : "bg-danger/15 text-danger"}`}>
                  {value ? "✓" : "✕"}
                </span>
                <span className="w-28 shrink-0 font-medium">{SLOTS[slot].label}</span>
                <span className="flex-1">{value ? <q>{value}</q> : <span className="text-muted">{reasonEs || `Falta. ${SLOTS[slot].hint}.`}</span>}</span>
                <SourceLink source={SLOTS[slot].source} />
              </li>
            );
          })}
        </ul>
      </Card>

      {others.length > 0 && (
        <Card title="Otros problemas">
          <ul className="divide-y divide-border">
            {others.map((issue) => (
              <li key={issue.kind} className="px-6 py-4">
                <p className="text-sm font-medium">{ISSUE_RULES[issue.kind].title}</p>
                <ul className="mt-2 space-y-2">
                  {reasons(issue).map((r) => (
                    <li key={r.text} className="text-sm">
                      <code className="rounded-md border border-border bg-surface px-1.5 py-0.5 font-mono text-xs">{r.text}</code>{" "}
                      <span>{r.reasonEs}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-xs text-muted">
                  Regla: {ISSUE_RULES[issue.kind].why} <SourceLink source={ISSUE_RULES[issue.kind].source} />
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title={detection.rewrite.prompts.length > 1 ? "Prompts corregidos" : "Prompt corregido"}>
        <div className="divide-y divide-border">
          {detection.rewrite.prompts.map((p) => (
            <div key={p} className="flex items-start gap-4 px-6 py-4">
              <p className="flex-1 font-mono text-sm leading-relaxed">{p}</p>
              <button
                onClick={() => void navigator.clipboard.writeText(p)}
                className="h-8 shrink-0 rounded-md border border-border px-3 text-xs transition-colors hover:bg-surface"
              >
                Copiar
              </button>
            </div>
          ))}
        </div>
      </Card>

      {detection.rewrite.learned.length > 0 && (
        <Card title="Ideas para mejorar tu descripción">
          <dl className="grid gap-px bg-border sm:grid-cols-2">
            {detection.rewrite.learned.map((w, i, all) => (
              <div key={w.term} className={`bg-background px-6 py-4 ${all.length % 2 === 1 && i === all.length - 1 ? "sm:col-span-2" : ""}`}>
                <dt className="font-mono text-sm font-medium">{w.term}</dt>
                <dd className="mt-1 text-sm text-muted">{w.meaningEs}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}

      <Card
        title="Antes y después"
        aside={
          <button onClick={onGenerate} className="h-8 rounded-full bg-foreground px-4 text-xs font-medium text-background transition-opacity hover:opacity-90">
            Generar con ElevenLabs
          </button>
        }
      >
        <div className="divide-y divide-border">
          <Player label="Antes" text={prompt} clip={clips.original} locked={locked} />
          {detection.rewrite.prompts.map((p, i) => (
            <Player
              key={p}
              label={detection.rewrite.prompts.length > 1 ? `Después ${i + 1}` : "Después"}
              text={p}
              clip={clips[`rewrite-${i}`]}
              locked={locked}
              highlight
            />
          ))}
        </div>
        {locked && (
          <p className="flex items-center gap-2 border-t border-border bg-surface px-6 py-3 text-sm text-muted">
            <ArrowUpRightIcon />
            Presiona &ldquo;Generar con ElevenLabs&rdquo; para desbloquear los sonidos.
          </p>
        )}
      </Card>
    </div>
  );
}

function reasons(issue: Exclude<Issue, { kind: "missing_slot" }>): Finding[] {
  switch (issue.kind) {
    case "vague_terms":
      return issue.terms.map((t) => ({ text: t.text, reasonEs: t.whyEs }));
    case "multiple_events":
      return [{ text: issue.events.join(" + "), reasonEs: issue.reasonEs }];
    case "exact_count":
      return issue.counts;
  }
}

function Player({
  label,
  text,
  clip,
  locked,
  highlight = false,
}: {
  label: string;
  text: string;
  clip: Clip | undefined;
  locked: boolean;
  highlight?: boolean;
}) {
  return (
    <div className={`flex flex-col gap-3 px-6 py-5 transition-opacity ${locked ? "opacity-45" : ""}`} aria-disabled={locked || undefined}>
      <div className="flex items-center gap-2">
        <span
          className={`inline-flex h-5 items-center gap-1.5 rounded-full border px-2 font-mono text-[11px] ${highlight ? "border-accent/30 bg-accent/10 text-accent" : "border-border text-muted"}`}
        >
          <span className={`size-1.5 rounded-full ${highlight ? "bg-accent" : "bg-muted"}`} />
          {label}
        </span>
      </div>
      <p className="line-clamp-2 text-sm text-muted">{text}</p>
      {clip?.status === "ready" ? (
        <Waveplayer key={clip.url} label={label} clip={clip} highlight={highlight} />
      ) : (
        <div className="flex h-14 items-center gap-3">
          <span
            className="grid size-10 shrink-0 place-items-center rounded-full border border-border text-muted"
            aria-label={locked ? `${label} bloqueado hasta generar` : undefined}
          >
            {locked ? <LockIcon /> : <PlayIcon />}
          </span>
          {clip?.status === "error" ? (
            <p className="text-sm text-danger">{clip.message}</p>
          ) : (
            <Bars values={IDLE_BARS} progress={0} highlight={highlight} pulse={clip?.status === "loading"} />
          )}
        </div>
      )}
    </div>
  );
}

const IDLE_BARS = Array.from({ length: BARS }, (_, i) => 0.12 + 0.1 * Math.abs(Math.sin(i * 0.7)));

function Waveplayer({ label, clip, highlight }: { label: string; clip: Extract<Clip, { status: "ready" }>; highlight: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(clip.duration);

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const tick = () => {
      setTime(audio.current?.currentTime ?? 0);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  function toggle() {
    const el = audio.current;
    if (!el) return;
    if (el.paused) void el.play();
    else el.pause();
  }

  function seekTo(seconds: number) {
    const el = audio.current;
    if (!el || !duration) return;
    el.currentTime = Math.min(duration, Math.max(0, seconds));
    setTime(el.currentTime);
  }

  function onClick(e: MouseEvent<HTMLDivElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    seekTo(((e.clientX - rect.left) / rect.width) * duration);
  }

  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "ArrowRight") seekTo(time + 0.25);
    if (e.key === "ArrowLeft") seekTo(time - 0.25);
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      toggle();
    }
  }

  return (
    <div className="flex h-14 items-center gap-3">
      <audio
        ref={audio}
        src={clip.url}
        preload="auto"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
        onEnded={() => {
          setPlaying(false);
          setTime(0);
        }}
        onLoadedMetadata={(e) => {
          if (!duration) setDuration(e.currentTarget.duration);
        }}
      />
      <button
        onClick={toggle}
        aria-label={playing ? `Pausar ${label.toLowerCase()}` : `Reproducir ${label.toLowerCase()}`}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-background transition-transform hover:scale-105 active:scale-95"
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <div
        role="slider"
        tabIndex={0}
        aria-label={`Posición de ${label.toLowerCase()}`}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration * 100) / 100}
        aria-valuenow={Math.round(time * 100) / 100}
        aria-valuetext={`${formatTime(time)} de ${formatTime(duration)}`}
        onClick={onClick}
        onKeyDown={onKeyDown}
        className="flex h-full min-w-0 flex-1 cursor-pointer items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      >
        <Bars values={clip.peaks} progress={duration ? time / duration : 0} highlight={highlight} />
      </div>
      <span className="w-20 shrink-0 text-right font-mono text-xs tabular-nums text-muted">
        {formatTime(time)} / {formatTime(duration)}
      </span>
      <a
        href={clip.url}
        download={`${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.mp3`}
        aria-label={`Descargar ${label.toLowerCase()} como mp3`}
        className="grid size-8 shrink-0 place-items-center rounded-md border border-border text-muted transition-colors hover:bg-surface hover:text-foreground"
      >
        <DownloadIcon />
      </a>
    </div>
  );
}

function Bars({ values, progress, highlight, pulse = false }: { values: number[]; progress: number; highlight: boolean; pulse?: boolean }) {
  const played = highlight ? "bg-accent" : "bg-foreground";
  return (
    <div className={`flex h-12 min-w-0 flex-1 items-center gap-[3px] overflow-hidden ${pulse ? "animate-pulse" : ""}`} aria-hidden>
      {values.map((v, i) => (
        <span
          key={i}
          style={{ height: `${Math.max(8, v * 100)}%` }}
          className={`min-w-px flex-1 rounded-full transition-colors duration-150 ${i / values.length < progress ? played : "bg-muted/30"}`}
        />
      ))}
    </div>
  );
}

function PlayIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M4.5 2.8v10.4a.6.6 0 0 0 .9.5l8.3-5.2a.6.6 0 0 0 0-1L5.4 2.3a.6.6 0 0 0-.9.5Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <rect x="3.5" y="2.5" width="3" height="11" rx="1" />
      <rect x="9.5" y="2.5" width="3" height="11" rx="1" />
    </svg>
  );
}

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="3" y="7" width="10" height="7" rx="1.5" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M5 11 11 5M6 5h5v5" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
    </svg>
  );
}

function Card({ title, aside, children }: { title?: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-xl border border-border bg-background">
      {title && (
        <header className="flex items-center justify-between gap-3 border-b border-border bg-surface px-6 py-3">
          <h2 className="text-sm font-medium">{title}</h2>
          {aside && <div className="font-mono text-xs text-muted">{aside}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

function Label({ children }: { children: ReactNode }) {
  return <p className="font-mono text-xs uppercase tracking-wider text-muted">{children}</p>;
}

function SourceLink({ source }: { source: Source }) {
  return (
    <a
      href={source.url}
      target="_blank"
      rel="noreferrer"
      title={source.label}
      className="shrink-0 text-xs text-muted underline decoration-border underline-offset-4 transition-colors hover:text-accent hover:decoration-accent"
    >
      fuente
    </a>
  );
}
