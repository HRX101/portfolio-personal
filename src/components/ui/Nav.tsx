import { Monitor, Smartphone, Menu, X, FileText } from 'lucide-react';
import { useState } from 'react';
import { IDENTITY, SITE_CHROME, STATIONS, getStationContent } from '../../data/content';
import { useActiveStation } from '../../hooks/useActiveStation';
import { SoundToggle } from './SoundToggle';
import { iconFor } from './icons';
import { useCapabilities } from '../../hooks/useCapabilities';

interface NavProps {
  canSwitchTo2D: boolean;
  onSwitchTo2D: () => void;
  mode: '3D' | '2D';
}

export function Nav({ canSwitchTo2D, onSwitchTo2D, mode }: NavProps) {
  const { activeId } = useActiveStation();
  const { webgl } = useCapabilities();
  const [menuOpen, setMenuOpen] = useState(false);

  const github = IDENTITY.links.find((link) => link.icon === 'github');
  const linkedin = IDENTITY.links.find((link) => link.icon === 'linkedin');
  const GitHubIcon = github ? iconFor(github.icon) : null;
  const LinkedInIcon = linkedin ? iconFor(linkedin.icon) : null;
  const canSwitchTo3D = mode === '2D' && webgl;
  const showMode = canSwitchTo2D || canSwitchTo3D;
  const active = STATIONS.find((s) => s.id === activeId) ?? STATIONS[0];

  return (
    <header className="fixed inset-x-0 top-0 z-40">
      <div className="pointer-events-none border-b border-white/8 bg-ink-950/94 backdrop-blur-md md:border-b-0 md:bg-gradient-to-b md:from-ink-950/92 md:via-ink-950/65 md:to-transparent md:backdrop-blur-none">
        <div className="mx-auto max-w-[86rem] px-3 pt-[max(0.55rem,env(safe-area-inset-top))] pb-2 sm:px-5 sm:py-2.5">
          <div className="flex items-center gap-2 sm:gap-3">
            <a
              href="#station-hero"
              className="font-display pointer-events-auto inline-flex min-h-11 min-w-11 shrink-0 items-center text-[0.95rem] font-semibold tracking-tight text-mist-100 transition-colors hover:text-neon-teal sm:text-sm"
            >
              <span className="sm:hidden">Hrithik</span>
              <span className="hidden sm:inline">{IDENTITY.name}</span>
            </a>

            <p className="pointer-events-none min-w-0 flex-1 truncate font-mono text-[0.58rem] tracking-[0.16em] text-mist-300/75 uppercase md:hidden">
              {active?.navLabel ?? 'Intro'}
            </p>

            <nav aria-label={SITE_CHROME.ui.nav.label} className="hidden min-w-0 flex-1 md:block">
              <ul className="flex items-center justify-center gap-0.5 overflow-x-auto [scrollbar-width:none]">
                {STATIONS.map((station) => (
                  <li key={station.id}>
                    <a
                      href={`#station-${station.id}`}
                      aria-current={activeId === station.id ? 'true' : undefined}
                      data-active={activeId === station.id}
                      className="nav-link pointer-events-auto inline-flex items-center rounded-full px-2.5 py-1 font-mono text-[0.64rem] tracking-[0.14em] whitespace-nowrap uppercase transition-colors"
                    >
                      {station.navLabel}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>

            <div className="ml-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
              <a
                href={SITE_CHROME.resume.href}
                download
                aria-label={SITE_CHROME.resume.label}
                className="pointer-events-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-neon-teal/40 bg-neon-teal/[0.04] px-3 py-2 font-mono text-[0.62rem] tracking-[0.14em] text-mist-100 uppercase transition-colors hover:border-neon-teal hover:text-neon-teal"
              >
                <FileText size={15} aria-hidden="true" />
                <span className="hidden sm:inline">{SITE_CHROME.resume.label}</span>
                <span className="sm:hidden">Resume</span>
              </a>

              <div className="hidden items-center gap-1.5 md:flex">
                {github && GitHubIcon && <SocialLink link={github} Icon={GitHubIcon} />}
                {linkedin && LinkedInIcon && <SocialLink link={linkedin} Icon={LinkedInIcon} />}
                <SoundToggle />
                {showMode && <ModeButton mode={mode} onSwitch={onSwitchTo2D} />}
              </div>

              <button
                type="button"
                className="pointer-events-auto grid size-11 place-items-center rounded-full border border-white/12 bg-white/[0.03] text-mist-200 transition-colors hover:border-neon-violet/60 hover:text-neon-violet md:hidden"
                aria-label={menuOpen ? 'Close menu' : 'Open menu'}
                aria-expanded={menuOpen}
                aria-controls="mobile-nav-menu"
                onClick={() => setMenuOpen((v) => !v)}
              >
                {menuOpen ? <X size={18} aria-hidden="true" /> : <Menu size={18} aria-hidden="true" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {menuOpen && (
        <div
          id="mobile-nav-menu"
          className="pointer-events-auto border-b border-white/10 bg-ink-950/97 px-3 py-3 shadow-[0_24px_50px_-24px_rgba(0,0,0,0.95)] backdrop-blur-md md:hidden"
        >
          <div className="mx-auto max-w-[86rem]">
            <div className="mb-3 flex items-center justify-between gap-3">
              <p className="font-mono text-[0.58rem] tracking-[0.2em] text-mist-300/70 uppercase">Navigate</p>
              <p className="font-mono text-[0.58rem] tracking-[0.16em] text-neon-teal/80 uppercase">{active?.navLabel ?? 'Intro'}</p>
            </div>
            <nav aria-label={SITE_CHROME.ui.nav.label}>
              <ul className="grid grid-cols-2 gap-2">
                {STATIONS.map((station) => (
                  <li key={station.id}>
                    <a
                      href={`#station-${station.id}`}
                      aria-current={activeId === station.id ? 'true' : undefined}
                      data-active={activeId === station.id}
                      onClick={() => setMenuOpen(false)}
                      className="nav-link flex min-h-11 items-center rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 font-mono text-[0.64rem] tracking-[0.12em] uppercase transition-colors"
                    >
                      {station.navLabel}
                    </a>
                  </li>
                ))}
              </ul>
            </nav>
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/8 pt-3">
              {github && GitHubIcon && <SocialLink link={github} Icon={GitHubIcon} />}
              {linkedin && LinkedInIcon && <SocialLink link={linkedin} Icon={LinkedInIcon} />}
              <SoundToggle />
              {showMode && (
                <button
                  onClick={() => { onSwitchTo2D(); setMenuOpen(false); }}
                  className="btn btn-ghost btn-sm mode-switch !min-h-11 !px-3.5"
                  aria-label={mode === '3D' ? 'Switch to lightweight view' : 'Switch to 3D experience'}
                >
                  {mode === '3D' ? <Smartphone size={16} strokeWidth={2} aria-hidden="true" /> : <Monitor size={16} strokeWidth={2} aria-hidden="true" />}
                  <span>{mode === '3D' ? 'Lightweight view' : '3D view'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <a
        href={`#station-${activeId}`}
        className="sr-only focus:not-sr-only focus:fixed focus:top-16 focus:left-4 focus:z-50 focus:rounded-full focus:bg-neon-teal focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-ink-950"
      >
        {SITE_CHROME.skipToContent}: {getStationContent(activeId).heading}
      </a>
    </header>
  );
}

function ModeButton({ mode, onSwitch }: { mode: '3D' | '2D'; onSwitch: () => void }) {
  return (
    <button
      onClick={onSwitch}
      className="btn btn-ghost btn-sm mode-switch pointer-events-auto !min-h-11 !min-w-11 !px-2.5 sm:!px-3.5"
      aria-label={mode === '3D' ? 'Switch to lightweight view' : 'Switch to 3D experience'}
    >
      {mode === '3D' ? <Smartphone size={16} strokeWidth={2} aria-hidden="true" /> : <Monitor size={16} strokeWidth={2} aria-hidden="true" />}
      <span className="hidden sm:inline">{mode === '3D' ? 'Lightweight' : '3D'}</span>
    </button>
  );
}

function SocialLink({
  link,
  Icon,
}: {
  link: { label: string; href: string };
  Icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
}) {
  return (
    <a
      href={link.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={link.label}
      className="pointer-events-auto grid size-11 place-items-center rounded-full border border-white/12 text-mist-300 transition-colors hover:border-neon-violet/60 hover:text-neon-violet"
    >
      <Icon aria-hidden="true" className="size-4" strokeWidth={2} />
    </a>
  );
}