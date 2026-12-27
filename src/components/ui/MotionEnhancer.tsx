'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import type {
  ButtonHoverEffectOption,
  ButtonZoomEffectOption,
  CursorEffectOption,
  SiteSettings,
} from '@/types/docs';

interface MotionEnhancerProps {
  initialCursorEffect?: CursorEffectOption;
  initialButtonZoom?: ButtonZoomEffectOption;
  initialButtonHover?: ButtonHoverEffectOption;
}

/**
 * Lightweight GPU-accelerated motion & interactive effects layer:
 * 1. Top reading/scroll progress hairline (transform: scaleX).
 * 2. Optional user-selected mouse cursor effects (OFF by default — zero yellow cursor shadow).
 * 3. Optional macOS Dock button zoom & button fill hover effects controlled via html data-* attributes.
 * 4. Automatic IntersectionObserver scroll-reveal for [data-reveal] elements.
 */
export function MotionEnhancer({
  initialCursorEffect = 'none',
  initialButtonZoom = 'none',
  initialButtonHover = 'none',
}: MotionEnhancerProps) {
  const pathname = usePathname();
  const [cursorEffect, setCursorEffect] = useState<CursorEffectOption>(initialCursorEffect);
  const [buttonZoom, setButtonZoom] = useState<ButtonZoomEffectOption>(initialButtonZoom);
  const [buttonHover, setButtonHover] = useState<ButtonHoverEffectOption>(initialButtonHover);

  // Sync initial server props & live setting updates from SettingsClient
  useEffect(() => {
    setCursorEffect(initialCursorEffect);
    setButtonZoom(initialButtonZoom);
    setButtonHover(initialButtonHover);
  }, [initialCursorEffect, initialButtonZoom, initialButtonHover]);

  useEffect(() => {
    const handleSettingsUpdate = (event: Event) => {
      const detail = (event as CustomEvent<Partial<SiteSettings>>).detail;
      if (!detail) return;
      if (detail.cursorEffect) setCursorEffect(detail.cursorEffect);
      if (detail.buttonZoomEffect) setButtonZoom(detail.buttonZoomEffect);
      if (detail.buttonHoverEffect) setButtonHover(detail.buttonHoverEffect);
    };

    window.addEventListener('studio:settings-updated', handleSettingsUpdate);
    return () => window.removeEventListener('studio:settings-updated', handleSettingsUpdate);
  }, []);

  // Apply root html dataset attributes for CSS-driven zoom & button hover fill effects
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.cursorEffect = cursorEffect;
    root.dataset.buttonZoom = buttonZoom;
    root.dataset.buttonHover = buttonHover;
  }, [cursorEffect, buttonZoom, buttonHover]);

  // Scroll progress hairline
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const progressEl = document.getElementById('motion-scroll-progress');
    let scrollRaf = 0;
    const scrollContainer = document.getElementById('studio-main-scroll');
    const updateScrollProgress = () => {
      scrollRaf = 0;
      if (!progressEl) return;
      if (scrollContainer) {
        const scrollable = Math.max(1, scrollContainer.scrollHeight - scrollContainer.clientHeight);
        const ratio = Math.min(1, Math.max(0, scrollContainer.scrollTop / scrollable));
        progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
        return;
      }
      const doc = document.documentElement;
      const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / scrollable));
      progressEl.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };

    const handleScroll = () => {
      if (!scrollRaf) {
        scrollRaf = window.requestAnimationFrame(updateScrollProgress);
      }
    };

    updateScrollProgress();
    const scrollTarget: HTMLElement | Window = scrollContainer ?? window;
    scrollTarget.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', handleScroll, { passive: true });

    return () => {
      scrollTarget.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
      if (scrollRaf) window.cancelAnimationFrame(scrollRaf);
    };
  }, [pathname]);

  // Optional mouse cursor follower (ONLY active when cursorEffect !== 'none')
  useEffect(() => {
    if (typeof window === 'undefined' || cursorEffect === 'none') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const isFinePointer = window.matchMedia('(pointer: fine)').matches;
    if (prefersReduced || !isFinePointer) return;

    const fxEl = document.getElementById('motion-cursor-fx');
    if (!fxEl) return;

    let pointerRaf = 0;
    let targetX = window.innerWidth * 0.5;
    let targetY = window.innerHeight * 0.25;
    let currentX = targetX;
    let currentY = targetY;

    const lerpFactor = cursorEffect === 'spotlight' ? 0.14 : 0.28;

    const animateCursor = () => {
      currentX += (targetX - currentX) * lerpFactor;
      currentY += (targetY - currentY) * lerpFactor;
      fxEl.style.transform = `translate3d(${Math.round(currentX)}px, ${Math.round(currentY)}px, 0)`;

      if (Math.abs(targetX - currentX) > 0.3 || Math.abs(targetY - currentY) > 0.3) {
        pointerRaf = window.requestAnimationFrame(animateCursor);
      } else {
        pointerRaf = 0;
      }
    };

    const handlePointerMove = (event: PointerEvent) => {
      targetX = event.clientX;
      targetY = event.clientY;
      if (fxEl.style.opacity !== '1') {
        fxEl.style.opacity = '1';
      }
      const targetEl = event.target as HTMLElement | null;
      const isInteractive = Boolean(
        targetEl?.closest('button, a, [role="button"], [role="tab"], select, summary')
      );
      fxEl.dataset.hovering = isInteractive ? 'true' : 'false';

      if (!pointerRaf) {
        pointerRaf = window.requestAnimationFrame(animateCursor);
      }
    };

    const handlePointerLeave = () => {
      fxEl.style.opacity = '0';
      fxEl.dataset.hovering = 'false';
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    document.addEventListener('pointerleave', handlePointerLeave);

    return () => {
      if (pointerRaf) window.cancelAnimationFrame(pointerRaf);
      window.removeEventListener('pointermove', handlePointerMove);
      document.removeEventListener('pointerleave', handlePointerLeave);
    };
  }, [cursorEffect]);

  // Re-run scroll-reveal observer whenever route changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const targets = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
    if (targets.length === 0) return;

    if (prefersReduced || typeof IntersectionObserver === 'undefined') {
      targets.forEach((el) => el.setAttribute('data-reveal-state', 'visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-reveal-state', 'visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.06 }
    );

    targets.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.96) {
        el.setAttribute('data-reveal-state', 'visible');
      } else {
        el.setAttribute('data-reveal-state', 'hidden');
        observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [pathname]);

  return (
    <>
      <div
        id="motion-scroll-progress"
        aria-hidden="true"
        className="motion-scroll-progress pointer-events-none fixed left-0 right-0 top-0 z-50 h-[2px] origin-left"
      />
      {cursorEffect !== 'none' ? (
        <div
          id="motion-cursor-fx"
          aria-hidden="true"
          data-variant={cursorEffect}
          data-hovering="false"
          className="motion-cursor-fx"
        />
      ) : null}
    </>
  );
}
