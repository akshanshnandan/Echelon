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
 * An SVG path `d` through the finite points, with a new sub-path ("M") at the first point of each
 * training segment, so no line joins one segment to the next.
 */
export function rolloutPath<P extends { steps: number }>(points: P[], value: (point: P) => number | null | undefined,
  segments: TrainingSegment[] | undefined, x: (steps: number) => number, y: (value: number) => number): string {
  const starts = (segments ?? []).map(segment => segment.start_steps).filter(step => step > 0).sort((a, b) => a - b);
  let next = 0;
  const parts: string[] = [];
  let open = false;
  for (const point of points) {
    const v = value(point);
    if (typeof v !== "number" || !Number.isFinite(v)) continue;
    let resumed = false;
    while (next < starts.length && point.steps > starts[next]) { next += 1; resumed = true; }
    parts.push(`${open && !resumed ? "L" : "M"}${x(point.steps).toFixed(2)},${y(v).toFixed(2)}`);
    open = true;
  }
  return parts.join(" ");
}

/** Dashed rules where training resumed from a checkpoint, inside the 48–642 × 38–224 plot area, labelled above it. */
export function ResumeMarks({ steps, x }: { steps: number[]; x: (steps: number) => number }) {
  return <g className="research-chart-resumes" aria-hidden="true">
    {steps.map(step => <g key={step}>
      <line x1={x(step)} x2={x(step)} y1={38} y2={224} stroke="#a68143" strokeDasharray="3 4" strokeWidth="1" />
      <text x={x(step)} y={28} textAnchor="middle" fill="#bbc9c3" fontSize="11">resumed</text>
    </g>)}
  </g>;
}

/** The note that explains the dashed rules; renders nothing when no run was resumed. */
export function ResumeNote({ steps }: { steps: number[] }) {
  if (!steps.length) return null;
  return <p className="research-note research-chart-resume-note">Training resumed from a saved checkpoint
    at {steps.map(step => step.toLocaleString()).join(" and ")} decisions (dashed rules). The lines are broken there. The
    last-100-episode averages restart at each resume, so the first points after it cover only a few episodes and swing
    widely; they are recorded data, drawn as logged.</p>;
}
