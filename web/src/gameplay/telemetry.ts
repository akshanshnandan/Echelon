import { analyticsConsent, configureAnalytics, track } from "../analytics";
import { getConfig } from "../api";
import type { Setup } from "./field";

let ready: Promise<void> | undefined;
function fieldTrack(event: Parameters<typeof track>[0], properties: NonNullable<Parameters<typeof track>[1]>) {
  if (analyticsConsent() !== "on") return;
  ready ??= getConfig().then(config => {
    if (config.analytics) configureAnalytics(config.analytics);
  }).catch(() => undefined);
  void ready.then(() => track(event, properties));
}

export function fieldPageView() {
  fieldTrack("page_view", { page: "field_command" });
}

export function fieldMetric(event: Parameters<typeof track>[0], setup: Setup, extra: NonNullable<Parameters<typeof track>[1]> = {}) {
  fieldTrack(event, {
    mode: "field_command", map: setup.map ?? "crossroads", opponent: setup.difficulty, battle_size: setup.size, ...extra,
  });
}
