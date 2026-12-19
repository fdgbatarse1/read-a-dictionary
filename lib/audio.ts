export function peaks(samples: Float32Array, bars: number): number[] {
  const size = Math.max(1, Math.floor(samples.length / bars));
  const raw = Array.from({ length: bars }, (_, i) => {
    let max = 0;
    const end = Math.min(samples.length, (i + 1) * size);
    for (let j = i * size; j < end; j++) max = Math.max(max, Math.abs(samples[j]));
    return max;
  });
  const top = Math.max(...raw, 1e-6);
  return raw.map((v) => v / top);
}

export function formatTime(seconds: number): string {
  const t = Math.max(0, Math.floor(seconds));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
}
