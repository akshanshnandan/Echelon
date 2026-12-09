// Warns before the browser unloads an unfinished battle (Back button, closing
// the tab, typing a new address). In-app exits use the historical dialog in
// Battle.tsx and call `allow()` first so players are not asked twice.

export interface LeaveGuard {
  allow(): void;
  dispose(): void;
}

export function installLeaveGuard(target: Pick<Window, "addEventListener" | "removeEventListener">,
  shouldGuard: () => boolean): LeaveGuard {
  let allowed = false;
  function beforeUnload(event: BeforeUnloadEvent) {
    if (allowed || !shouldGuard()) return;
    event.preventDefault();
    // Legacy browsers require returnValue to be set to show the prompt.
    event.returnValue = "";
  }
  target.addEventListener("beforeunload", beforeUnload as EventListener);
  return {
    allow() { allowed = true; },
    dispose() { target.removeEventListener("beforeunload", beforeUnload as EventListener); },
  };
}
