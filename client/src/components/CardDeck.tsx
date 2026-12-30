import { ChevronLeft, ChevronRight } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import type { NavItem } from './NavRail';

interface Props<K extends string> {
  items: NavItem<K>[];
  activeKey: K;
  onSelect: (key: K) => void;
  accent: 'orange' | 'emerald';
  subtitle?: string;
  children: React.ReactNode;
}

function isInsideInteractiveOrHorizontalScroll(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el) {
    const tag = el.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') {
      return true;
    }
    if (el.getAttribute('draggable') === 'true') {
      return true;
    }
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 6
    ) {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * Unabridged-inspired Atmospheric Stacked Card Deck:
 * - Subtle peeking parchment/tonal card edges above and below
 * - Feathered ambient top tint inside the active card (cover-to-page dissolve)
 * - Editorial serif card title + horizontal swipe gestures with spring tilt physics
 */
export function CardDeck<K extends string>({
  items,
  activeKey,
  onSelect,
  subtitle,
  children,
}: Props<K>) {
  const activeIdx = Math.max(
    0,
    items.findIndex((item) => item.key === activeKey)
  );
  const activeItem = items[activeIdx];
  const prevItem = activeIdx > 0 ? items[activeIdx - 1] : null;
  const nextItem = activeIdx < items.length - 1 ? items[activeIdx + 1] : null;

  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [transition, setTransition] = useState<{
    id: number;
    dir: 'left' | 'right';
    exitingLabel: string;
  } | null>(null);

  const prevKeyRef = useRef<K>(activeKey);
  const prevIdxRef = useRef<number>(activeIdx);
  const prevLabelRef = useRef<string>(activeItem?.label ?? '');
  const touchRef = useRef<{
    x0: number;
    y0: number;
    t0: number;
    locked: 'none' | 'horizontal' | 'vertical';
    blocked: boolean;
  } | null>(null);

  useEffect(() => {
    if (prevKeyRef.current !== activeKey) {
      const dir: 'left' | 'right' = activeIdx >= prevIdxRef.current ? 'left' : 'right';
      const id = Date.now();
      setTransition({ id, dir, exitingLabel: prevLabelRef.current });
      prevKeyRef.current = activeKey;
      prevIdxRef.current = activeIdx;
      prevLabelRef.current = activeItem?.label ?? '';
      const timer = window.setTimeout(() => {
        setTransition((cur) => (cur?.id === id ? null : cur));
      }, 360);
      return () => window.clearTimeout(timer);
    }
    prevIdxRef.current = activeIdx;
    prevLabelRef.current = activeItem?.label ?? '';
  }, [activeKey, activeIdx, activeItem?.label]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const t = e.touches[0];
    touchRef.current = {
      x0: t.clientX,
      y0: t.clientY,
      t0: Date.now(),
      locked: 'none',
      blocked: isInsideInteractiveOrHorizontalScroll(e.target),
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = touchRef.current;
    if (!st || st.blocked || e.touches.length !== 1) return;
    const t = e.touches[0];
    const dx = t.clientX - st.x0;
    const dy = t.clientY - st.y0;

    if (st.locked === 'none') {
      if (Math.abs(dx) < 12 && Math.abs(dy) < 12) return;
      if (Math.abs(dy) * 1.15 > Math.abs(dx)) {
        st.locked = 'vertical';
        return;
      }
      st.locked = 'horizontal';
      setDragging(true);
    }

    if (st.locked === 'horizontal') {
      const atLeftEdge = activeIdx === 0 && dx > 0;
      const atRightEdge = activeIdx === items.length - 1 && dx < 0;
      const damped = atLeftEdge || atRightEdge ? dx * 0.24 : dx * 0.88;
      setDragX(Math.max(-220, Math.min(220, damped)));
    }
  };

  const handleTouchEnd = () => {
    const st = touchRef.current;
    touchRef.current = null;
    if (!st || st.locked !== 'horizontal') {
      setDragging(false);
      setDragX(0);
      return;
    }
    const elapsed = Math.max(1, Date.now() - st.t0);
    const velocity = Math.abs(dragX) / elapsed;
    const shouldFlick = Math.abs(dragX) >= 64 || (Math.abs(dragX) >= 28 && velocity >= 0.42);

    setDragging(false);
    setDragX(0);

    if (shouldFlick) {
      if (dragX < 0 && nextItem) {
        onSelect(nextItem.key);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (dragX > 0 && prevItem) {
        onSelect(prevItem.key);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const dragProgress = Math.min(1, Math.abs(dragX) / 160);
  const tiltDeg = Math.max(-4, Math.min(4, (dragX / 120) * 3.2));
  const peek1Scale = 0.972 + dragProgress * 0.023;
  const peek1Lift = 6 - dragProgress * 5;
  const peek2Scale = 0.946 + dragProgress * 0.02;

  return (
    <div
      className="relative pt-3.5 md:pt-4"
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
    >
      {/* Stacked Deck Visual Depth: 2 subtle warm peeking cards behind the top edge */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-7 top-0 h-14 rounded-t-[22px] opacity-65"
        style={{
          backgroundColor: 'var(--ce-well)',
          border: '1px solid var(--ce-border)',
          transform: `scale(${peek2Scale.toFixed(4)})`,
          transition: dragging ? 'none' : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-3.5 top-1.5 h-16 rounded-t-[24px] opacity-90 shadow-xs"
        style={{
          backgroundColor: 'var(--ce-surface-solid)',
          border: '1px solid var(--ce-border)',
          transform: `translate3d(0, ${peek1Lift.toFixed(1)}px, 0) scale(${peek1Scale.toFixed(4)})`,
          transition: dragging ? 'none' : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
        }}
      />

      {/* Exiting card ghost layer: slides off with 3.5° tilt while incoming card rises underneath */}
      {transition && (
        <div
          key={transition.id}
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-0 top-3.5 z-20 h-44 rounded-[24px] p-5 shadow-[0_18px_38px_-14px_rgba(38,33,24,0.22)] md:top-4 ${
            transition.dir === 'left' ? 'ce-deck-fly-left' : 'ce-deck-fly-right'
          }`}
          style={{
            backgroundColor: 'var(--ce-surface-solid)',
            border: '1px solid var(--ce-border)',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="ce-serif text-lg font-semibold text-[var(--ce-ink)]">
              {transition.exitingLabel}
            </span>
            <span
              className="h-1.5 w-8 rounded-full opacity-50"
              style={{ backgroundColor: 'var(--ce-accent)' }}
            />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 opacity-45">
            <div className="h-14 rounded-2xl" style={{ backgroundColor: 'var(--ce-well)' }} />
            <div className="h-14 rounded-2xl" style={{ backgroundColor: 'var(--ce-well)' }} />
          </div>
        </div>
      )}

      {/* Active Physical Deck Card with Unabridged-style feathered atmospheric top wash */}
      <div
        key={String(activeKey)}
        className={`relative z-10 overflow-hidden rounded-[24px] shadow-[0_2px_6px_rgba(38,33,24,0.04),0_18px_40px_-18px_rgba(38,33,24,0.16)] ${
          transition ? 'ce-deck-rise' : ''
        }`}
        style={{
          backgroundColor: 'var(--ce-surface-solid)',
          border: '1px solid var(--ce-border)',
          ...(dragX !== 0 || dragging
            ? {
                transform: `translate3d(${dragX}px, 0, 0) rotate(${tiltDeg.toFixed(2)}deg)`,
                transition: dragging ? 'none' : 'transform 340ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
            : {}),
        }}
      >
        {/* Feathered ambient tint dissolving smoothly into the card surface */}
        <div
          className="px-4 pb-3 pt-2.5 md:px-6 md:pb-3.5 md:pt-3"
          style={{
            background:
              'linear-gradient(180deg, color-mix(in srgb, var(--ce-wash-top) 55%, var(--ce-surface-solid)) 0%, var(--ce-surface-solid) 100%)',
            borderBottom: '1px solid var(--ce-border)',
          }}
        >
          <div className="mx-auto mb-2 h-1 w-9 rounded-full bg-black/[0.12] md:hidden" />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={!prevItem}
              onClick={() => prevItem && onSelect(prevItem.key)}
              className="flex min-w-0 items-center gap-0.5 text-xs font-medium text-[var(--ce-ink-secondary)] transition-opacity hover:opacity-100 disabled:invisible"
              aria-label={prevItem ? `Previous card: ${prevItem.label}` : undefined}
            >
              <ChevronLeft className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{prevItem?.label}</span>
            </button>

            <div className="text-center">
              <div className="ce-serif text-lg font-semibold leading-tight text-[var(--ce-ink)] md:text-xl">
                {activeItem?.label}
              </div>
              <div className="mt-0.5 text-[10px] font-medium tracking-wide text-[var(--ce-ink-secondary)] tabular-nums">
                {subtitle ? `${subtitle} · ` : ''}Card {activeIdx + 1} of {items.length}
              </div>
            </div>

            <button
              type="button"
              disabled={!nextItem}
              onClick={() => nextItem && onSelect(nextItem.key)}
              className="flex min-w-0 items-center gap-0.5 text-xs font-medium text-[var(--ce-ink-secondary)] transition-opacity hover:opacity-100 disabled:invisible"
              aria-label={nextItem ? `Next card: ${nextItem.label}` : undefined}
            >
              <span className="truncate">{nextItem?.label}</span>
              <ChevronRight className="h-3.5 w-3.5 shrink-0" />
            </button>
          </div>
        </div>

        {/* Scroll-safe Card Body with generous bottom padding */}
        <div className="p-3.5 pb-12 sm:p-4 sm:pb-12 md:p-6 md:pb-8">{children}</div>
      </div>

      {/* Subtle Bottom Peeking Stack Edges */}
      <div
        aria-hidden="true"
        className="pointer-events-none mx-4 h-2 rounded-b-2xl opacity-85"
        style={{
          backgroundColor: 'var(--ce-surface-solid)',
          borderLeft: '1px solid var(--ce-border)',
          borderRight: '1px solid var(--ce-border)',
          borderBottom: '1px solid var(--ce-border)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none mx-8 h-1.5 rounded-b-2xl opacity-60"
        style={{
          backgroundColor: 'var(--ce-well)',
          borderLeft: '1px solid var(--ce-border)',
          borderRight: '1px solid var(--ce-border)',
          borderBottom: '1px solid var(--ce-border)',
        }}
      />
    </div>
  );
}
