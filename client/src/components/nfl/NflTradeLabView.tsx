import { ArrowLeftRight, Scale } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  evaluateNflTrade,
  findSmartNflTrades,
} from '../../../../shared/src/nfl/nflTradeEngine';
import type {
  NflNormalizedLeagueData,
  NflRosterAuditReport,
} from '../../../../shared/src/nfl/nflTypes';

interface Props {
  data: NflNormalizedLeagueData;
  rosterId: number;
  audit: NflRosterAuditReport;
}

export const NflTradeLabView: React.FC<Props> = ({ data, rosterId, audit }) => {
  const myTeam = data.teams.find((t) => t.rosterId === rosterId) ?? data.teams[0];
  const rivals = data.teams.filter((t) => t.rosterId !== myTeam.rosterId);
  const [partnerId, setPartnerId] = useState<number>(rivals[0]?.rosterId ?? myTeam.rosterId);
  const [myOutPlayerIds, setMyOutPlayerIds] = useState<string[]>([]);
  const [myInPlayerIds, setMyInPlayerIds] = useState<string[]>([]);
  const [myOutPickIds, setMyOutPickIds] = useState<string[]>([]);
  const [myInPickIds, setMyInPickIds] = useState<string[]>([]);

  const partner = rivals.find((r) => r.rosterId === partnerId) ?? rivals[0] ?? myTeam;

  const evaluation = useMemo(() => {
    if (
      myOutPlayerIds.length +
        myInPlayerIds.length +
        myOutPickIds.length +
        myInPickIds.length ===
      0
    ) {
      return null;
    }
    return evaluateNflTrade(data, audit, {
      myRosterId: myTeam.rosterId,
      partnerRosterId: partner.rosterId,
      myOutgoingPlayerIds: myOutPlayerIds,
      myIncomingPlayerIds: myInPlayerIds,
      myOutgoingPickIds: myOutPickIds,
      myIncomingPickIds: myInPickIds,
    });
  }, [
    data,
    audit,
    myTeam.rosterId,
    partner.rosterId,
    myOutPlayerIds,
    myInPlayerIds,
    myOutPickIds,
    myInPickIds,
  ]);

  const smartTrades = useMemo(
    () => findSmartNflTrades(myTeam.rosterId, data, audit),
    [myTeam.rosterId, data, audit]
  );

  const toggle = (
    id: string,
    arr: string[],
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => setter(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);

  return (
    <div className="space-y-5">
      <div className="ce-card p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-[#1B6B4A]" />
            <h2 className="text-sm font-semibold uppercase tracking-wider text-[#23262F]">
              Dynasty &amp; Redraft Trade Calculator (Players + Future Picks)
            </h2>
          </div>
          <select
            value={partner.rosterId}
            onChange={(e) => {
              setPartnerId(Number(e.target.value));
              setMyInPlayerIds([]);
              setMyInPickIds([]);
            }}
            className="rounded-lg border border-black/[0.09] bg-white px-3 py-1.5 text-xs text-[#16181D]"
          >
            {rivals.map((r) => (
              <option key={r.rosterId} value={r.rosterId}>
                {r.teamName} ({r.wins}-{r.losses})
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* My Assets */}
          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#1B6B4A]">
              You Send ({myTeam.teamName})
            </div>
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {myTeam.picks.map((pk) => (
                <button
                  key={pk.id}
                  onClick={() => toggle(pk.id, myOutPickIds, setMyOutPickIds)}
                  className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                    myOutPickIds.includes(pk.id)
                      ? 'border border-[#2557A7]/25 bg-[#EEF4FC] text-[#2557A7]'
                      : 'text-[#2557A7] hover:bg-[#EFECE5]'
                  }`}
                >
                  <span>🎟 {pk.label}</span>
                  <span className="tabular-nums font-semibold">
                    {pk.dynastyValue.toLocaleString()}
                  </span>
                </button>
              ))}
              {[...myTeam.players]
                .sort((a, b) => b.dynastyValue - a.dynastyValue)
                .map((p) => (
                  <button
                    key={p.id}
                    onClick={() => toggle(p.id, myOutPlayerIds, setMyOutPlayerIds)}
                    className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                      myOutPlayerIds.includes(p.id)
                        ? 'border border-[#1B6B4A]/25 bg-[#ECF7F1] text-[#1B6B4A]'
                        : 'text-[#23262F] hover:bg-[#EFECE5]'
                    }`}
                  >
                    <span>
                      <strong>{p.fullName}</strong>{' '}
                      <span className="text-[#5B616E]">
                        {p.position} · {p.team} · {p.age ?? '?'}y
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold">
                      {p.dynastyValue.toLocaleString()}
                    </span>
                  </button>
                ))}
            </div>
          </div>

          {/* Partner Assets */}
          <div className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3">
            <div className="mb-2 text-xs font-bold uppercase tracking-wider text-[#2557A7]">
              You Receive ({partner.teamName})
            </div>
            <div className="max-h-64 space-y-1 overflow-y-auto pr-1">
              {partner.picks.map((pk) => (
                <button
                  key={pk.id}
                  onClick={() => toggle(pk.id, myInPickIds, setMyInPickIds)}
                  className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                    myInPickIds.includes(pk.id)
                      ? 'border border-[#2557A7]/25 bg-[#EEF4FC] text-[#2557A7]'
                      : 'text-[#2557A7] hover:bg-[#EFECE5]'
                  }`}
                >
                  <span>🎟 {pk.label}</span>
                  <span className="tabular-nums font-semibold">
                    {pk.dynastyValue.toLocaleString()}
                  </span>
                </button>
              ))}
              {[...partner.players]
                .sort((a, b) => b.dynastyValue - a.dynastyValue)
                .map((p) => (
                  <button
                    key={p.id}
                    onClick={() => toggle(p.id, myInPlayerIds, setMyInPlayerIds)}
                    className={`flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-xs ${
                      myInPlayerIds.includes(p.id)
                        ? 'border border-[#2557A7]/25 bg-[#EEF4FC] text-[#2557A7]'
                        : 'text-[#23262F] hover:bg-[#EFECE5]'
                    }`}
                  >
                    <span>
                      <strong>{p.fullName}</strong>{' '}
                      <span className="text-[#5B616E]">
                        {p.position} · {p.team} · {p.age ?? '?'}y
                      </span>
                    </span>
                    <span className="tabular-nums font-semibold">
                      {p.dynastyValue.toLocaleString()}
                    </span>
                  </button>
                ))}
            </div>
          </div>
        </div>

        {/* Dual Dynasty + Win-Now Verdict */}
        {evaluation && (
          <div className="mt-4 rounded-lg border border-black/[0.09] bg-white p-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5B616E]">
                  Dynasty Verdict (Long-Term)
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <span
                    className={`rounded px-2 py-0.5 text-xs font-bold ${
                      evaluation.dynastyVerdict.includes('WIN')
                        ? 'bg-[#ECF7F1] text-[#1B6B4A]'
                        : evaluation.dynastyVerdict === 'FAIR'
                          ? 'bg-[#FEF7E6] text-[#9A5B0A]'
                          : 'bg-[#FDEEEF] text-[#C62839]'
                    }`}
                  >
                    {evaluation.dynastyVerdict.replace('_', ' ')}
                  </span>
                  <span className="tabular-nums text-base font-bold text-[#16181D]">
                    {evaluation.dynastyDelta >= 0 ? '+' : ''}
                    {evaluation.dynastyDelta.toLocaleString()} ({evaluation.dynastyDeltaPct}%)
                  </span>
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5B616E]">
                  Win-Now / Redraft Impact
                </div>
                <div className="mt-1 tabular-nums text-base font-bold text-[#16181D]">
                  {evaluation.winNowDelta >= 0 ? '+' : ''}
                  {evaluation.winNowDelta} pts/wk
                </div>
              </div>

              <div>
                <div className="text-[10px] font-semibold uppercase tracking-wider text-[#5B616E]">
                  Average Age Shift
                </div>
                <div className="mt-1 tabular-nums text-base font-bold text-[#16181D]">
                  {evaluation.avgAgeDelta > 0
                    ? `+${evaluation.avgAgeDelta} yrs older`
                    : evaluation.avgAgeDelta < 0
                      ? `${evaluation.avgAgeDelta} yrs younger`
                      : 'Neutral'}
                </div>
              </div>
            </div>
            <p className="mt-2.5 text-xs text-[#3F4552]">{evaluation.contextNote}</p>
            {evaluation.studPremiumNote && (
              <p className="mt-1 text-[11px] text-[#9A5B0A]">
                {evaluation.studPremiumNote}
              </p>
            )}
          </div>
        )}
      </div>

      {/* Smart Contender <-> Rebuilder Trade Finder */}
      <div className="ce-card p-4">
        <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
          <ArrowLeftRight className="h-4 w-4 text-[#1B6B4A]" />
          Smart Contender ↔ Rebuilder Trade Ideas
        </h3>
        {smartTrades.length === 0 ? (
          <p className="text-xs text-[#5B616E]">
            No obvious Contender/Rebuilder mismatches detected right now — use the interactive calculator above to test custom packages.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
            {smartTrades.map((st, idx) => (
              <div
                key={idx}
                className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3 text-xs"
              >
                <div className="flex items-center justify-between font-semibold text-[#16181D]">
                  <span>
                    Send <span className="text-[#C62839]">{st.giveLabel}</span> → Get{' '}
                    <span className="text-[#1B6B4A]">{st.receiveLabel}</span>
                  </span>
                </div>
                <div className="mt-1 text-[#5B616E]">
                  Partner: <strong>{st.partnerTeamName}</strong> ({st.partnerTier}) · {st.rationale}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      {/* League Trade Gradebook & Recent Transactions */}
      <div className="ce-card p-4">
        <h3 className="mb-3 text-sm font-semibold uppercase tracking-wider text-[#23262F]">
          League Transaction &amp; Trade Gradebook ({data.transactions.length})
        </h3>
        {data.transactions.length === 0 ? (
          <p className="text-xs text-[#5B616E]">
            No completed transactions in Week {data.currentWeek} yet (click Refresh on live Sleeper data).
          </p>
        ) : (
          <div className="max-h-64 space-y-2 overflow-y-auto pr-1 text-xs">
            {data.transactions.map((tx) => (
              <div
                key={tx.id}
                className="rounded-lg border border-black/[0.06] bg-[#F6F5F0] p-3"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold uppercase text-[#1B6B4A]">
                    {tx.type.replace('_', ' ')} · Wk {tx.week}
                  </span>
                  <span className="text-[10px] text-[#5B616E]">
                    {tx.createdAt ? new Date(tx.createdAt).toLocaleDateString() : ''}
                  </span>
                </div>
                {tx.tradeSides ? (
                  <div className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {tx.tradeSides.map((s) => (
                      <div key={s.rosterId} className="rounded bg-[#F6F5F0] p-2">
                        <div className="font-semibold text-[#16181D]">{s.teamName} received:</div>
                        <div className="text-[11px] text-[#1B6B4A]">
                          {[...s.receivedPlayers, ...s.receivedPicks].join(', ') || '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="mt-1 text-[#3F4552]">
                    <strong>{tx.teamNames.join(', ')}</strong>:{' '}
                    {tx.addedNames.length > 0 && (
                      <span className="text-[#1B6B4A]">+{tx.addedNames.join(', ')}</span>
                    )}{' '}
                    {tx.droppedNames.length > 0 && (
                      <span className="text-[#C62839]">-{tx.droppedNames.join(', ')}</span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
