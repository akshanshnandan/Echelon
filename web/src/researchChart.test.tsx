import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ResumeMarks, ResumeNote, resumeSteps, rolloutPath } from "./researchChart";

afterEach(cleanup);

const x = (steps: number) => steps / 10;
const y = (value: number) => value;

describe("research chart paths", () => {
  it("breaks the line at each training resume instead of joining segments", () => {
    const points = [
      { steps: 10, v: 1 }, { steps: 20, v: 2 }, // segment 0 ends at 20
      { steps: 30, v: -9 }, { steps: 40, v: null }, { steps: 50, v: 3 }, // segment 1
    ];
    const d = rolloutPath(points, point => point.v, [{ start_steps: 0 }, { start_steps: 20 }], x, y);
    expect(d).toBe("M1.00,1.00 L2.00,2.00 M3.00,-9.00 L5.00,3.00");
  });

  it("draws one continuous line when a run has no segments", () => {
    const d = rolloutPath([{ steps: 10, v: 1 }, { steps: 20, v: Number.NaN }, { steps: 30, v: 2 }], point => point.v, undefined, x, y);
    expect(d).toBe("M1.00,1.00 L3.00,2.00");
  });

  it("lists each resume step once across runs, ignoring the start at 0", () => {
    expect(resumeSteps([
      { segments: [{ start_steps: 0 }, { start_steps: 50048 }, { start_steps: 25024 }] },
      { segments: [{ start_steps: 0 }, { start_steps: 25024 }] },
      {},
    ])).toEqual([25024, 50048]);
  });

  it("skips the warm-up points of every segment for windowed averages and restarts the line after them", () => {
    const points = [10, 20, 30, 40, 50, 60].map((steps, index) => ({ steps, v: index }));
    // Segments: 0..30 and 30..60. With warmup 1, the first point of each segment is hidden.
    const d = rolloutPath(points, point => point.v, [{ start_steps: 0 }, { start_steps: 30 }], x, y, 1);
    expect(d).toBe("M2.00,1.00 L3.00,2.00 M5.00,4.00 L6.00,5.00");
  });

  it("explains the hidden warm-up points only for windowed metrics", () => {
    const { container } = render(<ResumeNote steps={[]} windowed />);
    expect(container.textContent).toMatch(/first 8 logged points of each segment are therefore not\s+drawn/);
    expect(container.textContent).toMatch(/downloadable data keeps every point/);
    expect(container.textContent).not.toMatch(/resumed/);
  });

  it("labels each resume and explains it, or says nothing for an unbroken run", () => {
    const { container } = render(<><svg><ResumeMarks steps={[25024, 50048]} x={x} /></svg><ResumeNote steps={[25024, 50048]} /></>);
    expect(container.querySelectorAll(".research-chart-resumes line")).toHaveLength(2);
    expect(container.querySelector(".research-chart-resume-note")?.textContent).toMatch(/at 25,024 and 50,048 decisions/);
    cleanup();
    expect(render(<ResumeNote steps={[]} />).container.innerHTML).toBe("");
  });
});
