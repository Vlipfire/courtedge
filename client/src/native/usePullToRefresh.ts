import { useEffect, useRef, useState } from 'react';
import { haptic } from './espnNative';

const TRIGGER_PX = 90;

/** Pull down from the top of the page to refresh. Returns 0..1 progress for an indicator. */
export function usePullToRefresh(onRefresh: () => void, enabled: boolean): number {
  const [progress, setProgress] = useState(0);
  const callback = useRef(onRefresh);
  callback.current = onRefresh;

  useEffect(() => {
    if (!enabled) return;
    let start: { x: number; y: number } | null = null;
    let current = 0;
    const update = (value: number) => {
      if (value === 1 && current < 1) haptic('tick');
      current = value;
      setProgress(value);
    };
    const onStart = (e: TouchEvent) => {
      const el = e.target as Element;
      // Leave drag handles, dialogs and the nav alone.
      const skip = window.scrollY > 0 || e.touches.length !== 1 || el.closest('.touch-none, .fixed, input, select');
      start = skip ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY };
    };
    const onMove = (e: TouchEvent) => {
      if (!start) return;
      const dy = e.touches[0].clientY - start.y;
      if (Math.abs(e.touches[0].clientX - start.x) > Math.abs(dy) || window.scrollY > 0) {
        start = null;
        if (current) update(0);
        return;
      }
      if (dy > 10 || current) update(Math.max(0, Math.min(1, dy / 2 / TRIGGER_PX)));
    };
    const onEnd = () => {
      if (current === 1) callback.current();
      start = null;
      if (current) update(0);
    };
    window.addEventListener('touchstart', onStart, { passive: true });
    window.addEventListener('touchmove', onMove, { passive: true });
    window.addEventListener('touchend', onEnd);
    window.addEventListener('touchcancel', onEnd);
    return () => {
      window.removeEventListener('touchstart', onStart);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
      window.removeEventListener('touchcancel', onEnd);
    };
  }, [enabled]);

  return progress;
}
