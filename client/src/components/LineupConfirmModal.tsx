import { ArrowRight } from 'lucide-react';
import React, { useState } from 'react';
import { formatScoringPeriodDate } from '../../../shared/src/analytics/scheduleUtils';
import type { NormalizedLeagueData } from '../../../shared/src/types';
import {
  applyLineupMoves,
  writeTypeFor,
  type LineupWriteResult,
  type LineupWriteType,
} from '../../../shared/src/write/espnWriteClient';
import { slotName, type DayRoster, type LineupDiff } from '../../../shared/src/write/lineupPlan';
import { haptic } from '../native/espnNative';

export interface PlannedDay {
  day: DayRoster;
  diff: LineupDiff;
}

interface Props {
  days: PlannedDay[];
  data: NormalizedLeagueData;
  memberId: string;
  onClose: (sentDays: number[]) => void;
}

// ESPN's write format is undocumented. Until one small change of a given type has been confirmed on
// this tablet, larger changes of that type stay blocked.
const VERIFIED_KEY = 'courtedge_verified_writes_v1';
const FIRST_WRITE_MAX_MOVES = 2;

function loadVerified(): LineupWriteType[] {
  try {
    return JSON.parse(localStorage.getItem(VERIFIED_KEY) ?? '[]');
  } catch {
    return [];
  }
}

const OUTCOME_STYLE: Record<LineupWriteResult['outcome'], string> = {
  'dry-run': 'text-[#2557A7]',
  verified: 'text-[#1B6B4A]',
  rejected: 'text-[#C62839]',
  blocked: 'text-[#9A5B0A]',
  unknown: 'text-[#9A5B0A]',
};

export const LineupConfirmModal: React.FC<Props> = ({ days, data, memberId, onClose }) => {
  const [results, setResults] = useState<LineupWriteResult[]>([]);
  const [sending, setSending] = useState(false);
  const [sentDays, setSentDays] = useState<number[]>([]);
  const [verified, setVerified] = useState(loadVerified);

  const totalMoves = days.reduce((n, d) => n + d.diff.moves.length, 0);
  const unverified = days.some((d) => !verified.includes(writeTypeFor(d.day)));
  const needsTest = unverified && totalMoves > FIRST_WRITE_MAX_MOVES;
  const hasProblems = days.some((d) => d.diff.problems.length > 0);
  const label = (sp: number) =>
    formatScoringPeriodDate(sp, data.proSchedule, data.currentScoringPeriodId);

  const run = async (dryRun: boolean) => {
    setSending(true);
    setResults([]);
    const known = new Set(verified);
    for (const { day, diff } of days) {
      const res = await applyLineupMoves(day, diff.moves, memberId, data, { dryRun });
      setResults((prev) => [...prev, res]);
      if (dryRun) continue;
      haptic(res.outcome === 'verified' ? 'confirm' : 'reject');
      if (res.outcome !== 'blocked') setSentDays((prev) => [...prev, res.scoringPeriodId]);
      if (res.outcome === 'verified' && res.writeType) known.add(res.writeType);
      // Stop at the first problem instead of repeating it across the week.
      if (res.outcome !== 'verified') break;
    }
    if (!dryRun) {
      setVerified([...known]);
      localStorage.setItem(VERIFIED_KEY, JSON.stringify([...known]));
    }
    setSending(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16181D]/45 p-4 pt-10 pb-16">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="flex max-h-full w-full max-w-xl flex-col ce-card"
      >
        <h2 id="confirm-title" className="border-b border-black/[0.08] px-5 py-4 text-lg font-bold text-[#16181D]">
          {sentDays.length > 0 ? 'Lineup changes' : `Change ${totalMoves} lineup ${totalMoves === 1 ? 'spot' : 'spots'} on ESPN?`}
        </h2>

        <div className="space-y-4 overflow-y-auto px-5 py-4">
          {days.map(({ day, diff }) => {
            const res = results.find((r) => r.scoringPeriodId === day.scoringPeriodId);
            return (
              <section key={day.scoringPeriodId}>
                <h3 className="text-sm font-bold text-[#B3401D]">{label(day.scoringPeriodId)}</h3>
                <ul className="mt-1 divide-y divide-black/[0.06]">
                  {diff.moves.map((m) => (
                    <li key={m.playerId} className="flex items-center gap-2 py-2 text-sm text-[#16181D]">
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                      <span className="w-10 text-right text-[#5B616E]">{slotName(m.fromSlotId)}</span>
                      <ArrowRight className="h-4 w-4 text-[#5B616E]" aria-label="to" />
                      <span className="w-10 font-semibold">{slotName(m.toSlotId)}</span>
                    </li>
                  ))}
                </ul>
                {diff.problems.map((p) => (
                  <p key={p} className="text-sm text-[#C62839]">{p}</p>
                ))}
                {res && (
                  <div className="mt-1 text-sm" role="status">
                    <p className={OUTCOME_STYLE[res.outcome]}>{res.message}</p>
                    {res.diagnostics.request != null && (
                      <details className="mt-1 text-xs text-[#5B616E]">
                        <summary className="cursor-pointer py-2">Technical details</summary>
                        <pre className="overflow-x-auto whitespace-pre-wrap rounded bg-[#F6F5F0] p-3 select-text">
                          {JSON.stringify(res.diagnostics, null, 2)}
                        </pre>
                      </details>
                    )}
                  </div>
                )}
              </section>
            );
          })}
          {needsTest && (
            <p className="text-sm text-[#9A5B0A]">
              Test one swap first. Bigger changes unlock after ESPN confirms a change of up to{' '}
              {FIRST_WRITE_MAX_MOVES} players for{' '}
              {days.some((d) => writeTypeFor(d.day) === 'FUTURE_ROSTER') ? 'a future day' : 'today'}.
            </p>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-black/[0.08] px-5 py-4">
          <button
            onClick={() => onClose(sentDays)}
            disabled={sending}
            className="min-h-11 rounded-lg px-4 text-sm font-semibold text-[#3F4552] disabled:opacity-40"
          >
            {sentDays.length > 0 ? 'Done' : 'Cancel'}
          </button>
          {sentDays.length === 0 && (
            <>
              <button
                onClick={() => run(true)}
                disabled={sending || hasProblems}
                className="min-h-11 rounded-lg border border-black/[0.08] px-4 text-sm font-semibold text-[#2557A7] disabled:opacity-40"
              >
                Dry run
              </button>
              <button
                onClick={() => run(false)}
                disabled={sending || hasProblems || needsTest}
                className="min-h-11 rounded-lg bg-[#C84B24] px-5 text-sm font-bold text-white disabled:opacity-40"
              >
                {sending ? 'Working...' : 'Send to ESPN'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
