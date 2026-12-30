import type { LucideIcon } from 'lucide-react';
import React from 'react';

export interface NavItem<K extends string> {
  key: K;
  label: string;
  icon: LucideIcon;
}

interface Props<K extends string> {
  items: NavItem<K>[];
  active: K;
  onSelect: (key: K) => void;
  accent: 'orange' | 'emerald';
}

const ACCENT = {
  orange: 'bg-[#FDF1EC] text-[#C84B24]',
  emerald: 'bg-[#ECF7F1] text-[#1B6B4A]',
};

/** Floating pill dock on phones with clean bottom scrim, crisp white side rail on tablets and desktops. */
export function NavRail<K extends string>({ items, active, onSelect, accent }: Props<K>) {
  return (
    <>
      {/* Soft warm-paper bottom fade so scrolling card content never peeks awkwardly below the floating dock */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-24 bg-gradient-to-t from-[#F4F3EF] via-[#F4F3EF]/92 to-transparent md:hidden"
      />
      <nav
        aria-label="Main"
        className="nav-rail fixed inset-x-2.5 bottom-0 z-40 flex overflow-x-auto rounded-2xl bg-white/95 p-1 shadow-[0_10px_32px_-6px_rgba(15,23,42,0.18)] ring-1 ring-black/[0.08] backdrop-blur-xl md:inset-x-auto md:inset-y-0 md:left-0 md:w-22 md:flex-col md:gap-1 md:overflow-y-auto md:rounded-none md:border-r md:border-black/[0.06] md:bg-white md:px-1.5 md:shadow-[2px_0_16px_rgba(15,23,42,0.03)] md:ring-0"
      >
        {items.map(({ key, label, icon: Icon }) => (
          <button
            key={key}
            onClick={() => {
              onSelect(key);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            aria-current={active === key ? 'page' : undefined}
            className={`flex min-h-12 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[10px] font-semibold transition-colors md:min-h-0 md:flex-none md:gap-1 md:px-1 md:py-2.5 md:text-xs ${
              active === key
                ? ACCENT[accent]
                : 'text-[#5B616E] hover:bg-[#F6F5F0] hover:text-[#16181D]'
            }`}
          >
            <Icon className="h-[19px] w-[19px]" />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
