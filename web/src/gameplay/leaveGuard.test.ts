// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { installLeaveGuard } from "./leaveGuard";

function unload(target: EventTarget) {
  const event = new Event("beforeunload", { cancelable: true }) as BeforeUnloadEvent;
  target.dispatchEvent(event);
  return event.defaultPrevented;
}

describe("battle leave guard", () => {
  it("asks before unloading an unfinished battle", () => {
    const target = new EventTarget() as unknown as Window;
    let active = true;
    const guard = installLeaveGuard(target, () => active);
    expect(unload(target)).toBe(true);
    active = false;
    expect(unload(target)).toBe(false);
    guard.dispose();
  });

  it("stays quiet after an in-app confirmed exit or disposal", () => {
    const target = new EventTarget() as unknown as Window;
    const guard = installLeaveGuard(target, () => true);
    guard.allow();
    expect(unload(target)).toBe(false);
    const second = installLeaveGuard(target, () => true);
    second.dispose();
    expect(unload(target)).toBe(false);
    guard.dispose();
  });
});
