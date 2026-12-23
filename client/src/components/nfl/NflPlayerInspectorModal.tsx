import { StickyNote, TrendingUp, X } from 'lucide-react';
import React from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getAgeMultiplier } from '../../../../shared/src/nfl/nflConstants';
import { NFL_TEAM_BYE_WEEK } from '../../../../shared/src/nfl/nflRookieBoard';
import type { NflNormalizedLeagueData, NflNormalizedPlayer } from '../../../../shared/src/nfl/nflTypes';
import { NflScoutingReport } from './NflScoutingReport';

interface Props {
  player: NflNormalizedPlayer | null;
  data: NflNormalizedLeagueData | null;
  note: string;
  onClose: () => void;
  onSaveNote: (playerId: string, note: string) => void;
}

export const NflPlayerInspectorModal: React.FC<Props> = ({
  player,
  data,
  note,
  onClose,
  onSaveNote,
}) => {
  if (!player) return null;

  const baseAge = player.age ?? 25;
  const curMult = getAgeMultiplier(player.position, baseAge).mult;
  const trajectory = [0, 1, 2, 3].map((yr) => {
    const futureAge = baseAge + yr;
    const m = getAgeMultiplier(player.position, futureAge).mult;
    const projVal = Math.max(
      50,
      Math.min(10000, Math.round(player.dynastyValue * (m / Math.max(0.4, curMult))))
    );
    return {
      year: yr === 0 ? `Now (${baseAge}y)` : `+${yr}yr (${futureAge}y)`,
      value: projVal,
    };
  });

  const byeWeek = NFL_TEAM_BYE_WEEK[player.team];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl border border-slate-700 bg-[#121824] p-4 shadow-2xl md:p-5">
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-extrabold text-slate-100">
                {player.fullName}
              </h2>
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 text-xs font-bold text-emerald-300">
                {player.position} · {player.team}
              </span>
              <span className="rounded bg-slate-800 px-2 py-0.5 text-xs font-semibold text-slate-300">
                {player.ageCurveTier} ({player.age ?? '?'}y)
              </span>
              {byeWeek && (
                <span className="text-xs text-slate-400">Bye Wk {byeWeek}</span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-3 text-xs tabular-nums text-slate-300">
              <span>
                Dynasty: <strong className="text-emerald-400">{player.dynastyValue.toLocaleString()}</strong> (#{player.rankDynasty})
              </span>
              <span>
                Win-Now: <strong className="text-amber-300">{player.winNowValue}</strong> (#{player.rankRedraft})
              </span>
              {player.gamesPlayed > 0 && (
                <span>
                  PPG: <strong className="text-emerald-300">{player.seasonPpg.toFixed(1)}</strong> ({player.gamesPlayed}g)
                </span>
              )}
              <span>
                Proj: <strong className="text-slate-100">{player.weeklyProjPts} pts/wk</strong>
              </span>
              {player.trend30Day !== 0 && (
                <span>
                  30d:{' '}
                  <strong className={player.trend30Day > 0 ? 'text-emerald-400' : 'text-rose-400'}>
                    {player.trend30Day > 0 ? `+${player.trend30Day}` : player.trend30Day}
                  </strong>
                </span>
              )}
              <span>
                Status: <strong className="text-sky-300">{player.injuryStatus}</strong>
              </span>
              <span className="text-[11px] text-slate-400">
                [{player.valueSource === 'fantasycalc' ? 'FantasyCalc' : player.valueSource === 'custom' ? 'Custom' : 'Model'} ·{' '}
                {player.projSource === 'sleeper' ? 'Sleeper Exact' : player.projSource === 'espn' ? 'ESPN Exact' : 'Model'}]
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {data && <NflScoutingReport key={player.id} player={player} data={data} />}

        {/* 3-Year Age-Curve Value Projection */}
        <div className="mt-4 rounded-xl border border-slate-800 bg-[#0E1420] p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" />
            3-Year Dynasty Age-Curve Value Trajectory
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trajectory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="year" stroke="#94A3B8" fontSize={11} />
                <YAxis stroke="#94A3B8" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0B0F17',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  name="Dynasty Value"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Local Scouting Notes */}
        <div className="mt-4">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <StickyNote className="h-3.5 w-3.5 text-amber-400" />
            Personal Dynasty / Redraft Note (Saved Locally)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => onSaveNote(player.id, e.target.value)}
            placeholder="Add trade price, contract notes, or taxi stash reminders..."
            className="w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
