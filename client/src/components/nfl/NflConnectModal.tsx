import { Link2, Search, X } from 'lucide-react';
import React, { useState } from 'react';
import { parseLeagueUrlOrId } from '../../../../shared/src/espnBrowserClient';
import { lookupSleeperUserLeagues } from '../../../../shared/src/nfl/nflClient';
import {
  DEFAULT_NFL_SEASON,
  DEFAULT_SLEEPER_LEAGUE_ID,
} from '../../../../shared/src/nfl/nflConstants';
import { parseCustomMarketValuesCsv } from '../../../../shared/src/nfl/nflRookieBoard';
import type {
  NflPlatform,
  SleeperLeagueSummary,
} from '../../../../shared/src/nfl/nflTypes';

interface Props {
  open: boolean;
  onClose: () => void;
  currentLeagueId: string;
  currentPlatform: NflPlatform;
  redraftDemo: boolean;
  customMarketCount: number;
  onConnectSleeper: (leagueId: string, redraftDemo: boolean) => void;
  onConnectEspn: (leagueId: number, seasonId: number) => void;
  onImportCustomValues: (values: Record<string, number>) => void;
  onClearCustomValues: () => void;
}

export const NflConnectModal: React.FC<Props> = ({
  open,
  onClose,
  currentLeagueId,
  currentPlatform,
  redraftDemo,
  customMarketCount,
  onConnectSleeper,
  onConnectEspn,
  onImportCustomValues,
  onClearCustomValues,
}) => {
  const [tab, setTab] = useState<'sleeper' | 'espn'>(
    currentPlatform === 'espn' ? 'espn' : 'sleeper'
  );
  const [csvText, setCsvText] = useState('');
  const [username, setUsername] = useState('');
  const [userLeagues, setUserLeagues] = useState<SleeperLeagueSummary[]>([]);
  const [lookingUp, setLookingUp] = useState(false);
  const [sleeperId, setSleeperId] = useState(
    currentPlatform === 'sleeper' ? currentLeagueId : DEFAULT_SLEEPER_LEAGUE_ID
  );
  const [espnInput, setEspnInput] = useState('');
  const [espnSeason, setEspnSeason] = useState(Number(DEFAULT_NFL_SEASON));
  const [err, setErr] = useState('');

  if (!open) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) return;
    setLookingUp(true);
    setErr('');
    try {
      const list = await lookupSleeperUserLeagues(username.trim(), DEFAULT_NFL_SEASON);
      setUserLeagues(list);
      if (list.length === 0) setErr('No NFL leagues found for that Sleeper username.');
    } catch (e: any) {
      setErr(e?.message ?? 'Could not look up Sleeper username.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleEspnSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parseLeagueUrlOrId(espnInput);
    if (!parsed.leagueId) {
      setErr('Enter a valid public ESPN Football League ID or URL.');
      return;
    }
    setErr('');
    onConnectEspn(parsed.leagueId, parsed.seasonId ?? espnSeason);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-slate-700 bg-[#121824] p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Link2 className="h-4 w-4 text-emerald-400" />
            <h2 className="text-base font-bold text-slate-100">
              Connect Fantasy Football League
            </h2>
          </div>
          <button
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex gap-2 text-xs">
          <button
            onClick={() => setTab('sleeper')}
            className={`flex-1 rounded-lg py-2 font-bold ${
              tab === 'sleeper'
                ? 'bg-emerald-500 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            Sleeper (Dynasty &amp; Redraft)
          </button>
          <button
            onClick={() => setTab('espn')}
            className={`flex-1 rounded-lg py-2 font-bold ${
              tab === 'espn'
                ? 'bg-amber-500 text-slate-950'
                : 'bg-slate-800 text-slate-300'
            }`}
          >
            ESPN Football (Redraft)
          </button>
        </div>

        {tab === 'sleeper' ? (
          <div className="mt-4 space-y-4">
            {/* Username Lookup */}
            <form onSubmit={handleLookup} className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Find Leagues by Sleeper Username
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Enter Sleeper username..."
                  className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
                />
                <button
                  type="submit"
                  disabled={lookingUp}
                  className="flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-2 text-xs font-bold text-emerald-300 hover:bg-slate-700"
                >
                  <Search className="h-3.5 w-3.5" /> Find
                </button>
              </div>
              {userLeagues.length > 0 && (
                <div className="max-h-36 space-y-1 overflow-y-auto pt-1">
                  {userLeagues.map((lg) => (
                    <button
                      key={lg.leagueId}
                      type="button"
                      onClick={() => {
                        onConnectSleeper(lg.leagueId, false);
                        onClose();
                      }}
                      className="flex w-full items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] px-3 py-2 text-left text-xs hover:border-emerald-500/50"
                    >
                      <span className="font-semibold text-slate-100">{lg.name}</span>
                      <span className="text-emerald-300">
                        {lg.mode} · {lg.totalRosters}T
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </form>

            {/* Direct Sleeper League ID */}
            <div className="border-t border-slate-800 pt-3">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Or Connect by Sleeper League ID
              </label>
              <div className="mt-1.5 flex gap-2">
                <input
                  type="text"
                  value={sleeperId}
                  onChange={(e) => setSleeperId(e.target.value)}
                  className="flex-1 rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
                />
                <button
                  onClick={() => {
                    onConnectSleeper(sleeperId.trim(), false);
                    onClose();
                  }}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-slate-950 hover:bg-emerald-400"
                >
                  Connect
                </button>
              </div>
            </div>

            {/* Redraft Preview Toggle */}
            <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-[#0E1420] p-3 text-xs">
              <div>
                <div className="font-semibold text-slate-200">Redraft Mode Preview</div>
                <div className="text-slate-400">Preview next year&apos;s Redraft layout using live rosters</div>
              </div>
              <button
                onClick={() => {
                  onConnectSleeper(sleeperId.trim() || DEFAULT_SLEEPER_LEAGUE_ID, !redraftDemo);
                  onClose();
                }}
                className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-semibold text-amber-300"
              >
                {redraftDemo ? 'Back to Dynasty' : 'Preview Redraft'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleEspnSubmit} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                Public ESPN Football League ID or URL (Redraft)
              </label>
              <input
                type="text"
                value={espnInput}
                onChange={(e) => setEspnInput(e.target.value)}
                placeholder="Paste ESPN Football League ID or URL..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
              />
            </div>
            <div className="flex items-center gap-3">
              <div className="w-28">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Season
                </label>
                <input
                  type="number"
                  value={espnSeason}
                  onChange={(e) => setEspnSeason(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-3 py-2 text-sm text-slate-100"
                />
              </div>
              <div className="flex-1 pt-5">
                <button
                  type="submit"
                  className="w-full rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400"
                >
                  Connect ESPN Football
                </button>
              </div>
            </div>
          </form>
        )}

        {err && <p className="mt-3 text-xs text-rose-400">{err}</p>}

        {/* Custom KTC / FantasyCalc Market Value CSV Import */}
        <div className="mt-4 border-t border-slate-800 pt-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold uppercase tracking-wider text-slate-400">
              Custom Dynasty Values (KTC / FantasyCalc CSV)
            </span>
            {customMarketCount > 0 && (
              <button
                type="button"
                onClick={onClearCustomValues}
                className="text-rose-300 hover:underline"
              >
                Reset ({customMarketCount} loaded)
              </button>
            )}
          </div>
          <textarea
            rows={2}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            placeholder="Paste CSV lines: Ja'Marr Chase,9800"
            className="mt-1.5 w-full rounded-lg border border-slate-700 bg-[#0B0F17] px-2.5 py-1.5 text-xs text-slate-100"
          />
          <button
            type="button"
            onClick={() => {
              const parsed = parseCustomMarketValuesCsv(csvText);
              const count = Object.keys(parsed).length;
              if (count === 0) {
                setErr('No valid "Player Name,Value" rows found.');
                return;
              }
              setErr('');
              onImportCustomValues(parsed);
              setCsvText('');
              onClose();
            }}
            className="mt-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300 hover:bg-emerald-500/25"
          >
            Apply Market Values
          </button>
        </div>
      </div>
    </div>
  );
};
