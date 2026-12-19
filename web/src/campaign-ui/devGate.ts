// The Grand Campaign map is an opt-in development prototype. Vite development
// and unified-preview builds may open it with ?campaign-dev=1. Production
// builds drop the branch entirely.
export const campaignDevParam = "campaign-dev";

export function campaignDevEnabled(search: string, dev: boolean, unifiedPreview = false): boolean {
  if (!dev && !unifiedPreview) return false;
  return new URLSearchParams(search).get(campaignDevParam) === "1";
}
