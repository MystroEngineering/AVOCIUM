import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp } from 'lucide-react';

/**
 * Défilement de l'interface :
 * - hauteur réelle de la barre du haut publiée dans --topbar-h (les éléments collants se placent dessous) ;
 * - position mémorisée par écran : retour d'une fiche vers sa liste à l'endroit quitté, haut de page sinon ;
 * - entrée active du menu latéral gardée visible quand le menu défile ;
 * - barres horizontales (onglets) : molette verticale convertie, fondu sur le bord qui a encore du contenu ;
 * - bouton de retour en haut sur les pages longues.
 */

const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
export const smooth = () => (reduced() ? 'auto' : 'smooth');

export function useTopbarHeight() {
  useEffect(() => {
    const bar = document.querySelector('.arabic-shell .topbar');
    if (!bar || typeof ResizeObserver === 'undefined') return;
    const apply = () => document.documentElement.style.setProperty('--topbar-h', `${Math.round(bar.getBoundingClientRect().height)}px`);
    apply();
    const observer = new ResizeObserver(apply);
    observer.observe(bar);
    return () => observer.disconnect();
  });
}

/**
 * Mémorise la position de défilement de chaque écran (clé) et la rétablit au retour d'une fiche vers l'écran
 * d'où elle a été ouverte (en passant éventuellement par d'autres fiches). Toute autre arrivée repart du haut.
 * `isDetail(clé)` dit si l'écran est une fiche ; la fonction doit être stable (définie hors du composant).
 */
export function useScrollMemory(key, isDetail) {
  const memory = useRef(new Map());
  const current = useRef(key);
  const origin = useRef(null);

  useEffect(() => {
    let frame = 0;
    const record = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => memory.current.set(current.current, window.scrollY));
    };
    window.addEventListener('scroll', record, { passive: true });
    return () => { window.removeEventListener('scroll', record); cancelAnimationFrame(frame); };
  }, []);

  useLayoutEffect(() => {
    const previous = current.current;
    if (previous === key) return;
    current.current = key;
    // Retour vers l'écran d'où la première fiche a été ouverte : position rétablie, en réessayant le temps que la liste se charge.
    const back = !isDetail(key) && isDetail(previous) && origin.current === key;
    if (isDetail(key)) { if (!isDetail(previous)) origin.current = previous; }
    else origin.current = null;
    const target = back ? memory.current.get(key) || 0 : 0;
    window.scrollTo(0, 0);
    if (!target) return;
    let tries = 0;
    const restore = () => {
      if (current.current !== key) return;
      if (document.documentElement.scrollHeight - window.innerHeight >= target || tries++ > 30) window.scrollTo(0, target);
      else requestAnimationFrame(restore);
    };
    restore();
  }, [key, isDetail]);
}

/** Garde l'entrée active du menu latéral visible, sans faire défiler la page. */
export function useActiveInView(containerSelector, deps) {
  useEffect(() => {
    const nav = document.querySelector(containerSelector);
    const item = nav?.querySelector('[aria-current=page]');
    if (!nav || !item) return;
    const box = nav.getBoundingClientRect();
    const rect = item.getBoundingClientRect();
    if (rect.top < box.top + 8) nav.scrollTop -= box.top + 8 - rect.top;
    else if (rect.bottom > box.bottom - 16) nav.scrollTop += rect.bottom - box.bottom + 16;
  }, deps);
}

/**
 * Barre défilant horizontalement (onglets) : la molette verticale la fait défiler tant qu'il reste du contenu
 * dans ce sens (puis la page reprend la main), et data-fade indique les bords où du contenu est masqué.
 */
export function useHorizontalScroller(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const rtl = getComputedStyle(el).direction === 'rtl';
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      const pos = Math.abs(el.scrollLeft);
      const fade = [pos > 2 && 'start', pos < max - 2 && 'end'].filter(Boolean).join(' ');
      if (max <= 2) el.removeAttribute('data-fade'); else el.setAttribute('data-fade', fade || 'none');
    };
    const wheel = event => {
      if (event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const max = el.scrollWidth - el.clientWidth;
      const pos = Math.abs(el.scrollLeft);
      if (max <= 2 || (event.deltaY > 0 ? pos >= max - 1 : pos <= 1)) return;
      event.preventDefault();
      el.scrollLeft += rtl ? -event.deltaY : event.deltaY;
    };
    update();
    el.addEventListener('scroll', update, { passive: true });
    el.addEventListener('wheel', wheel, { passive: false });
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null;
    observer?.observe(el);
    return () => { el.removeEventListener('scroll', update); el.removeEventListener('wheel', wheel); observer?.disconnect(); };
  }, [ref]);
}

/** Bouton « العودة إلى الأعلى », affiché après deux hauteurs d'écran de défilement. */
export function BackToTop() {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    let frame = 0;
    const check = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => setShown(window.scrollY > window.innerHeight * 2)); };
    check();
    window.addEventListener('scroll', check, { passive: true });
    return () => { window.removeEventListener('scroll', check); cancelAnimationFrame(frame); };
  }, []);
  if (!shown) return null;
  return <button type="button" className="back-to-top" aria-label="العودة إلى أعلى الصفحة" title="العودة إلى أعلى الصفحة"
    onClick={() => { window.scrollTo({ top: 0, behavior: smooth() }); document.querySelector('.arabic-shell .main')?.focus({ preventScroll: true }); }}>
    <ArrowUp size={18}/>
  </button>;
}
