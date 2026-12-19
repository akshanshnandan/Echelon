import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LaunchHome } from "../LaunchHome";
import { CampaignPage } from "./CampaignPage";
import { HistoricalTabs, HistoricalToggle, NoticeMessage, PageHeading } from "./components";
import { ArchiveLedger, type ArchiveRecording } from "./ArchiveLedger";
import { ImperialHeader } from "./ImperialHeader";
import { customBattleHref, fieldTrainingHref, imperialHref, navigationLinks, quickBattleHref } from "./routes";
import { SettingsPage } from "./SettingsPage";

afterEach(() => { cleanup(); localStorage.clear(); });

const home = () => render(<LaunchHome onArena={vi.fn()} onReplays={vi.fn()} onSettings={vi.fn()} onCampaign={vi.fn()}
  onPrivacy={vi.fn()} onFeedback={vi.fn()} playtestSignup={false} />);

describe("Imperial routes", () => {
  it("are relative, so the wordmark returns to the current environment's home", () => {
    for (const unified of [false, true]) {
      const hrefs = [imperialHref("home", unified), ...navigationLinks(unified).map(link => link.href),
        quickBattleHref(unified), customBattleHref(unified), fieldTrainingHref(unified)];
      for (const href of hrefs) {
        expect(href.startsWith("./")).toBe(true);
        expect(href).not.toMatch(/https?:|playechelon|localhost/);
      }
    }
    expect(imperialHref("home")).toBe("./");
  });

  it("start Quick Battle immediately and keep Field Training optional", () => {
    expect(quickBattleHref(false)).toBe("./field-command.html?quick=1");
    expect(quickBattleHref(true)).toBe("./field-command.html?v2preview=1&quick=1");
    expect(customBattleHref(false)).toContain("army=custom");
    expect(fieldTrainingHref(false)).toContain("training=1");
  });
});

describe("ImperialHeader", () => {
  it("shows the seven destinations in order with one current page", () => {
    render(<ImperialHeader active="replays" sound={false} audioCues={false} />);
    const nav = screen.getByRole("navigation", { name: "Echelon" });
    const links = within(nav).getAllByRole("link");
    expect(links.map(link => link.textContent)).toEqual(["Play", "Campaign", "Multiplayer", "AI Arena", "Replays", "Research", "Settings"]);
    expect(links.filter(link => link.getAttribute("aria-current") === "page").map(link => link.textContent)).toEqual(["Replays"]);
    expect(screen.getByRole("link", { name: "Echelon home" }).getAttribute("href")).toBe("./");
  });

  it("keeps same-page destinations in the app when the page handles them", () => {
    const onNavigate = vi.fn(() => true);
    render(<ImperialHeader sound={false} audioCues={false} onNavigate={onNavigate} />);
    const event = new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 });
    screen.getByRole("link", { name: "Settings" }).dispatchEvent(event);
    expect(onNavigate).toHaveBeenCalledWith("settings");
    expect(event.defaultPrevented).toBe(true);
  });

  it("asks before leaving when there is unsaved work", () => {
    const onNavigate = vi.fn(() => true);
    render(<ImperialHeader sound={false} audioCues={false} onNavigate={onNavigate} leaveMessage="Your army is not saved." />);
    fireEvent.click(screen.getByRole("link", { name: "Replays" }));
    expect(onNavigate).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Leave this page?" })).toBeTruthy();
    expect(screen.getByText("Your army is not saved.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Stay" }));
    expect(screen.queryByText("Your army is not saved.")?.closest("dialog")?.hasAttribute("open") ?? false).toBe(false);
  });

  it("Play opens the same battle chooser as the homepage instead of a separate page", () => {
    render(<ImperialHeader active="replays" sound={false} audioCues={false} />);
    const play = screen.getByRole("link", { name: "Play" });
    expect(play.getAttribute("href")).toBe("./field-command.html");
    expect(play.getAttribute("aria-haspopup")).toBe("dialog");
    const notPrevented = fireEvent.click(play, { button: 0 });
    expect(notPrevented).toBe(false);
    const chooser = screen.getByRole("dialog", { name: "Choose your battle" });
    expect(within(chooser).getByRole("link", { name: "Quick Battle" }).getAttribute("href")).toBe(quickBattleHref(false));
    expect(within(chooser).getByRole("link", { name: "Custom Battle" })).toBeTruthy();
    expect(within(chooser).getByRole("link", { name: "Field Training" })).toBeTruthy();
  });

  it("homepage variant is a utility bar without the centre navigation", () => {
    render(<ImperialHeader variant="home" sound={false} audioCues={false} />);
    expect(screen.queryByRole("navigation", { name: "Echelon" })).toBeNull();
    expect(screen.getByRole("link", { name: "Echelon home" })).toBeTruthy();
  });

  it("the sound horn keeps one name and reports its state with aria-pressed", () => {
    localStorage.removeItem("echelon-menu-audio");
    render(<ImperialHeader variant="home" audioCues={false} />);
    const horn = screen.getByRole("button", { name: "Interface sounds" });
    expect(horn.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(horn);
    expect(screen.getByRole("button", { name: "Interface sounds" }).getAttribute("aria-pressed")).toBe("true");
    // The preference is shared module state: switch it back off for the tests that follow.
    fireEvent.click(screen.getByRole("button", { name: "Interface sounds" }));
    expect(screen.getByRole("button", { name: "Interface sounds" }).getAttribute("aria-pressed")).toBe("false");
    localStorage.removeItem("echelon-menu-audio");
  });
});

