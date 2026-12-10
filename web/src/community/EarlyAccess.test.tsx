import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { EarlyAccess } from "./EarlyAccess";
import { EARLY_ACCESS_CONSENT_VERSION, REMOVAL_KEY, earlyAccessBuildEnabled, earlyAccessOpen } from "./earlyAccessApi";

const OPEN = { open: true, consent_version: EARLY_ACCESS_CONSENT_VERSION, contact: "privacy@example.org" };
const json = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } }));

beforeEach(() => localStorage.clear());
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

describe("Early Access switches", () => {
  it("is off unless the build flag and the server both say open with the same consent version", () => {
    expect(earlyAccessBuildEnabled({})).toBe(false);
    expect(earlyAccessBuildEnabled({ VITE_EARLY_ACCESS: "1" })).toBe(true);
    const on = { VITE_EARLY_ACCESS: "1" };
    expect(earlyAccessOpen(OPEN, {})).toBe(false);
    expect(earlyAccessOpen(undefined, on)).toBe(false);
    expect(earlyAccessOpen({ ...OPEN, open: false }, on)).toBe(false);
    expect(earlyAccessOpen({ ...OPEN, consent_version: "ea-v0" }, on)).toBe(false);
    expect(earlyAccessOpen(OPEN, on)).toBe(true);
  });
});

describe("Early Access panel", () => {
  it("shows no form and makes no request when the build flag is off", () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    render(<EarlyAccess buildEnabled={false} />);
    expect(screen.getByRole("heading", { name: "Early Access list" })).toBeTruthy();
    expect(screen.getByText(/isn't open yet/)).toBeTruthy();
    expect(screen.queryByLabelText("Email address")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("stays closed when the server reports no durable storage", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json({ early_access: { ...OPEN, open: false, contact: "" } })));
    render(<EarlyAccess buildEnabled />);
    await screen.findByText(/isn't open yet/);
    expect(screen.queryByLabelText("Email address")).toBeNull();
  });

  it("requires consent, sends the consent version and keeps the removal token", async () => {
    const fetch = vi.fn((url: string, init?: RequestInit) => {
      void init;
      return url === "/api/config" ? json({ early_access: OPEN }) : json({ status: "received", removal_token: "t".repeat(43) }, 202);
    });
    vi.stubGlobal("fetch", fetch);
    render(<EarlyAccess buildEnabled />);
    const email = await screen.findByLabelText("Email address");
    const join = screen.getByRole("button", { name: "Join the list" }) as HTMLButtonElement;
    fireEvent.change(email, { target: { value: "ada@example.org" } });
    expect(join.disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox"));
    expect(join.disabled).toBe(false);
    expect(screen.getByRole("link", { name: "privacy@example.org" }).getAttribute("href")).toBe("mailto:privacy@example.org");
    fireEvent.submit(join.closest("form")!);
    await screen.findByText(/You're on the list/);
    const [url, init] = fetch.mock.calls[1];
    expect(url).toBe("/api/early-access");
    expect(JSON.parse(String(init?.body))).toEqual({ email: "ada@example.org", consent: true,
      consent_version: EARLY_ACCESS_CONSENT_VERSION, website: "" });
    expect(localStorage.getItem(REMOVAL_KEY)).toBe("t".repeat(43));
    expect(document.body.textContent).toContain("No name, IP address or analytics");
  });

  it("removes the email with the stored token and reports server errors", async () => {
    localStorage.setItem(REMOVAL_KEY, "r".repeat(43));
    const fetch = vi.fn((_url: string, init?: RequestInit) => {
      void init;
      return json({ status: "removed" });
    });
    vi.stubGlobal("fetch", fetch);
    render(<EarlyAccess buildEnabled config={OPEN} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove my email" }));
    // The server answers the same for every token, so the message must not overclaim a removal.
    const message = await screen.findByText(/If this browser added your email, it has been removed/);
    expect(message.textContent).toMatch(/ask the privacy contact/);
    expect(screen.queryByText(/^Your email was removed/)).toBeNull();
    expect(fetch).toHaveBeenCalledWith("/api/early-access/remove", expect.objectContaining({ method: "POST" }));
    expect(JSON.parse(String(fetch.mock.calls[0][1]?.body))).toEqual({ token: "r".repeat(43) });
    expect(localStorage.getItem(REMOVAL_KEY)).toBeNull();
    await waitFor(() => expect((screen.getByRole("button", { name: "Remove my email" }) as HTMLButtonElement).disabled).toBe(true));
  });

  it("shows the server's refusal instead of claiming success", async () => {
    vi.stubGlobal("fetch", vi.fn(() => json({ detail: "The Early Access list is not accepting emails yet" }, 503)));
    render(<EarlyAccess buildEnabled config={OPEN} />);
    fireEvent.change(screen.getByLabelText("Email address"), { target: { value: "ada@example.org" } });
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.submit(screen.getByRole("button", { name: "Join the list" }).closest("form")!);
    await screen.findByText("The Early Access list is not accepting emails yet");
    expect(localStorage.getItem(REMOVAL_KEY)).toBeNull();
  });
});
