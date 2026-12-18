import { Share, X } from 'lucide-react';
import React, { useState } from 'react';

const DISMISS_KEY = 'courtedge_ios_banner_dismissed_v1';

export const MobileInstallBanner: React.FC = () => {
  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });

  if (dismissed || typeof window === 'undefined') return null;

  const ua = navigator.userAgent || '';
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isStandalone =
    Boolean((window.navigator as any).standalone) ||
    window.matchMedia?.('(display-mode: standalone)').matches;

  if (!isIos || isStandalone) return null;

  return (
    <div className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-orange-500/40 bg-orange-500/15 px-3 py-2 text-xs text-orange-100 md:hidden">
      <div className="flex items-center gap-2">
        <Share className="h-4 w-4 shrink-0 text-orange-300" />
        <span>
          <strong>Install App:</strong> Tap <strong>Share</strong> →{' '}
          <strong>Add to Home Screen</strong> for full-screen iPhone mode.
        </span>
      </div>
      <button
        onClick={() => {
          setDismissed(true);
          try {
            localStorage.setItem(DISMISS_KEY, '1');
          } catch {
            // ignore
          }
        }}
        className="rounded p-1 text-orange-200 hover:bg-orange-500/20"
        aria-label="Dismiss install banner"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
