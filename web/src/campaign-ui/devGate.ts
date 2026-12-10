// The Grand Campaign map is a hidden development prototype. It renders only on a Vite dev server
// (import.meta.env.DEV) and only when the address carries `?campaign-dev=1`. Production builds
// drop the branch entirely, and nothing in the app links to it.
export const campaignDevParam = "campaign-dev";

export function campaignDevEnabled(search: string, dev: boolean): boolean {
  if (!dev) return false;
  return new URLSearchParams(search).get(campaignDevParam) === "1";
}
