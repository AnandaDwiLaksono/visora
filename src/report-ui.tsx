import { useEffect, useRef, useState } from 'react';

type Color = readonly [name: string, hex: string, tip: string];

export function Palette({ colors }: { colors: readonly Color[] }) {
  const [selection, select] = useState<string>();
  const active = colors.find(([name]) => name === selection) ?? colors[0];
  return <><div className="swatches" aria-label="Palet eksplorasi">{colors.map(([name, hex]) => <button key={name} type="button" className={`swatch${active[0] === name ? ' selected' : ''}`} aria-pressed={active[0] === name} onClick={() => select(name)}><svg viewBox="0 0 80 38" preserveAspectRatio="none" aria-hidden="true"><rect width="80" height="38" fill={hex}/></svg><strong>{name}</strong></button>)}</div><p className="color-feedback" aria-live="polite">{active[0]} · {active[2]}</p></>;
}

export const reportSections = [
  ['overview', 'Ringkasan', 8], ['profile', 'Profil wajah & warna', 2], ['hair', 'Gaya rambut', 3], ['glasses', 'Kacamata', 'glasses'], ['outfit', 'Outfit', 5], ['grooming', 'Grooming', 7], ['future', 'Future Look', 6], ['plan', 'Rencana aksi', 'plan'],
] as const;

function SectionIcon({ icon }: { icon: (typeof reportSections)[number][2] }) {
  if (typeof icon === 'number') return <img src={`/design-baseline/brand-${icon}.svg`} alt=""/>;
  return <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round"><path d={icon === 'glasses' ? 'M2 10h2m16 0h2M10 12q2-2 4 0M4 10h6v3a3 3 0 0 1-6 0zm10 0h6v3a3 3 0 0 1-6 0z' : 'M3 6l2 2 3-4m3 3h9M3 12l2 2 3-4m3 3h9M3 18l2 2 3-4m3 3h9'}/></svg>;
}

function revealTab(nav: HTMLElement, target: Element) {
  const tab = target.getBoundingClientRect(), strip = nav.getBoundingClientRect();
  // Scroll the tab strip only; leave the vertical anchor position unchanged.
  nav.scrollLeft += Math.min(0, tab.left - strip.left) + Math.max(0, tab.right - strip.right);
}

export function ReportNavigation({ mobile = false, headLabel, glassesLabel }: { mobile?: boolean; headLabel?: string; glassesLabel?: string }) {
  const nav = useRef<HTMLElement>(null);
  const [active, setActive] = useState(location.hash.slice(1) || 'overview');
  useEffect(() => {
    const sections = [...document.querySelectorAll<HTMLElement>('.r-section[id]')];
    let frame = 0;
    const sync = () => {
      frame = 0;
      if (!nav.current?.offsetWidth || !sections.length) return;
      const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
      const offset = parseFloat(getComputedStyle(sections[0]).scrollMarginTop) + padding + 4;
      const last = sections.at(-1)!;
      const atEnd = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
      const current = sections.findLast(el => el.getBoundingClientRect().top <= offset);
      setActive(atEnd ? last.id : current?.id ?? sections[0].id);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(sync); };
    const observer = new ResizeObserver(schedule);
    sections.forEach(el => observer.observe(el));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      observer.disconnect(); cancelAnimationFrame(frame);
      window.removeEventListener('scroll', schedule); window.removeEventListener('resize', schedule);
    };
  }, []);
  useEffect(() => {
    const link = nav.current?.querySelector('[aria-current]');
    if (mobile && nav.current && link) revealTab(nav.current, link);
  }, [active, mobile]);
  return <nav ref={nav} className={mobile ? 'mobile-report-nav' : 'side-links'} aria-label="Bagian laporan" onFocus={e => {
    if (mobile && e.target.matches(':focus-visible')) revealTab(e.currentTarget,e.target);
  }}>{reportSections.map(([id, label, icon]) => <a key={id} href={`#${id}`} aria-current={active === id ? 'location' : undefined} className={active === id ? 'active' : undefined}><SectionIcon icon={icon}/>{id==='hair' ? headLabel ?? label : id==='glasses' ? glassesLabel ?? label : label}</a>)}</nav>;
}
