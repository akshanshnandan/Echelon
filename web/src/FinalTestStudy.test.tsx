import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { FinalTestStudy } from "./FinalTestStudy";
import type { FinalTestSummary } from "./FinalTestStudy";
import summary from "../public/research/command_final_summary_v1.json";

describe("frozen Command final comparison", () => {
  it("shows all nine frozen group comparisons and the reserved provenance", () => {
    render(<FinalTestStudy data={summary as unknown as FinalTestSummary} map="all" />);
    expect(screen.getByText(/8,640 battles/)).toBeTruthy();
    expect(screen.getAllByText("PPO fixed 50K")).toHaveLength(3);
    expect(screen.getByText("31.1%")).toBeTruthy();
  });

  it("uses measured per-map checkpoint scores", () => {
    render(<FinalTestStudy data={summary as unknown as FinalTestSummary} map="open_field" />);
    expect(screen.getByText("command-ppo-fixed-seed0-50k")).toBeTruthy();
    expect(screen.getAllByText("480")).toHaveLength(9);
  });
});
