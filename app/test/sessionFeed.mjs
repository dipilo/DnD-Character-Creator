// Run with `npm run test:session-feed`.
import assert from 'node:assert/strict';
import test from 'node:test';

globalThis.localStorage ??= { getItem: () => null, setItem() {}, removeItem() {} };
const { startSessionBroadcast, useSessionStore } = await import('@/store/sessionStore');
const { useDiceTrayStore } = await import('@/store/diceTrayStore');

test("posting a roll does not hide someone else's earlier one", async () => {
  const server = [];
  globalThis.fetch = async (url, options = {}) => {
    const { pathname, searchParams } = new URL(String(url), 'http://localhost');
    let body = { sessions: [{ id: 1, is_open: true }], can_manage: false };
    if (pathname.endsWith('/rolls') && options.method === 'POST') {
      const roll = { id: server.length + 1, label: 'mine' };
      server.push(roll);
      body = { roll };
    } else if (pathname.endsWith('/rolls')) {
      body = { rolls: server.filter((roll) => roll.id > Number(searchParams.get('after'))) };
    }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  await useSessionStore.getState().load(1);
  startSessionBroadcast();
  server.push({ id: 1, label: 'theirs' });
  useDiceTrayStore.getState().record({ notation: '1d20', label: 'mine' }, { results: [], modifier: 0, total: 1 });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(useSessionStore.getState().rolls.map((roll) => roll.id), [2]);

  await useSessionStore.getState().poll();
  assert.deepEqual(useSessionStore.getState().rolls.map((roll) => roll.label), ['theirs', 'mine']);
});
