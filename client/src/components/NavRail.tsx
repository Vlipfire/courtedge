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
  orange: 'bg-orange-500/15 text-orange-300',
  emerald: 'bg-emerald-500/15 text-emerald-300',
};

/** Side rail on tablets and desktops, bottom bar on phones and narrow DeX windows. */
export function NavRail<K extends string>({ items, active, onSelect, accent }: Props<K>) {
  return (
    <nav
      aria-label="Main"
      className="nav-rail fixed inset-x-0 bottom-0 z-40 flex overflow-x-auto border-t border-slate-800 bg-[#0B0F17] md:inset-y-0 md:right-auto md:w-22 md:flex-col md:gap-1 md:overflow-y-auto md:border-t-0 md:border-r md:px-1.5"
    >
      {items.map(({ key, label, icon: Icon }) => (
        <button
          key={key}
          onClick={() => {
            onSelect(key);
            window.scrollTo(0, 0);
          }}
          aria-current={active === key ? 'page' : undefined}
          className={`flex min-h-14 min-w-11 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] font-semibold md:px-1 md:text-xs md:flex-none md:rounded-xl md:py-2.5 ${
            active === key ? ACCENT[accent] : 'text-slate-400'
          }`}
        >
          <Icon className="h-5 w-5" />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  );
}
