// Shared drawing helpers for the research study charts (presentation only; the data is unchanged).
// Training runs were resumed from checkpoints in segments, and each segment restarts its
// last-100-episode averages. Joining the last point of one segment to the first of the next drew
// a full-height spike that read as a real swing, so each segment is drawn as its own sub-path and
// the resume points are marked separately.

export type TrainingSegment = { start_steps: number };

/** Steps at which training resumed (segment starts after 0), sorted and de-duplicated across runs. */
export function resumeSteps(runs: { segments?: TrainingSegment[] }[]): number[] {
  const starts = new Set<number>();
  for (const run of runs) for (const segment of run.segments ?? []) if (segment.start_steps > 0) starts.add(segment.start_steps);
  return [...starts].sort((a, b) => a - b);
}

/**
 * An SVG path `d` through the finite points, with a new sub-path ("M") at the first drawn point of each
 * training segment, so no line joins one segment to the next. `warmup` skips the first N finite points
 * of every segment: use it for last-100-episode averages, whose window restarts empty at each segment
 * start (the first points cover one or two episodes and swing between -1 and +1). Losses need none.
 */
export function rolloutPath<P extends { steps: number }>(points: P[], value: (point: P) => number | null | undefined,
  segments: TrainingSegment[] | undefined, x: (steps: number) => number, y: (value: number) => number, warmup = 0): string {
  const starts = (segments ?? []).map(segment => segment.start_steps).filter(step => step > 0).sort((a, b) => a - b);
  let segment = 0, seen = 0, drawnSegment = -1;
  const parts: string[] = [];
  for (const point of points) {
    const v = value(point);
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    let current = segment;
    while (current < starts.length && point.steps > starts[current]) current += 1;
    if (current !== segment) { segment = current; seen = 0; }
    seen += 1;
    if (seen <= warmup) continue;
    parts.push(`${drawnSegment === segment ? "L" : "M"}${x(point.steps).toFixed(2)},${y(v).toFixed(2)}`);
    drawnSegment = segment;
  }
  return parts.join(" ");
}

/** Logged points hidden at the start of each segment for the windowed (last-100-episode) averages. */
export const EPISODE_WINDOW_WARMUP = 8;

/** Dashed rules where training resumed from a checkpoint, inside the 48–642 × 38–224 plot area, labelled above it. */
export function ResumeMarks({ steps, x }: { steps: number[]; x: (steps: number) => number }) {
  return <g className="research-chart-resumes" aria-hidden="true">
    {steps.map(step => <g key={step}>
      <line x1={x(step)} x2={x(step)} y1={38} y2={224} stroke="#a68143" strokeDasharray="3 4" strokeWidth="1" />
      <text x={x(step)} y={28} textAnchor="middle" fill="#bbc9c3" fontSize="11">resumed</text>
    </g>)}
  </g>;
}

/**
 * The note that explains the dashed rules and, for windowed averages, the hidden warm-up points.
 * Renders nothing when there is neither.
 */
export function ResumeNote({ steps, windowed = false }: { steps: number[]; windowed?: boolean }) {
  if (!steps.length && !windowed) return null;
  return <p className="research-note research-chart-resume-note">
    {steps.length > 0 && <>Training resumed from a saved checkpoint at {steps.map(step => step.toLocaleString()).join(" and ")} decisions
      (dashed rules), so the lines are broken there. </>}
    {windowed && <>The last-100-episode average restarts empty at the start of each training segment, and its first points
      cover only one or two episodes. The first {EPISODE_WINDOW_WARMUP} logged points of each segment are therefore not
      drawn. The downloadable data keeps every point.</>}
  </p>;
}
