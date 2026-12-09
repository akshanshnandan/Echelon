import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { OVERVIEW_GENERALS, ResearchLab } from "./ResearchLab";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AI Overview dossier", () => {
  it("introduces every Arena general and the trained policy without fetching data", () => {
    const fetch = vi.fn(() => new Promise<Response>(() => undefined));
    vi.stubGlobal("fetch", fetch);
    render(<ResearchLab initialView="overview" />);
    const dossier = screen.getByRole("region", { name: "AI Overview" });
    for (const name of ["Balanced", "Aggressive", "Defensive", "Maneuver", "Candidate PPO"])
      expect(within(dossier).getByRole("heading", { name })).toBeTruthy();
    expect(OVERVIEW_GENERALS.filter((general) => "trained" in general && general.trained)).toHaveLength(1);
    expect(screen.queryByRole("status")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("reports the verified figures with their honesty caveats", () => {
    render(<ResearchLab initialView="overview" />);
    const dossier = screen.getByRole("region", { name: "AI Overview" });
    expect(within(dossier).getByText("0 / 64")).toBeTruthy();
    expect(within(dossier).getByText("70 / 72")).toBeTruthy();
    expect(within(dossier).getByText("61 / 72")).toBeTruthy();
    expect(dossier.textContent).toContain("extra training time alone does not explain the improvement");
    expect(dossier.textContent).toContain("verified replay, not live inference");
    expect(dossier.textContent).toContain("separate Command v4 simulator study");
  });

  it("switches between the overview and the research views", () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<ResearchLab initialView="overview" />);
    const tabs = screen.getByRole("navigation", { name: "AI Laboratory views" });
    expect(within(tabs).getByRole("button", { name: "AI Overview" }).className).toBe("selected");
    fireEvent.click(screen.getByRole("button", { name: "Open Research Lab" }));
    expect(within(tabs).getByRole("button", { name: "Research Lab" }).className).toBe("selected");
    expect(screen.queryByRole("region", { name: "AI Overview" })).toBeNull();
    expect(screen.getByRole("status").textContent).toContain("Loading verified research artifacts");
    fireEvent.click(within(tabs).getByRole("button", { name: "AI Overview" }));
    expect(screen.getByRole("region", { name: "AI Overview" })).toBeTruthy();
  });
});
