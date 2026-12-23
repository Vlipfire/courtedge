import { afterEach, describe, expect, it } from 'vitest';
import { loadLeagueData, searchEspnFreeAgentsByName } from '../espnBrowserClient';
import {
  fetchTransport,
  setHttpTransport,
  type HttpRequest,
  type HttpResponse,
} from '../transport/httpTransport';

function stub(supportsEspnLogin: boolean, respond: (r: HttpRequest) => HttpResponse) {
  const calls: HttpRequest[] = [];
  setHttpTransport({
    supportsEspnLogin,
    async request(r) {
      calls.push(r);
      return respond(r);
    },
  });
  return calls;
}

afterEach(() => setHttpTransport(fetchTransport));

describe('ESPN client transport', () => {
  it('sends requests and the fantasy filter through the installed transport', async () => {
    const calls = stub(true, () => ({ status: 200, body: '{"players":[]}' }));
    expect(await searchEspnFreeAgentsByName(1, 2027, 'curry')).toEqual([]);
    expect(calls).toHaveLength(1);
    expect(JSON.parse(calls[0].headers!['X-Fantasy-Filter']).players.filterName.value).toBe('curry');
  });

  it('tells native users to sign in when a league is private', async () => {
    stub(true, () => ({ status: 401, body: '' }));
    await expect(loadLeagueData({ leagueId: 1 })).rejects.toThrow(/sign in/i);
  });

  it('keeps the public-league message on the web', async () => {
    stub(false, () => ({ status: 401, body: '' }));
    await expect(loadLeagueData({ leagueId: 1 })).rejects.toThrow(/Make it Public/);
  });
});