describe("Homepage", () => {
  it("has exactly the six menu items in order, Play first, and no tagline", () => {
    const { container } = home();
    const menu = screen.getByRole("navigation", { name: "Main menu" });
    const items = [...menu.querySelectorAll("a, button")].map(item => item.textContent?.trim());
    expect(items).toEqual(["Play", "Campaign", "Multiplayer", "AI Arena", "Replays", "Settings"]);
    expect([...menu.querySelectorAll(".imp-btn--crimson")].map(item => item.textContent)).toEqual(["Play"]);
    expect(screen.getByRole("heading", { level: 1, name: "Echelon" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/battlefield is evolving/i);
    expect(container.textContent).not.toMatch(/ranked|players online|level \d/i);
    expect(screen.getAllByText("Play")).toHaveLength(1);
  });

  it("Play opens a choice of Quick Battle, Custom Battle and optional Field Training", () => {
    home();
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    const dialog = screen.getByRole("dialog", { name: "Choose your battle" });
    const choices = within(dialog).getAllByRole("link");
    expect(choices.map(link => link.textContent)).toEqual(["Quick Battle", "Custom Battle", "Field Training"]);
    expect(choices[0].getAttribute("href")).toBe(quickBattleHref());
    expect(within(dialog).getByText("Optional.")).toBeTruthy();
  });
});

describe("Interior pages", () => {
  it("labels Campaign as a future vision, not a playable mode", () => {
    render(<CampaignPage />);
    expect(screen.getByText(/Future vision · not yet playable/)).toBeTruthy();
    expect(screen.getByText(/does not exist in the game today/)).toBeTruthy();
    // The concept plate is tagged as concept and written in the conditional; it offers no fake progress.
    expect(screen.getByText("Concept only · not implemented")).toBeTruthy();
    const movements = within(screen.getByRole("list")).getAllByRole("heading", { level: 3 }).map(h => h.textContent);
    expect(movements).toEqual(["I. Muster", "II. Engage", "III. Carry forward"]);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText(/coming soon|release date|save game/i)).toBeNull();
  });

  it("offers the real campaign prototype only in the unified preview", () => {
    const { unmount } = render(<CampaignPage preview />);
    expect(screen.getByRole("link", { name: /Open campaign prototype/i }).getAttribute("href")).toBe("./?campaign-dev=1");
    expect(screen.getByText(/Development prototype · local saves/)).toBeTruthy();
    expect(screen.getByRole("heading", { name: "The wider campaign vision" })).toBeTruthy();
    expect(screen.getByText(/hosted world could keep strategic turns/)).toBeTruthy();
    unmount();
    render(<CampaignPage preview={false} />);
    expect(screen.queryByRole("link", { name: /Open campaign prototype/i })).toBeNull();
  });

  it("alerts lead with the sentence and set the HTTP status in small print", () => {
    render(<p className="form-error" role="alert"><NoticeMessage text="The Echelon server could not be reached. Please try again shortly. (HTTP 502)" /></p>);
    const alert = screen.getByRole("alert");
    expect(alert.querySelector(".imp-notice__text")?.textContent).toBe("The Echelon server could not be reached. Please try again shortly.");
    expect(alert.querySelector("small.imp-notice__code")?.textContent).toBe("HTTP 502");
    cleanup();
    render(<p role="alert"><NoticeMessage text="Game session expired. Start a new battle." /></p>);
    expect(screen.getByRole("alert").textContent).toBe("Game session expired. Start a new battle.");
    expect(screen.getByRole("alert").querySelector("small")).toBeNull();
  });

  it("Settings switches sections and writes the sound preference", () => {
    const choose = vi.fn();
    render(<SettingsPage analytics={{ available: true, blocked: false, on: false, choose }} onPrivacy={vi.fn()} />);
    expect(screen.getByRole("tablist", { name: "Settings sections" }).getAttribute("aria-orientation")).toBe("vertical");
    fireEvent.click(screen.getByRole("tab", { name: "Sound" }));
    const sound = screen.getByRole("switch", { name: "Interface sounds" });
    expect(sound.getAttribute("aria-checked")).toBe("false");
    fireEvent.click(sound);
    expect(screen.getByRole("switch", { name: "Interface sounds" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(screen.getByRole("tab", { name: "Privacy" }));
    fireEvent.click(screen.getByRole("switch", { name: "Optional usage analytics" }));
    expect(choose).toHaveBeenCalledWith(true);
  });

  it("Settings tabs carry decorative engraved icons without changing their names", () => {
    render(<SettingsPage analytics={{ available: false, blocked: false, on: false, choose: vi.fn() }} onPrivacy={vi.fn()} />);
    for (const name of ["Interface", "Sound", "Privacy"]) {
      const tab = screen.getByRole("tab", { name });
      expect(tab.textContent).toBe(name);
      expect(tab.querySelector("svg.imp-tabs__icon")?.getAttribute("aria-hidden")).toBe("true");
    }
  });

  it("Restore defaults resets interface and sound but never analytics consent", () => {
    const choose = vi.fn();
    render(<SettingsPage analytics={{ available: true, blocked: false, on: true, choose }} onPrivacy={vi.fn()} />);
    const note = () => document.getElementById("settings-restore-note")?.textContent ?? "";
    fireEvent.click(screen.getByRole("radio", { name: /Commander Mode/ }));
    fireEvent.click(screen.getByRole("tab", { name: "Sound" }));
    fireEvent.click(screen.getByRole("switch", { name: "Interface sounds" }));
    expect(localStorage.getItem("echelon-interface-mode")).toContain("commander");
    expect(note()).toMatch(/leaves analytics consent unchanged/);
    const restore = screen.getByRole("button", { name: "Restore defaults" });
    expect((restore as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(restore);
    expect(note()).toBe("Interface and sound preferences restored. Analytics consent is unchanged.");
    expect(screen.getByRole("switch", { name: "Interface sounds" }).getAttribute("aria-checked")).toBe("false");
    expect(JSON.parse(localStorage.getItem("echelon-menu-audio") ?? "{}")).toEqual({ enabled: false, volume: 0.3 });
    fireEvent.click(screen.getByRole("tab", { name: "Interface" }));
    expect((screen.getByRole("radio", { name: /Simple Mode/ }) as HTMLInputElement).checked).toBe(true);
    expect(note()).toMatch(/at their defaults/);
    fireEvent.click(screen.getByRole("tab", { name: "Privacy" }));
    expect(screen.getByRole("switch", { name: "Optional usage analytics" }).getAttribute("aria-checked")).toBe("true");
    expect(choose).not.toHaveBeenCalled();
  });
});

describe("Battle archive", () => {
  it("lists each bundled recording with ruleset and an accessible View replay command", () => {
    const opened: string[] = [];
    const recordings: ArchiveRecording[] = [
      { key: "command", title: "Command sample battle", detail: "Ridge and Forest", ruleset: "Command", icon: "sabres", open: () => opened.push("command") },
      { key: "classic", title: "Classic sample", detail: "Original research environment", ruleset: "Classic", icon: "book", open: () => opened.push("classic") },
    ];
    render(<ArchiveLedger recordings={recordings} />);
    expect(screen.getByRole("heading", { name: "Recordings in the archive" })).toBeTruthy();
    const table = screen.getByRole("table", { name: "Bundled recordings" });
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("Command")).toBeTruthy();
    expect(within(rows[1]).getByText("Original research environment")).toBeTruthy();
    // No column that says the same thing on every row (every recording is Blue against Red).
    expect(within(table).queryByRole("columnheader", { name: "Armies" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "View replay: Classic sample" }));
    fireEvent.click(screen.getByRole("button", { name: "View replay: Command sample battle" }));
    expect(opened).toEqual(["classic", "command"]);
  });

  it("frames a laurelled page title without adding laurels to the accessible name", () => {
    const { container } = render(<PageHeading laurels eyebrow="Battle archive" title="Replays" />);
    expect(screen.getByRole("heading", { level: 1, name: "Replays" })).toBeTruthy();
    expect(container.querySelectorAll(".imp-heading__laurel")).toHaveLength(2);
    expect(container.querySelector(".imp-heading--laurels")).toBeTruthy();
  });
});

describe("Imperial components", () => {
  it("historical tabs move with the arrow keys for their orientation", () => {
    const onChange = vi.fn();
    const tabs = [{ id: "a", label: "Alpha" }, { id: "b", label: "Bravo" }, { id: "c", label: "Charlie" }];
    render(<HistoricalTabs tabs={tabs} value="a" onChange={onChange} label="Sections" idBase="t" orientation="vertical" />);
    fireEvent.keyDown(screen.getByRole("tab", { name: "Alpha" }), { key: "ArrowDown" });
    expect(onChange).toHaveBeenLastCalledWith("b");
    fireEvent.keyDown(screen.getByRole("tab", { name: "Alpha" }), { key: "ArrowUp" });
    expect(onChange).toHaveBeenLastCalledWith("c");
  });

  it("toggle states its value in words, not colour alone", () => {
    render(<HistoricalToggle label="Analytics" checked={false} onChange={vi.fn()} />);
    const toggle = screen.getByRole("switch", { name: "Analytics" });
    expect(toggle.textContent).toMatch(/Off/);
  });
});
