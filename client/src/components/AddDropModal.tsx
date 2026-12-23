import React, { useEffect, useState } from 'react';
import type { NormalizedLeagueData, NormalizedPlayer } from '../../../shared/src/types';
import {
  applyAddDrop,
  checkAddDrop,
  type AddDropCheck,
  type AddDropResult,
} from '../../../shared/src/write/addDrop';
import { haptic, type EspnMembership } from '../native/espnNative';

interface Props {
  data: NormalizedLeagueData;
  me: EspnMembership;
  add: NormalizedPlayer;
  drop: NormalizedPlayer;
  onClose: (sent: boolean) => void;
}

/** Two separate confirmations: review the move, then agree to lose the dropped player. */
export const AddDropModal: React.FC<Props> = ({ data, me, add, drop, onClose }) => {
  const [check, setCheck] = useState<AddDropCheck | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [step, setStep] = useState<'review' | 'final'>('review');
  const [understood, setUnderstood] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AddDropResult | null>(null);
  const [sent, setSent] = useState(false);

  const adding = { playerId: add.id, name: add.fullName };
  const dropping = { playerId: drop.id, name: drop.fullName };

  useEffect(() => {
    checkAddDrop(data, me.teamId, adding, dropping).then(setCheck, () => setLoadError(true));
    // Runs once per opened move; applyAddDrop re-checks before sending.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const run = async (dryRun: boolean) => {
    if (!check) return;
    setBusy(true);
    setResult(null);
    const res = await applyAddDrop(data, me.teamId, me.memberId, adding, dropping, check.kind, { dryRun });
    setResult(res);
    if (!dryRun && res.outcome !== 'blocked') {
      setSent(true);
      haptic(res.outcome === 'verified' || res.outcome === 'submitted' ? 'confirm' : 'reject');
    }
    setBusy(false);
  };

  const unit = data.settings.isPointsLeague ? 'FP per game' : 'value';
  const value = (p: NormalizedPlayer) =>
    (data.settings.isPointsLeague ? p.blendedFPG : p.zScoreTotal).toFixed(1);
  const waiver = check?.kind === 'WAIVER';
  const ready = check !== null && check.problems.length === 0;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 pt-10 pb-16">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="adddrop-title"
        className="flex max-h-full w-full max-w-lg flex-col rounded-2xl border border-slate-700 bg-[#121824]"
      >
        <h2 id="adddrop-title" className="border-b border-slate-800 px-5 py-4 text-lg font-bold text-slate-100">
          {sent
            ? 'Add/drop result'
            : step === 'review'
              ? waiver
                ? 'Review waiver claim'
                : 'Review add/drop'
              : `Drop ${drop.fullName}?`}
        </h2>
        <div className="space-y-4 overflow-y-auto px-5 py-4 text-sm text-slate-300">
          <dl className="space-y-2">
            {(
              [
                ['Add', add, 'text-emerald-300'],
                ['Drop', drop, 'text-rose-300'],
              ] as const
            ).map(([label, p, color]) => (
              <div key={label} className="flex items-baseline gap-3 rounded-lg bg-[#0E1420] px-4 py-3">
                <dt className={`w-12 font-bold ${color}`}>{label}</dt>
                <dd className="min-w-0 flex-1">
                  <div className="text-base font-semibold text-slate-50">{p.fullName}</div>
                  <div className="text-slate-400">
                    {p.position} · {p.proTeamAbbrev} · {value(p)} {unit}
                    {p.injuryStatus !== 'ACTIVE' && ` · ${p.injuryStatus.replace(/_/g, ' ')}`}
                  </div>
                </dd>
              </div>
            ))}
          </dl>

          {!check && !loadError && <p>Checking with ESPN...</p>}
          {loadError && <p className="text-amber-300">Couldn't reach ESPN. Close this and try again.</p>}
          {check && !sent && (
            <>
              <p>
                {check.addsAllowedThisWeek < 0
                  ? 'Your league has no weekly add limit.'
                  : `This uses add ${check.addsUsedThisWeek + 1} of ${check.addsAllowedThisWeek} for the week.`}{' '}
                {waiver && `${add.fullName} is on waivers, so this is a claim and may not succeed.`}
              </p>
              {check.problems.map((p) => (
                <p key={p} className="text-rose-300">{p}</p>
              ))}
            </>
          )}

          {step === 'final' && !sent && (
            <label className="flex min-h-11 items-center gap-3 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-rose-100">
              <input
                type="checkbox"
                checked={understood}
                onChange={(e) => setUnderstood(e.target.checked)}
                className="h-5 w-5 shrink-0"
              />
              Another team can claim {drop.fullName}, and I may not get them back.
            </label>
          )}

          {result && (
            <div role="status">
              <p className={result.outcome === 'verified' || result.outcome === 'submitted' ? 'text-emerald-300' : result.outcome === 'dry-run' ? 'text-sky-300' : 'text-amber-300'}>
                {result.message}
              </p>
              {result.diagnostics.request != null && (
                <details className="mt-1 text-xs text-slate-400">
                  <summary className="cursor-pointer py-2">Technical details</summary>
                  <pre className="whitespace-pre-wrap rounded bg-[#0B0F17] p-3 select-text">
                    {JSON.stringify(result.diagnostics, null, 2)}
                  </pre>
                </details>
              )}
            </div>
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2 border-t border-slate-800 px-5 py-4">
          <button
            onClick={() => onClose(sent)}
            disabled={busy}
            className="min-h-11 rounded-lg px-4 text-sm font-semibold text-slate-300 disabled:opacity-40"
          >
            {sent ? 'Done' : 'Cancel'}
          </button>
          {!sent && step === 'review' && (
            <>
              <button
                onClick={() => run(true)}
                disabled={!ready || busy}
                className="min-h-11 rounded-lg border border-slate-700 px-4 text-sm font-semibold text-sky-300 disabled:opacity-40"
              >
                Dry run
              </button>
              <button
                onClick={() => {
                  setResult(null);
                  setStep('final');
                }}
                disabled={!ready || busy}
                className="min-h-11 rounded-lg bg-orange-500 px-5 text-sm font-bold text-slate-950 disabled:opacity-40"
              >
                Continue
              </button>
            </>
          )}
          {!sent && step === 'final' && (
            <button
              onClick={() => run(false)}
              disabled={!understood || busy}
              className="min-h-11 rounded-lg bg-rose-600 px-5 text-sm font-bold text-white disabled:opacity-40"
            >
              {busy ? 'Working...' : waiver ? 'Submit claim' : `Add ${add.fullName}, drop ${drop.fullName}`}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
