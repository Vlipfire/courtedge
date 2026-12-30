import React from 'react';

interface Props {
  /** 0..100 fill percentage */
  percent: number;
  leftLabel?: string;
  rightLabel?: string;
}

/**
 * Tactile wavy progress indicator inspired by Material 3 Expressive / Unabridged:
 * a soft sine-wave active track with a vertical pill scrubber and calm hairline remainder.
 */
export const WavyProgressBar: React.FC<Props> = ({ percent, leftLabel, rightLabel }) => {
  const clamped = Math.max(2, Math.min(98, Math.round(percent)));

  return (
    <div className="w-full">
      {(leftLabel || rightLabel) && (
        <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-[var(--ce-ink-secondary)] tabular-nums">
          <span>{leftLabel}</span>
          <span>{rightLabel}</span>
        </div>
      )}
      <div className="relative flex h-5 w-full items-center">
        {/* Remaining calm hairline */}
        <div className="h-[2.5px] w-full rounded-full bg-black/[0.12] dark-track" />

        {/* Active wavy sine segment */}
        <div
          className="pointer-events-none absolute inset-y-0 left-0 overflow-hidden"
          style={{ width: `${clamped}%` }}
        >
          <svg
            viewBox="0 0 240 16"
            preserveAspectRatio="none"
            className="h-full w-full min-w-[240px]"
            aria-hidden="true"
          >
            <path
              d="M 0 8 Q 6 2, 12 8 T 24 8 T 36 8 T 48 8 T 60 8 T 72 8 T 84 8 T 96 8 T 108 8 T 120 8 T 132 8 T 144 8 T 156 8 T 168 8 T 180 8 T 192 8 T 204 8 T 216 8 T 228 8 T 240 8"
              fill="none"
              stroke="var(--ce-accent)"
              strokeWidth="2.4"
              strokeLinecap="round"
            />
          </svg>
        </div>

        {/* Tactile vertical scrubber thumb */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-4 w-[3px] -translate-x-1/2 rounded-full bg-[var(--ce-accent)] shadow-xs"
          style={{ left: `${clamped}%` }}
        />
      </div>
    </div>
  );
};
