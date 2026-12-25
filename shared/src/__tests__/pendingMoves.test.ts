import { describe, expect, it } from 'vitest';
import { getEmbeddedSnapshotBundle } from '../espnBrowserClient';
import { normalizeEspnBundle } from '../normalizer';
import { rosterFor, withPendingMoves } from '../pendingMoves';

describe('pending moves', () => {
  const base = getEmbeddedSnapshotBundle();
  const [first, second] = base.league.teams;
  const leaving = first.roster.entries[0];
  const arriving = base.freeAgents.players[0];
  const data = normalizeEspnBundle({
    ...base,
    upcomingRosters: {
      teams: [
        {
          id: first.id,
          roster: {
            entries: [
              ...first.roster.entries.slice(1),
              { playerId: arriving.player.id, playerPoolEntry: { player: arriving.player } },
            ],
          },
        },
        second,
      ],
    },
  });
  const team = data.teams.find((t) => t.id === first.id)!;
  const sp = data.currentScoringPeriodId;
  const ids = (list: { id: number }[]) => list.map((p) => p.id);

  it('keeps today as it is and applies the move from the next day', () => {
    expect(ids(rosterFor(team, sp, sp))).toContain(Number(leaving.playerId));
    expect(ids(rosterFor(team, sp + 1, sp))).not.toContain(Number(leaving.playerId));
    expect(ids(rosterFor(team, sp + 1, sp))).toContain(Number(arriving.player.id));
  });

  it('stops offering a player who is already on the way, and ignores unchanged teams', () => {
    expect(ids(data.freeAgents)).not.toContain(Number(arriving.player.id));
    expect(data.teams.find((t) => t.id === second.id)!.pendingMoves).toBeUndefined();
    expect(ids(withPendingMoves(data).teams[0].roster)).toEqual(
      ids(rosterFor(data.teams[0], sp + 1, sp))
    );
  });
});

describe('hiding injured players', () => {
  it('suggests only players without an injury designation', async () => {
    const { applyValuations } = await import('../analytics/valuationEngine');
    const { buildStreamingPlan } = await import('../analytics/streamingEngine');
    const data = applyValuations(normalizeEspnBundle(getEmbeddedSnapshotBundle()), []);
    const at = { nowMs: Date.parse(getEmbeddedSnapshotBundle().capturedAt) };
    const all = buildStreamingPlan(data.teams[0].id, data, at).rankedFreeAgents;
    const healthy = buildStreamingPlan(data.teams[0].id, data, { ...at, hideInjured: true }).rankedFreeAgents;
    expect(healthy.every((c) => c.player.playProbability >= 1)).toBe(true);
    expect(healthy.length).toBe(all.filter((c) => c.player.playProbability >= 1).length);
  });
});
