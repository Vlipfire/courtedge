import { Download, Link2, Upload, X } from 'lucide-react';
import React, { useState } from 'react';
import {
  DEFAULT_LEAGUE_ID,
  DEFAULT_SEASON_ID,
} from '../../../shared/src/constants';
import { parseLeagueUrlOrId } from '../../../shared/src/espnBrowserClient';
import { saveTextFile } from '../native/espnNative';
import { AlertsPanel } from './AlertsPanel';
import { EspnAccountPanel } from './EspnAccountPanel';
import type { NormalizedLeagueData, RawEspnBundle } from '../../../shared/src/types';

interface Props {
  open: boolean;
  onClose: () => void;
  currentLeagueId: number;
  currentSeasonId: number;
  demoMode: 'none' | '9cat';
  data: NormalizedLeagueData | null;
  rawBundle: RawEspnBundle | null;
  onConnect: (leagueId: number, seasonId: number, demoMode: 'none' | '9cat') => void;
  onImportSnapshot: (bundle: RawEspnBundle) => void;
  onEspnSessionChange: () => void;
  hasTeam: boolean;
}

export const ConnectModal: React.FC<Props> = ({
  open,
  onClose,
  currentLeagueId,
  currentSeasonId,
  demoMode,
  data,
  rawBundle,
  onConnect,
  onImportSnapshot,
  onEspnSessionChange,
  hasTeam,
}) => {
  const [input, setInput] = useState<string>(String(currentLeagueId || DEFAULT_LEAGUE_ID));
  const [season, setSeason] = useState<number>(currentSeasonId || DEFAULT_SEASON_ID);
  const [err, setErr] = useState<string>('');

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLeagueUrlOrId(input);
    if (!parsed.leagueId) {
      setErr('Enter a valid ESPN League ID (e.g., 174724) or full ESPN league URL.');
      return;
    }
    setErr('');
    onConnect(parsed.leagueId, parsed.seasonId ?? season, 'none');
    onClose();
  };

  const handleExport = async () => {
    if (!rawBundle) return;
    try {
      await saveTextFile(
        `courtedge-league-${rawBundle.leagueId}-snapshot.json`,
        JSON.stringify(rawBundle, null, 2)
      );
    } catch {
      setErr('Could not save the snapshot file.');
    }
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as RawEspnBundle;
        if (!parsed.league || !parsed.proSchedule) {
          setErr('Invalid CourtEdge snapshot JSON file.');
          return;
        }
        onImportSnapshot(parsed);
        onClose();
      } catch {
        setErr('Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#16181D]/45 p-4 backdrop-blur-xs">
      <div className="max-h-full w-full max-w-lg overflow-y-auto ce-card p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-black/[0.08] pb-3">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-[#B3401D]" />
            <h2 className="text-base font-bold text-[#16181D]">
              League Connection &amp; Settings
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-[#5B616E] hover:bg-[#EFECE5] hover:text-[#16181D]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <EspnAccountPanel onSessionChange={onEspnSessionChange} />
        <AlertsPanel hasTeam={hasTeam} />

        <form onSubmit={handleSubmit} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-[#5B616E]">
              ESPN League ID or URL
            </label>
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="174724 or https://fantasy.espn.com/basketball/league?leagueId=174724"
              className="mt-1 w-full rounded-lg border border-black/[0.09] bg-white px-3 py-2 text-sm text-[#16181D] focus:border-[#C84B24]/45 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="w-32">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[#5B616E]">
                Season Year
              </label>
              <input
                type="number"
                value={season}
                onChange={(e) => setSeason(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-black/[0.09] bg-white px-3 py-2 text-sm text-[#16181D]"
              />
            </div>
            <div className="flex-1 pt-5">
              <button
                type="submit"
                className="w-full rounded-lg bg-[#C84B24] px-4 py-2 text-sm font-bold text-white hover:bg-[#B3401D]"
              >
                Connect Live League
              </button>
            </div>
          </div>

          {err && <p className="text-xs text-[#C62839]">{err}</p>}
        </form>

        {/* Demo Mode Switch */}
        <div className="mt-4 flex items-center justify-between rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3 text-xs">
          <div>
            <div className="font-semibold text-[#23262F]">
              Test Category + Punt Engine (9-Cat Demo)
            </div>
            <div className="text-[#5B616E]">
              Uses your live 2027 NBA rosters in H2H 9-Cat mode
            </div>
          </div>
          <button
            onClick={() => {
              onConnect(
                currentLeagueId || DEFAULT_LEAGUE_ID,
                currentSeasonId || DEFAULT_SEASON_ID,
                demoMode === '9cat' ? 'none' : '9cat'
              );
              onClose();
            }}
            className="rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 font-semibold text-[#B3401D] hover:border-[#C84B24]/25"
          >
            {demoMode === '9cat' ? 'Back to League Scoring' : 'Switch to 9-Cat'}
          </button>
        </div>

        {/* League Scoring Rules Summary */}
        {data && (
          <div className="mt-4 rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3 text-xs">
            <div className="font-semibold uppercase tracking-wider text-[#5B616E]">
              Active League Scoring ({data.settings.scoringFormat})
            </div>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {data.settings.scoringCategories.map((c) => (
                <span
                  key={c.statId}
                  className="rounded bg-[#EFECE5] px-2 py-0.5 font-medium text-[#23262F] tabular-nums"
                >
                  {c.abbrev}
                  {data.settings.isPointsLeague
                    ? `: ${c.points >= 0 ? '+' : ''}${c.points}`
                    : ''}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Offline Snapshot Export / Import */}
        <div className="mt-4 flex items-center justify-between border-t border-black/[0.08] pt-3 text-xs">
          <button
            onClick={handleExport}
            className="flex items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 font-medium text-[#23262F] hover:bg-[#EFECE5]"
          >
            <Download className="h-3.5 w-3.5" /> Export Snapshot JSON
          </button>
          <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-black/[0.08] bg-[#EFECE5] px-3 py-1.5 font-medium text-[#23262F] hover:bg-[#EFECE5]">
            <Upload className="h-3.5 w-3.5" /> Import Snapshot JSON
            <input
              type="file"
              accept="application/json"
              onChange={handleImportFile}
              className="hidden"
            />
          </label>
        </div>
      </div>
    </div>
  );
};
