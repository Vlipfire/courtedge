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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16181D]/45 p-4 backdrop-blur-xs">
      <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto ce-card p-4 shadow-2xl md:p-5">
        <div className="flex items-start justify-between gap-3 border-b border-black/[0.08] pb-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-extrabold text-[#16181D]">
                {player.fullName}
              </h2>
              <span className="rounded bg-[#ECF7F1] px-2 py-0.5 text-xs font-bold text-[#1B6B4A]">
                {player.position} · {player.team}
              </span>
              <span className="rounded bg-[#EFECE5] px-2 py-0.5 text-xs font-semibold text-[#3F4552]">
                {player.ageCurveTier} ({player.age ?? '?'}y)
              </span>
              {byeWeek && (
                <span className="text-xs text-[#5B616E]">Bye Wk {byeWeek}</span>
              )}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-3 text-xs tabular-nums text-[#3F4552]">
              <span>
                Dynasty: <strong className="text-[#1B6B4A]">{player.dynastyValue.toLocaleString()}</strong> (#{player.rankDynasty})
              </span>
              <span>
                Win-Now: <strong className="text-[#9A5B0A]">{player.winNowValue}</strong> (#{player.rankRedraft})
              </span>
              {player.gamesPlayed > 0 && (
                <span>
                  PPG: <strong className="text-[#1B6B4A]">{player.seasonPpg.toFixed(1)}</strong> ({player.gamesPlayed}g)
                </span>
              )}
              <span>
                Proj: <strong className="text-[#16181D]">{player.weeklyProjPts} pts/wk</strong>
              </span>
              {player.trend30Day !== 0 && (
                <span>
                  30d:{' '}
                  <strong className={player.trend30Day > 0 ? 'text-[#1B6B4A]' : 'text-[#C62839]'}>
                    {player.trend30Day > 0 ? `+${player.trend30Day}` : player.trend30Day}
                  </strong>
                </span>
              )}
              <span>
                Status: <strong className="text-[#2557A7]">{player.injuryStatus}</strong>
              </span>
              <span className="text-[11px] text-[#5B616E]">
                [{player.valueSource === 'fantasycalc' ? 'FantasyCalc' : player.valueSource === 'custom' ? 'Custom' : 'Model'} ·{' '}
                {player.projSource === 'sleeper' ? 'Sleeper Exact' : player.projSource === 'espn' ? 'ESPN Exact' : 'Model'}]
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded text-[#5B616E] hover:bg-[#EFECE5] hover:text-[#16181D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {data && <NflScoutingReport key={player.id} player={player} data={data} />}

        {/* 3-Year Age-Curve Value Projection */}
        <div className="mt-4 rounded-xl border border-black/[0.06] bg-[#F6F5F0] p-3">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#5B616E]">
            <TrendingUp className="h-3.5 w-3.5 text-[#1B6B4A]" />
            3-Year Dynasty Age-Curve Value Trajectory
          </div>
          <div className="h-44 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trajectory}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8E6DF" />
                <XAxis dataKey="year" stroke="#6B7280" fontSize={11} />
                <YAxis stroke="#6B7280" fontSize={11} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    borderColor: '#E5E3DC', color: '#16181D', borderRadius: '12px', boxShadow: '0 8px 24px rgba(15,23,42,0.10)',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  name="Dynasty Value"
                  stroke="#1B6B4A"
                  strokeWidth={2.5}
                  dot={{ r: 4 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Local Scouting Notes */}
        <div className="mt-4">
          <label className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#5B616E]">
            <StickyNote className="h-3.5 w-3.5 text-[#9A5B0A]" />
            Personal Dynasty / Redraft Note (Saved Locally)
          </label>
          <textarea
            rows={2}
            value={note}
            onChange={(e) => onSaveNote(player.id, e.target.value)}
            placeholder="Add trade price, contract notes, or taxi stash reminders..."
            className="w-full rounded-lg border border-black/[0.09] bg-white px-3 py-2 text-xs text-[#16181D] focus:border-[#1B6B4A]/45 focus:outline-none"
          />
        </div>
      </div>
    </div>
  );
};
