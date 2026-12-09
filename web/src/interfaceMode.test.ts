import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  defaultInterfaceMode, interfaceModeKey, parseInterfaceMode, readInterfaceMode,
  subscribeInterfaceMode, useInterfaceMode, writeInterfaceMode,
} from "./interfaceMode";

afterEach(() => localStorage.clear());

describe("interface mode preference", () => {
  it("defaults new players to Simple Mode", () => {
    expect(defaultInterfaceMode).toBe("simple");
    expect(readInterfaceMode()).toBe("simple");
  });

  it("rejects unknown stored values", () => {
    expect(parseInterfaceMode("commander")).toBe("commander");
    expect(parseInterfaceMode("expert")).toBe("simple");
    expect(parseInterfaceMode(null)).toBe("simple");
    localStorage.setItem(interfaceModeKey, "debug");
    expect(readInterfaceMode()).toBe("simple");
  });

  it("persists the choice and notifies listeners in the same tab", () => {
    const seen: string[] = [];
    const stop = subscribeInterfaceMode(mode => seen.push(mode));
    writeInterfaceMode("commander");
    expect(localStorage.getItem(interfaceModeKey)).toBe("commander");
    expect(readInterfaceMode()).toBe("commander");
    stop();
    writeInterfaceMode("simple");
    expect(seen).toEqual(["commander"]);
  });

  it("follows changes made in another tab", () => {
    const seen: string[] = [];
    const stop = subscribeInterfaceMode(mode => seen.push(mode));
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated", newValue: "commander" }));
    window.dispatchEvent(new StorageEvent("storage", { key: interfaceModeKey, newValue: "commander" }));
    stop();
    expect(seen).toEqual(["commander"]);
  });

  it("keeps every hook in sync so a mid-match switch updates the open battle", () => {
    const settings = renderHook(() => useInterfaceMode());
    const battle = renderHook(() => useInterfaceMode());
    expect(battle.result.current[0]).toBe("simple");
    act(() => settings.result.current[1]("commander"));
    expect(settings.result.current[0]).toBe("commander");
    expect(battle.result.current[0]).toBe("commander");
  });
});
