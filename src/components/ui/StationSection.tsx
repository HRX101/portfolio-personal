import { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { Station } from '../../data/content';
import { onStationFrame, readActiveStation } from '../../hooks/useActiveStationStore';
import { useActiveStation } from '../../hooks/useActiveStation';
import { AboutSection } from './sections/AboutSection';
import { AchievementsSection } from './sections/AchievementsSection';
import { ContactSection } from './sections/ContactSection';
import { ExperienceSection } from './sections/ExperienceSection';
import { FreelanceSection } from './sections/FreelanceSection';
import { HeroSection } from './sections/HeroSection';
import { ResearchSection } from './sections/ResearchSection';

interface Props {
  station: Station;
  index: number;
}

export function StationSection({ station, index }: Props) {
  const ref = useRef<HTMLElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const { activeId } = useActiveStation();
  const isActive = activeId === station.id;
  const writtenRef = useRef<number | undefined>(undefined);
  const [minimized, setMinimized] = useState(false);

  useEffect(
    () =>
      onStationFrame(() => {
        const section = ref.current;
        const card = cardRef.current;
        if (!section || !card) return;

        const visibility = readActiveStation().visibilities[index] ?? 0;
        const quantized = Math.round(visibility * 1000);
        const cache = writtenRef.current;
        if (quantized !== cache) {
          writtenRef.current = quantized;
          section.style.opacity = (quantized / 1000).toFixed(3);
          card.style.transform = `translate3d(0, ${(((1000 - quantized) / 1000) * 16).toFixed(2)}px, 0) scale(${(0.992 + (quantized / 1000) * 0.008).toFixed(4)})`;

          const interactive = quantized > 600;
          card.style.pointerEvents = interactive ? 'auto' : 'none';
          section.style.visibility = quantized > 4 ? 'visible' : 'hidden';
        }
      }),
    [index],
  );

  useEffect(() => {
    const section = ref.current;
    if (!section) return;
    setCardTabbable(section, isActive);
  }, [isActive, minimized]);

  const alignment =
    index === 0 ? 'justify-center' : index % 2 === 1 ? 'md:justify-start' : 'md:justify-end';
  const bodyId = `${station.id}-card-body`;

  return (
    <section
      ref={ref}
      id={`station-${station.id}`}
      tabIndex={-1}
      aria-labelledby={`${station.id}-heading`}
      data-active={isActive}
      className={`pointer-events-none absolute inset-0 flex items-end justify-center px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+4.75rem)] md:items-center md:px-8 md:py-20 md:pt-20 ${alignment}`}
      style={{ opacity: 0, visibility: 'hidden' }}
    >
      <div
        ref={cardRef}
        data-tilt={isActive ? '' : undefined}
        className={`station-card pointer-events-auto flex w-full max-w-[520px] min-h-0 flex-col rounded-2xl px-4 py-4 shadow-[0_24px_60px_-28px_rgba(0,0,0,0.95)] md:px-6 md:py-6 ${minimized ? 'max-md:max-h-none' : 'max-md:max-h-[calc(100dvh-env(safe-area-inset-top)-5.5rem-env(safe-area-inset-bottom))]'}`}
      >
        {index !== 0 ? (
          <div className="flex shrink-0 items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[0.58rem] tracking-[0.24em] text-neon-teal uppercase md:text-[0.64rem] md:tracking-[0.32em]">
                {station.eyebrow}
              </p>
              <h2
                id={`${station.id}-heading`}
                className="font-display mt-1.5 text-[1.2rem] leading-[1.12] font-semibold tracking-tight text-balance text-mist-100 md:mt-2 md:text-[1.75rem]"
              >
                {station.heading}
              </h2>
            </div>
            <button
              type="button"
              className="mt-0.5 grid size-11 shrink-0 place-items-center rounded-full border border-white/12 bg-white/[0.03] text-mist-200 transition-colors hover:border-neon-teal/50 hover:text-neon-teal md:hidden"
              aria-label={minimized ? `Expand ${station.navLabel} section` : `Minimize ${station.navLabel} section`}
              aria-expanded={!minimized}
              aria-controls={bodyId}
              onClick={() => setMinimized((v) => !v)}
            >
              {minimized ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
            </button>
          </div>
        ) : (
          <div className="flex shrink-0 items-start justify-end md:hidden">
            <button
              type="button"
              className="grid size-11 shrink-0 place-items-center rounded-full border border-white/12 bg-white/[0.03] text-mist-200 transition-colors hover:border-neon-teal/50 hover:text-neon-teal"
              aria-label={minimized ? 'Expand intro section' : 'Minimize intro section'}
              aria-expanded={!minimized}
              aria-controls={bodyId}
              onClick={() => setMinimized((v) => !v)}
            >
              {minimized ? <ChevronUp size={18} aria-hidden="true" /> : <ChevronDown size={18} aria-hidden="true" />}
            </button>
          </div>
        )}

        {!minimized && index !== 0 && <div aria-hidden="true" className="hairline mt-2 h-px w-16 shrink-0 md:mt-3 md:w-20" />}

        <div
          id={bodyId}
          data-lenis-prevent
          data-lenis-prevent-wheel
          data-lenis-prevent-touch
          onWheel={(e) => e.stopPropagation()}
          onTouchMove={(e) => e.stopPropagation()}
          className={`${index === 0 ? '' : 'mt-3 md:mt-4'} min-h-0 overflow-y-auto overscroll-contain pr-1 [scrollbar-width:thin] max-md:touch-pan-y max-md:pb-1 ${minimized ? 'hidden md:block' : ''}`}
        >
          {renderBody(station)}
        </div>
      </div>
    </section>
  );
}

const ORIGINAL_TABINDEX = 'data-original-tabindex';

function setCardTabbable(section: HTMLElement, tabbable: boolean): void {
  const focusable = section.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input, select, textarea, [tabindex]',
  );

  for (const element of focusable) {
    if (tabbable) {
      const original = element.getAttribute(ORIGINAL_TABINDEX);
      if (original === null) continue;
      element.removeAttribute(ORIGINAL_TABINDEX);
      if (original === '') element.removeAttribute('tabindex');
      else element.setAttribute('tabindex', original);
      continue;
    }

    if (!element.hasAttribute(ORIGINAL_TABINDEX)) {
      element.setAttribute(ORIGINAL_TABINDEX, element.getAttribute('tabindex') ?? '');
    }
    element.setAttribute('tabindex', '-1');
  }
}

function renderBody(station: Station) {
  switch (station.id) {
    case 'hero':
      return <HeroSection station={station} />;
    case 'about':
      return <AboutSection station={station} />;
    case 'experience':
      return <ExperienceSection station={station} />;
    case 'freelance':
      return <FreelanceSection station={station} />;
    case 'research':
      return <ResearchSection station={station} />;
    case 'achievements':
      return <AchievementsSection station={station} />;
    case 'contact':
      return <ContactSection station={station} />;
    default:
      return null;
  }
}