import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { handleLobbyRequest } = require('../backend/mmorpg-lobby-routes.cjs');

const leaderId = '22222222-2222-4222-8222-222222222222';
const memberId = '33333333-3333-4333-8333-333333333333';
const lobbyId = '11111111-1111-4111-8111-111111111111';
function harness() {
  const state = { status: 0, body: null };
  const res = { writeHead(status) { state.status = status; }, end(body) { state.body = JSON.parse(body); } };
  return { state, res, json: (r, status, data) => { r.writeHead(status); r.end(JSON.stringify(data)); } };
}
function poolFor(handler) {
  const calls = [];
  const tx = { query: async (sql, args = []) => { calls.push({ sql: sql.trim(), args }); return handler(sql.trim(), args) || { rowCount: 0, rows: [] }; }, release() {} };
  return { calls, connect: async () => tx, query: tx.query };
}
const accountFor = async () => ({ id: 'account-1' });
const readBody = async req => req.body;
const run = (pool, method, path, body, extra = {}) => {
  const h = harness();
  const promise = handleLobbyRequest({ req: { method, body }, res: h.res, url: new URL('https://game.test' + path), pool, accountFor, readBody, json: h.json, ...extra });
  return promise.then(handled => ({ handled, ...h.state }));
};

test('lobby handler ignores routes that belong to other systems', async () => {
  const pool = poolFor(() => { throw new Error('should not query'); });
  assert.equal((await run(pool, 'GET', '/api/characters/' + leaderId + '/party')).handled, false);
  assert.equal((await run(pool, 'POST', '/api/lobbies/' + lobbyId + '/unknown', {})).handled, false);
});

test('lobby routes require a signed-in account', async () => {
  const pool = poolFor(() => { throw new Error('should not query'); });
  const result = await run(pool, 'GET', '/api/characters/' + leaderId + '/lobby', undefined, { accountFor: async () => null });
  assert.equal(result.status, 401);
});

test('invalid lobby settings are rejected before any database work', async () => {
  let connected = false;
  const pool = { connect: async () => { connected = true; throw new Error('no'); }, query: async () => { throw new Error('no'); } };
  const result = await run(pool, 'POST', '/api/characters/' + leaderId + '/lobby', { kind: 'pvp', activityId: 'arena_9v9' });
  assert.equal(result.status, 400); assert.equal(result.body.error, 'invalid_pvp_mode'); assert.equal(connected, false);
  const badCode = await run(pool, 'POST', '/api/lobbies/join', { characterId: memberId, code: '??' });
  assert.equal(badCode.body.error, 'invalid_join_code'); assert.equal(connected, false);
});

test('creating a lobby makes the creator a ready leader inside one transaction', async () => {
  const pool = poolFor(sql => {
    if (sql.startsWith('SELECT id,realm_id,level,name FROM characters')) return { rowCount: 1, rows: [{ id: leaderId, realm_id: 'ardenhold', level: 12, name: 'Ana' }] };
    if (sql.startsWith('SELECT 1 FROM dungeon_catalog')) return { rowCount: 1, rows: [{}] };
    if (sql.startsWith('SELECT id,realm_id,kind')) return { rowCount: 1, rows: [{ id: lobbyId, realm_id: 'ardenhold', kind: 'dungeon', activity_id: 'map-instance-01', title: '', leader_character_id: leaderId, max_players: 5, min_level: 1, difficulty: 'normal', join_code: 'ABCDEF', status: 'open' }] };
  });
  const result = await run(pool, 'POST', '/api/characters/' + leaderId + '/lobby', { kind: 'dungeon', activityId: 'map-instance-01', role: 'tank' });
  assert.equal(result.status, 201, JSON.stringify(result.body));
  const member = pool.calls.find(c => c.sql.startsWith('INSERT INTO lobby_members'));
  assert.deepEqual(member.args.slice(1, 3), [leaderId, 'tank']);
  assert.match(member.sql, /true\)$/, 'the leader starts ready');
  assert.ok(pool.calls.some(c => c.sql === 'COMMIT'));
});

