// The one global header for every interior, non-battle page: dark polished wood with a brass
// rule, crest + wordmark on the left (always the current environment's home), the seven
// destinations in the centre, and only controls that genuinely work on the right.
import { useEffect, useId, useState, type MouseEvent, type ReactNode } from "react";
import { Crest } from "./Crest";
import { EngravedIconButton, ImperialButton, ImperialDialog, ParchmentButton } from "./components";
import { imperialHref, navigationLinks, type ImperialDestination } from "./routes";
import { PlayChooser } from "./PlayChooser";
import { useMenuAudioCues, useMenuAudioPreferences } from "../MenuAudio";

/** Small crest + engraved wordmark. Links home with a relative URL. */
export function ImperialWordmark({ href = imperialHref("home"), onClick, compact }: {
  href?: string; onClick?: (event: MouseEvent<HTMLAnchorElement>) => void; compact?: boolean;
}) {
  return <a className={compact ? "imp-wordmark imp-wordmark--compact" : "imp-wordmark"} href={href} onClick={onClick} aria-label="Echelon home">
    <Crest size={compact ? 30 : 36} className="imp-wordmark__crest" />
    <span className="imp-wordmark__text" aria-hidden="true">Echelon</span>
  </a>;
}

/** Interface-sound toggle (the menu cues are opt-in and off by default). The name stays fixed; aria-pressed carries the state. */
export function SoundToggle() {
  const [settings, update] = useMenuAudioPreferences();
  const on = settings.enabled && settings.volume > 0;
  return <EngravedIconButton icon={on ? "horn" : "horn-off"} pressed={on} data-audio-toggle=""
    label="Interface sounds"
    onClick={() => update({ enabled: !on, volume: settings.volume > 0 ? settings.volume : .3 })} />;
}

export function ImperialHeader({ active, variant = "interior", controls, leaveMessage, sound = true, audioCues = true, onNavigate }: {
  /** The destination this page belongs to; it gets the crimson active tab and aria-current. */
  active?: ImperialDestination;
  /** `home` keeps only the thin utility bar (no centre navigation; the homepage menu is the nav). */
  variant?: "interior" | "home";
  /** Additional right-hand controls. Only add controls that work on this page. */
  controls?: ReactNode;
  /** When set, leaving through the header asks for confirmation first (active battle, unsaved changes). */
  leaveMessage?: string | null;
  sound?: boolean;
  audioCues?: boolean;
  /**
   * Single-page apps can keep same-document destinations in place: return true when the
   * destination was handled without a page load. Links still carry real hrefs.
   */
  onNavigate?: (id: ImperialDestination) => boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const menuId = useId();
  useMenuAudioCues(audioCues);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menuOpen]);

  function follow(id: ImperialDestination) {
    return (event: MouseEvent<HTMLAnchorElement>) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (leaveMessage) {
        event.preventDefault();
        setPending(event.currentTarget.href);
        return;
      }
      if (onNavigate?.(id)) {
        event.preventDefault();
        setMenuOpen(false);
        return;
      }
      // Play has one entry point everywhere: the same chooser as the homepage PLAY button.
      if (id === "play") {
        event.preventDefault();
        setMenuOpen(false);
        setChoosing(true);
      }
    };
  }

  const links = navigationLinks();
  return <header className={`imp-header imp-header--${variant}`} data-menu-open={menuOpen || undefined}>
    <ImperialWordmark onClick={follow("home")} />
    {variant === "interior" && <>
      <button type="button" className="imp-header__menu-toggle" aria-expanded={menuOpen} aria-controls={menuId}
        onClick={() => setMenuOpen(open => !open)}>
        <span className="imp-header__burger" aria-hidden="true" /><span>Menu</span>
      </button>
      <nav className="imp-header__nav" id={menuId} aria-label="Echelon">
        <ul>
          {links.map(link => <li key={link.id}>
            <a href={link.href} aria-current={link.id === active ? "page" : undefined} onClick={follow(link.id)}
              aria-haspopup={link.id === "play" ? "dialog" : undefined}>{link.label}</a>
          </li>)}
        </ul>
      </nav>
    </>}
    <div className="imp-header__controls">
      {controls}
      {sound && <SoundToggle />}
    </div>
    <PlayChooser open={choosing} onClose={() => setChoosing(false)} />
    <ImperialDialog open={pending !== null} onClose={() => setPending(null)} title="Leave this page?"
      actions={<>
        <ParchmentButton onClick={() => setPending(null)}>Stay</ParchmentButton>
        <ImperialButton onClick={() => { if (pending) window.location.assign(pending); }}>Leave</ImperialButton>
      </>}>
      <p>{leaveMessage}</p>
    </ImperialDialog>
  </header>;
}
