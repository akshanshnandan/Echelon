import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FinalTestStudy } from "./FinalTestStudy";
import type { FinalTestSummary } from "./FinalTestStudy";
import summary from "../public/research/command_final_summary_v1.json";

describe("frozen Command final comparison", () => {
  it("shows all nine frozen group comparisons and the reserved provenance", () => {
    render(<FinalTestStudy data={summary as unknown as FinalTestSummary} map="all" />);
    expect(screen.getByRole("heading", { name: "The final AI tournament" })).toBeTruthy();
    expect(screen.getByText(/Nine trained generals played 8,640 battles/)).toBeTruthy();
    const details = screen.getByText("Technical Details").closest("details");
    expect(details?.open).toBe(false);
    expect(details?.textContent).toContain("9 pinned checkpoints");
    expect(screen.getAllByText("PPO fixed 50K")).toHaveLength(3);
    expect(screen.getByText("31.1%")).toBeTruthy();
  });

  it("uses measured per-map checkpoint scores", () => {
    render(<FinalTestStudy data={summary as unknown as FinalTestSummary} map="open_field" />);
    expect(screen.getByText("command-ppo-fixed-seed0-50k")).toBeTruthy();
    expect(screen.getAllByText("480")).toHaveLength(9);
  });
});