test('only members can act on a lobby and only the leader can launch', async () => {
  const lobbyRow = { id: lobbyId, realm_id: 'ardenhold', kind: 'raid', activity_id: 'core', title: '', leader_character_id: leaderId, max_players: 10, min_level: 1, difficulty: 'normal', join_code: 'ABCDEF', status: 'open' };
  const roster = [{ character_id: leaderId, name: 'Ana', level: 10, role: 'tank', team: null, ready: true }, { character_id: memberId, name: 'Bo', level: 10, role: 'damage', team: null, ready: true }];
  const pool = poolFor(sql => {
    if (sql.startsWith('SELECT id,realm_id,level,name FROM characters')) return { rowCount: 1, rows: [{ id: memberId, realm_id: 'ardenhold', level: 10, name: 'Bo' }] };
    if (sql.startsWith('SELECT id,realm_id,kind')) return { rowCount: 1, rows: [lobbyRow] };
    if (sql.startsWith('SELECT m.character_id')) return { rowCount: roster.length, rows: roster };
  });
  const launch = await run(pool, 'POST', '/api/lobbies/' + lobbyId + '/launch', { characterId: memberId });
  assert.equal(launch.status, 403); assert.equal(launch.body.error, 'lobby_leader_required');
  assert.ok(pool.calls.some(c => c.sql === 'ROLLBACK'));
  assert.ok(!pool.calls.some(c => c.sql.startsWith('INSERT INTO raid_groups')));
});

test('lobby changes notify members after the transaction commits', async () => {
  const lobbyRow = { id: lobbyId, realm_id: 'ardenhold', kind: 'custom', activity_id: 'custom', title: 'Club', leader_character_id: leaderId, max_players: 4, min_level: 1, difficulty: 'normal', join_code: 'ABCDEF', status: 'open' };
  const roster = [{ character_id: leaderId, name: 'Ana', level: 10, role: 'damage', team: null, ready: true }, { character_id: memberId, name: 'Bo', level: 10, role: 'damage', team: null, ready: false }];
  const pool = poolFor(sql => {
    if (sql.startsWith('SELECT id,realm_id,level,name FROM characters')) return { rowCount: 1, rows: [{ id: memberId, realm_id: 'ardenhold', level: 10, name: 'Bo' }] };
    if (sql.startsWith('SELECT id,realm_id,kind')) return { rowCount: 1, rows: [lobbyRow] };
    if (sql.startsWith('SELECT m.character_id')) return { rowCount: roster.length, rows: roster };
    if (sql.startsWith('INSERT INTO lobby_messages')) return { rowCount: 1, rows: [{ id: 7, character_id: memberId, body: 'hello there', created_at: 'now' }] };
  });
  const sent = [];
  const result = await run(pool, 'POST', '/api/lobbies/' + lobbyId + '/messages', { characterId: memberId, text: ' hello   there ' }, { notify: (...event) => sent.push(event) });
  assert.equal(result.status, 201); assert.equal(result.body.message.body, 'hello there');
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], 'lobby.message'); assert.deepEqual(sent[0][1], [leaderId, memberId]);
  const commitIndex = pool.calls.findIndex(c => c.sql === 'COMMIT');
  assert.ok(commitIndex > 0);
});

test('MMO server wires the lobby, raid and dungeon matchmaking routes and lobby events', async () => {
  const server = await readFile(new URL('../backend/mmorpg-server.cjs', import.meta.url), 'utf8');
  for (const handler of ['handleLobbyRequest', 'handleRaidRequest', 'handleRaidEncounterRequest', 'handleDungeonQueueRequest']) {
    assert.match(server, new RegExp('if \\(await ' + handler + '\\('), handler + ' must be routed, not just imported');
  }
  assert.match(server, /notify: publishLobbyEvent/);
  assert.match(server, /event\.scope === 'characters'/);
  const migration = await readFile(new URL('../backend/migrations/020_lobbies.sql', import.meta.url), 'utf8');
  for (const table of ['lobbies', 'lobby_members', 'lobby_invites', 'lobby_messages']) assert.match(migration, new RegExp('CREATE TABLE IF NOT EXISTS ' + table + ' '));
  assert.match(migration, /UNIQUE \(character_id\)/, 'one lobby per character');
});
