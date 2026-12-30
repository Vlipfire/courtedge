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

/** Floating warm tonal pill dock on phones, serene editorial rail on tablets and desktops. */
export function NavRail<K extends string>({ items, active, onSelect }: Props<K>) {
  return (
    <>
      {/* Ambient bottom fade matching the active parchment/dark canvas so rows never peek below the dock */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-24 md:hidden"
        style={{
          background:
            'linear-gradient(to top, var(--ce-bg) 42%, color-mix(in srgb, var(--ce-bg) 82%, transparent) 72%, transparent 100%)',
        }}
      />
      <nav
        aria-label="Main"
        className="nav-rail fixed inset-x-3 bottom-0 z-40 flex overflow-x-auto rounded-full p-1.5 shadow-[0_10px_30px_-8px_rgba(38,33,24,0.22)] backdrop-blur-xl md:inset-x-auto md:inset-y-0 md:left-0 md:w-22 md:flex-col md:gap-1 md:overflow-y-auto md:rounded-none md:px-1.5 md:shadow-none"
        style={{
          backgroundColor: 'var(--ce-surface-solid)',
          border: '1px solid var(--ce-border)',
        }}
      >
        {items.map(({ key, label, icon: Icon }) => {
          const isActive = active === key;
          return (
            <button
              key={key}
              onClick={() => {
                onSelect(key);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              aria-current={isActive ? 'page' : undefined}
              className="flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 rounded-full px-1 text-[10px] font-semibold transition-all md:min-h-0 md:flex-none md:gap-1 md:rounded-2xl md:px-1 md:py-2.5 md:text-xs"
              style={
                isActive
                  ? {
                      backgroundColor: 'var(--ce-accent-soft)',
                      color: 'var(--ce-accent-ink)',
                    }
                  : {
                      color: 'var(--ce-ink-secondary)',
                    }
              }
            >
              <Icon className="h-[18px] w-[18px]" />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
}
