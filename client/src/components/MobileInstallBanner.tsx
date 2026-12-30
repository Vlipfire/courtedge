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
    <div className="ce-card mb-4 flex items-center justify-between gap-2 px-3.5 py-2.5 text-xs text-[#2D3139] md:hidden">
      <div className="flex items-center gap-2.5">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FDF1EC] text-[#C84B24]">
          <Share className="h-3.5 w-3.5" />
        </span>
        <span>
          <strong className="text-[#16181D]">Install App:</strong> Tap <strong>Share</strong> →{' '}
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
        className="rounded-lg p-1.5 text-[#5B616E] hover:bg-[#F6F5F0] hover:text-[#16181D]"
        aria-label="Dismiss install banner"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
