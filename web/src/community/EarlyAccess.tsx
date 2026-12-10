import { useEffect, useState } from "react";
import {
  EARLY_ACCESS_CONSENT_TEXT, REMOVAL_KEY, earlyAccessBuildEnabled, earlyAccessOpen, fetchEarlyAccessConfig,
  joinEarlyAccess, leaveEarlyAccess, type EarlyAccessConfig,
} from "./earlyAccessApi";
import "./early-access.css";

function Contact({ value }: { value: string }) {
  const href = value.startsWith("https://") ? value : `mailto:${value}`;
  return <a className="early-access-link" href={href} rel="noreferrer">{value}</a>;
}

/**
 * Self-contained Early Access panel. Styled only with the shared design-system tokens and parchment
 * components (command-ui.css), so the imperial UI can place it anywhere without forking it.
 */
export function EarlyAccess({ config: given, buildEnabled = earlyAccessBuildEnabled() }: {
  config?: EarlyAccessConfig; buildEnabled?: boolean;
}) {
  const [config, setConfig] = useState<EarlyAccessConfig | undefined>(given);
  const [loading, setLoading] = useState(!given && buildEnabled);
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [canRemove, setCanRemove] = useState(() => !!localStorage.getItem(REMOVAL_KEY));

  useEffect(() => {
    if (given || !buildEnabled) return;
    let live = true;
    fetchEarlyAccessConfig().then(next => { if (live) setConfig(next); })
      .catch(() => undefined).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [given, buildEnabled]);

  const open = earlyAccessOpen(config, { VITE_EARLY_ACCESS: buildEnabled ? "1" : "0" });

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true); setStatus("");
    try {
      await joinEarlyAccess(email, consent, website);
      setEmail(""); setConsent(false); setCanRemove(true);
      setStatus("You're on the list. We'll only email you about Echelon Early Access.");
    } catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setStatus("");
    try {
      if (await leaveEarlyAccess()) setStatus("Done. If this browser added your email, it has been removed. "
        + "If your email was already on the list from an earlier signup, ask the privacy contact to delete it.");
      setCanRemove(false);
    } catch (error) { setStatus((error as Error).message); }
    finally { setBusy(false); }
  }

  return <section className="early-access parchment-notice" aria-labelledby="early-access-heading">
    <p className="early-access-eyebrow">Echelon</p>
    <h2 id="early-access-heading">Early Access list</h2>
    {loading ? <p role="status">Checking whether the list is open…</p> : !open ? <>
      <p>The Early Access list isn't open yet. Nothing on this page collects your email.</p>
      <p>You can play the current version in your browser now, with no account.</p>
      <a className="parchment-button parchment-button-secondary" href="/">Back to Echelon</a>
      {canRemove && <button type="button" className="parchment-button parchment-button-small" disabled={busy}
        onClick={() => void remove()}>Remove my email</button>}
      {status && <p role="status">{status}</p>}
    </> : <>
      <p>Echelon is a historical real-time strategy game that one student is building in public. Leave your email
        if you'd like to hear when Early Access playtests open. This doesn't create an account, cost anything or
        promise a date.</p>
      <form onSubmit={event => void submit(event)}>
        <label className="early-access-trap" aria-hidden="true">Leave this blank
          <input name="website" tabIndex={-1} autoComplete="off" value={website}
            onChange={event => setWebsite(event.target.value)} /></label>
        <label className="early-access-field">Email address
          <input type="email" name="email" autoComplete="email" inputMode="email" maxLength={254} required
            value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label className="early-access-consent">
          <input type="checkbox" checked={consent} required onChange={event => setConsent(event.target.checked)} />
          <span>{EARLY_ACCESS_CONSENT_TEXT}</span></label>
        <button className="parchment-button parchment-button-primary" disabled={busy || !consent || !email}>
          Join the list</button>
      </form>
      <div className="early-access-privacy">
        <h3>What we keep</h3>
        <p>Only your email address, the date you joined and which version of the text above you agreed to.
          No name, IP address or analytics are attached to it, and we don't sell or publish the list.
          Entries are deleted after 12 months, or sooner if you ask.</p>
        <p>To delete it, use the button below in this browser, or ask <Contact value={config!.contact} />.</p>
      </div>
      <button type="button" className="parchment-button parchment-button-small" disabled={!canRemove || busy}
        onClick={() => void remove()}>Remove my email</button>
      <p role="status" aria-live="polite">{status}</p>
    </>}
  </section>;
}
