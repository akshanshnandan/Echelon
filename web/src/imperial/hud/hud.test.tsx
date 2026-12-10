import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BattleHudLayout, CommandBar, CommandButton, CommandMenu, HudBrand, HudObjective, HudRegimentCard, HudRoster, HudTimeControls,
  LeaveBattleDialog, MinimapFrame, UnitDetailsPanel } from ".";

afterEach(cleanup);

describe("Battle HUD kit", () => {
  it("layout publishes its band heights as --hud-top / --hud-bottom camera insets, zero in clean view", () => {
    const height = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(48);
    const { container, rerender } = render(<BattleHudLayout top={<span>top</span>} stage={<canvas />} bottom={<span>deck</span>} />);
    const shell = container.querySelector<HTMLElement>(".imp-hud-layout")!;
    expect(shell.style.getPropertyValue("--hud-top")).toBe("48px");
    expect(shell.style.getPropertyValue("--hud-bottom")).toBe("48px");
    rerender(<BattleHudLayout clean top={<span>top</span>} stage={<canvas />} bottom={<span>deck</span>} />);
    expect(shell.style.getPropertyValue("--hud-top")).toBe("0px");
    expect(shell.style.getPropertyValue("--hud-bottom")).toBe("0px");
    height.mockRestore();
  });

  it("appends caller hook classes and passes the regiment tone through", () => {
    const { container } = render(<BattleHudLayout classNames={{ root: "field-hud", top: "field-control", stage: "field-stage", deck: "battle-command-deck" }}
      top={<HudObjective className="hook-objective" title="Orchard Vale" status="Battle" clock="1:00" label="Objective" value="Held" />}
      stage={<UnitDetailsPanel className="hook-details" title="Line infantry" />}
      bottom={<>
        <HudRegimentCard className="battle-regiment" tone="warn" id={1} name="1. Line infantry" kind="infantry" alive={50} total={60}
          morale={.7} status="Holding" onPick={vi.fn()} onInspect={vi.fn()} />
        <CommandButton className="hook-command" label="Hold" onClick={vi.fn()} />
        <CommandMenu className="hook-menu" label="More orders"><span>Rally</span></CommandMenu>
      </>} />);
    for (const [kit, hook] of [["imp-hud-layout", "field-hud"], ["imp-hud-top", "field-control"], ["imp-hud-stage", "field-stage"],
      ["imp-hud-deck", "battle-command-deck"], ["imp-hud-objective", "hook-objective"], ["imp-hud-details", "hook-details"],
      ["imp-hud-card", "battle-regiment"], ["imp-hud-command-menu", "hook-menu"]]) {
      expect(container.querySelector(`.${kit}.${hook}`), `${kit} + ${hook}`).not.toBeNull();
    }
    expect(screen.getByRole("button", { name: "Hold" }).className).toBe("imp-hud-command hook-command");
    const card = screen.getByRole("button", { name: /^1\. Line infantry/ });
    expect(card.getAttribute("data-tone")).toBe("warn");
    expect(card.getAttribute("aria-pressed")).toBe("false");
  });
  it("brand asks the caller to confirm leaving instead of navigating", () => {
    const onHome = vi.fn();
    render(<HudBrand onHome={onHome} />);
    fireEvent.click(screen.getByRole("button", { name: "Echelon home" }));
    expect(onHome).toHaveBeenCalledOnce();
  });

  it("leave dialog returns to the current environment's home, never a hardcoded host", () => {
    const ref = createRef<HTMLDialogElement>();
    const { container } = render(<LeaveBattleDialog dialogRef={ref} destination="home" exitLabel="Change army" onStay={vi.fn()} onLeaveArmy={vi.fn()} />);
    const link = container.querySelector("a")!;
    expect(link.textContent).toBe("Return to Echelon");
    expect(link.getAttribute("href")).toBe("./");
    expect(container.textContent).toContain("Leave the battlefield?");
    expect(container.textContent).toContain("Stay in battle");
  });

  it("objective keeps the accessible progress names used by the battle tests", () => {
    render(<HudObjective title="Crossroads" status="Battle" clock="1:05" label="Objective" value="Blue holds" hint="Hold the circle"
      sides={[{ side: "blue", label: "You", text: "12/85s", value: 24, max: 170 }, { side: "red", label: "Opponent", text: "0/85s", value: 0, max: 170 }]} />);
    expect(screen.getByRole("progressbar", { name: "blue objective control" })).toBeTruthy();
    expect(screen.getByRole("progressbar", { name: "red objective control" })).toBeTruthy();
    cleanup();
    render(<HudObjective title="Ridge" status="Battle" clock="0:10" label="Victory" value="Undecided" strength={{ you: 300, opponent: 280 }} />);
    expect(screen.getByLabelText("Army strength").textContent).toContain("You 300 fit · Opponent 280 fit");
  });

  it("time controls switch from Begin Battle to Pause and report speed changes", () => {
    const onBegin = vi.fn(), onSpeed = vi.fn();
    const props = { onBegin, onToggle: vi.fn(), speed: 1, speeds: [0.5, 1, 2], onSpeed, onHelp: vi.fn() };
    const { rerender } = render(<HudTimeControls phase="deploy" running={false} {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Begin Battle" }));
    expect(onBegin).toHaveBeenCalled();
    fireEvent.change(screen.getByRole("combobox", { name: "Battle speed" }), { target: { value: "2" } });
    expect(onSpeed).toHaveBeenCalledWith(2);
    rerender(<HudTimeControls phase="battle" running {...props} />);
    expect(screen.getByRole("button", { name: "Pause" })).toBeTruthy();
  });

  it("regiment cards pick with shift and report inspection; fallen regiments are disabled", () => {
    const onPick = vi.fn(), onInspect = vi.fn();
    render(<HudRoster label="Formation orders">
      <HudRegimentCard id={3} name="Line Infantry" kind="line_infantry" alive={90} total={120} morale={0.8} status="Holding"
        selected onPick={onPick} onInspect={onInspect} />
      <HudRegimentCard id={4} name="Hussars" kind="cavalry" alive={0} total={60} morale={0} status="Destroyed" onPick={vi.fn()} onInspect={vi.fn()} />
    </HudRoster>);
    const card = screen.getByRole("button", { name: /Line Infantry/ });
    expect(card.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(card, { shiftKey: true });
    expect(onPick).toHaveBeenCalledWith(true);
    fireEvent.mouseEnter(card);
    expect(onInspect).toHaveBeenCalledWith(3);
    expect((screen.getByRole("button", { name: /Hussars/ }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("command bar passes accessible names, pressed and disabled states through", () => {
    const onClick = vi.fn();
    render(<CommandBar>
      <CommandButton icon="move" label="Move" ariaLabel="Order" pressed onClick={onClick} />
      <CommandButton icon="rally" label="Rally" disabled onClick={vi.fn()} />
      <CommandMenu label="More orders"><CommandButton icon="queue" label="Queue" onClick={vi.fn()} /></CommandMenu>
    </CommandBar>);
    const order = screen.getByRole("button", { name: "Order" });
    expect(order.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(order);
    expect(onClick).toHaveBeenCalled();
    expect((screen.getByRole("button", { name: "Rally" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("toolbar", { name: "Formation orders" })).toBeTruthy();
  });

  it("commands expose keyboard shortcuts and menus can carry an engraved icon", () => {
    const { container } = render(<CommandBar>
      <CommandButton icon="hold" label="Hold" keys="H" onClick={vi.fn()} />
      <CommandButton label="Attack" hint="A / click" keys="A" onClick={vi.fn()} />
      <CommandMenu icon="formation" label="Formation"><span>Line</span></CommandMenu>
    </CommandBar>);
    const hold = screen.getByRole("button", { name: "Hold" });
    expect(hold.getAttribute("aria-keyshortcuts")).toBe("H");
    expect(hold.querySelector("kbd")?.textContent).toBe("H");
    expect(screen.getByRole("button", { name: "Attack" }).querySelector("kbd")?.textContent).toBe("A / click");
    expect(container.querySelector(".imp-hud-command-menu summary svg.imp-hud-icon")).toBeTruthy();
  });

  it("regiment cards show a painted portrait in place of the silhouette when given one", () => {
    const { container } = render(<HudRegimentCard id={3} name="4. Heavy cavalry" kind="cavalry" alive={80} total={80} morale={1}
      status="Holding" tone="danger" portrait={<img src="/portrait.webp" alt="" />} onPick={vi.fn()} onInspect={vi.fn()} />);
    const art = container.querySelector(".imp-hud-card__art")!;
    expect(art.querySelector("img")?.getAttribute("src")).toBe("/portrait.webp");
    expect(art.querySelector("svg")).toBeNull();
    expect(container.querySelector(".imp-hud-card")?.getAttribute("data-tone")).toBe("danger");
  });

  it("minimap keeps its show/hide wording and details panel lists stats", () => {
    const onToggle = vi.fn();
    const { rerender } = render(<MinimapFrame open onToggle={onToggle}><svg data-testid="chart" /></MinimapFrame>);
    expect(screen.getByTestId("chart")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hide map" }));
    expect(onToggle).toHaveBeenCalled();
    rerender(<MinimapFrame open={false} onToggle={onToggle}><svg data-testid="chart" /></MinimapFrame>);
    expect(screen.queryByTestId("chart")).toBeNull();
    render(<UnitDetailsPanel title="Line Infantry" subtitle="Musket line" stats={[{ label: "Fit", value: 90 }, { label: "Morale", value: 72, tone: "warn" }]} />);
    const panel = screen.getByRole("region", { name: "Selected regiment" });
    expect(panel.textContent).toContain("Morale72");
  });
});
