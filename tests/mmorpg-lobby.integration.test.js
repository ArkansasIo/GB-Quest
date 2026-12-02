import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';

const enabled = !!process.env.GBQ_TEST_DATABASE_URL;

test('lobbies gather players, stream live updates and launch dungeons, raids, PvP and events', { skip: !enabled }, async () => {
  const { WebSocket } = await import('ws');
  const port = 18794, base = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, ['backend/mmorpg-server.cjs'], {
    env: {
      ...process.env, HOST: '127.0.0.1', PORT: String(port), DATABASE_URL: process.env.GBQ_TEST_DATABASE_URL,
      GBQ_TOKEN_SECRET: 'lobby-integration-secret-'.padEnd(48, 'x'), GBQ_API_WRITE_LIMIT: '1000'
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let logs = '';
  child.stdout.on('data', chunk => { logs += chunk; });
  child.stderr.on('data', chunk => { logs += chunk; });
  const sockets = [];
  const api = async (token, path, body) => {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body)
    });
    return { status: response.status, ...(await response.json()) };
  };
  try {
    let ready = false;
    for (let i = 0; i < 60 && !ready; i++) {
      if (child.exitCode !== null) throw new Error('MMO server exited: ' + logs);
      try { ready = (await fetch(base + '/health')).ok; } catch {}
      if (!ready) await new Promise(resolve => setTimeout(resolve, 250));
    }
    assert.equal(ready, true, 'MMO server did not become healthy: ' + logs);
    const realms = await api(null, '/api/realms');
    const realmId = (realms.realms.find(realm => realm.status === 'online') || realms.realms[0]).id;
    const tag = crypto.randomBytes(3).toString('hex');
    const players = [];
    for (let i = 0; i < 5; i++) {
      const account = await api(null, '/api/register', { username: 'lb' + tag + i, password: 'lobby-password-' + i });
      const created = await api(account.token, '/api/characters', { name: 'Lb' + tag + 'abcde'[i], class: 'warrior', realmId });
      assert.ok(created.character, JSON.stringify(created));
      players.push({ token: account.token, id: created.character.id, name: created.character.name });
    }
    const [a, b, c, d, e] = players;

    // B watches the lobby over the realm socket
    const events = [];
    await new Promise((resolve, reject) => {
      const socket = new WebSocket(base.replace('http', 'ws') + '/ws'); sockets.push(socket);
      let sequence = 0; const send = (type, payload) => socket.send(JSON.stringify({ type, sequence: ++sequence, payload }));
      socket.on('message', raw => {
        const message = JSON.parse(raw);
        if (message.type === 'hello') send('authenticate', { token: b.token });
        if (message.type === 'authenticated') send('character.select', { characterId: b.id });
        if (message.type === 'zone.snapshot') resolve();
        if (message.type.startsWith('lobby.')) events.push(message.type);
      });
      socket.on('error', reject);
      setTimeout(() => reject(new Error('socket did not reach the zone')), 8000).unref();
    });

    const catalog = await api(null, '/api/lobbies/activities');
    assert.ok(catalog.dungeons.some(dungeon => dungeon.id === 'map-instance-01'));

    // dungeon: code join, invite by name, roles, ready checks, launch into a dungeon match group
    let result = await api(a.token, `/api/characters/${a.id}/lobby`, { kind: 'dungeon', activityId: 'map-instance-01', role: 'tank', title: 'Catacomb run' });
    assert.equal(result.status, 201, JSON.stringify(result));
    const dungeon = result.lobby;
    assert.equal((await api(a.token, `/api/characters/${a.id}/lobby`, { kind: 'raid', activityId: 'core' })).error, 'already_in_lobby');
    result = await api(b.token, '/api/lobbies/join', { characterId: b.id, code: dungeon.joinCode.toLowerCase() });
    assert.equal(result.lobby.members.find(m => m.characterId === b.id).role, 'healer');
    assert.equal((await api(a.token, `/api/lobbies/${dungeon.id}/invites`, { characterId: a.id, inviteeName: c.name.toLowerCase() })).status, 201);
    const inbox = await api(c.token, `/api/characters/${c.id}/lobby`);
    assert.equal(inbox.invites.length, 1);
    assert.equal((await api(c.token, `/api/lobby-invites/${inbox.invites[0].id}/accept`, { characterId: c.id })).lobby.members.length, 3);
    assert.equal((await api(b.token, `/api/lobbies/${dungeon.id}/messages`, { characterId: b.id, text: 'ready when you are' })).status, 201);
    result = await api(a.token, `/api/lobbies/${dungeon.id}/launch`, { characterId: a.id });
    assert.equal(result.error, 'lobby_not_ready');
    for (const p of [b, c]) await api(p.token, `/api/lobbies/${dungeon.id}/ready`, { characterId: p.id, ready: true });
    result = await api(a.token, `/api/lobbies/${dungeon.id}/launch`, { characterId: a.id });
    assert.equal(result.status, 200, JSON.stringify(result));
    assert.equal(result.lobby.launch.type, 'dungeon_group');
    const group = await api(b.token, `/api/dungeons/groups/${result.lobby.launch.groupId}`);
    assert.equal(group.group.members.length, 3);
    assert.equal((await api(a.token, `/api/dungeons/groups/${result.lobby.launch.groupId}/start`, {})).group.status, 'started');
    await new Promise(resolve => setTimeout(resolve, 300));
    for (const type of ['lobby.updated', 'lobby.message', 'lobby.launched']) assert.ok(events.includes(type), 'live event missing: ' + type);

    // PvP arena: automatic even teams, launch into an active match
    result = await api(d.token, `/api/characters/${d.id}/lobby`, { kind: 'pvp', activityId: 'arena_2v2' });
    const arena = result.lobby;
    for (const p of [e, a, b]) result = await api(p.token, '/api/lobbies/join', { characterId: p.id, code: arena.joinCode });
    assert.deepEqual(result.lobby.members.map(m => m.team).sort(), ['a', 'a', 'b', 'b']);
    // C's dungeon lobby already launched, which frees C to join another lobby; this one is full though
    assert.equal((await api(c.token, '/api/lobbies/join', { characterId: c.id, code: arena.joinCode })).error, 'lobby_full');
    for (const p of [e, a, b]) await api(p.token, `/api/lobbies/${arena.id}/ready`, { characterId: p.id, ready: true });
    result = await api(d.token, `/api/lobbies/${arena.id}/launch`, { characterId: d.id });
    assert.equal(result.lobby.launch.type, 'pvp_match', JSON.stringify(result));
    assert.equal((await api(d.token, `/api/characters/${d.id}/pvp-matches`)).matches[0].status, 'active');

    // raid: leader leaves and hands over, launch into a raid group
    result = await api(c.token, `/api/characters/${c.id}/lobby`, { kind: 'raid', activityId: 'wow_rd_shadowbane_citadel', maxPlayers: 20, difficulty: 'heroic' });
    const raid = result.lobby;
    await api(e.token, `/api/lobbies/${arena.id}/leave`, { characterId: e.id });
    await api(e.token, '/api/lobbies/join', { characterId: e.id, code: raid.joinCode, role: 'support' });
    assert.equal((await api(c.token, `/api/lobbies/${raid.id}/leave`, { characterId: c.id })).newLeader, e.id);
    await api(c.token, '/api/lobbies/join', { characterId: c.id, code: raid.joinCode });
    await api(c.token, `/api/lobbies/${raid.id}/ready`, { characterId: c.id, ready: true });
    result = await api(e.token, `/api/lobbies/${raid.id}/launch`, { characterId: e.id });
    assert.equal(result.lobby.launch.type, 'raid_group', JSON.stringify(result));
    const raidGroup = await api(e.token, `/api/characters/${e.id}/raid-group`);
    assert.equal(raidGroup.raid.raidSize, 20);
    assert.equal(raidGroup.raid.leaderCharacterId, e.id);

    // world event and custom group, kick and close, ownership checks
    await api(a.token, `/api/lobbies/${arena.id}/leave`, { characterId: a.id });
    await api(b.token, `/api/lobbies/${arena.id}/leave`, { characterId: b.id });
    result = await api(a.token, `/api/characters/${a.id}/lobby`, { kind: 'event', activityId: 'lantern-watch', maxPlayers: 12 });
    const event = result.lobby;
    await api(b.token, '/api/lobbies/join', { characterId: b.id, code: event.joinCode });
    assert.equal((await api(a.token, `/api/lobbies/${event.id}/kick`, { characterId: a.id, targetCharacterId: b.id })).lobby.members.length, 1);
    assert.equal((await api(b.token, `/api/lobbies/${event.id}/leave`, { characterId: a.id })).error, 'character_not_found');
    await api(b.token, '/api/lobbies/join', { characterId: b.id, code: event.joinCode });
    await api(b.token, `/api/lobbies/${event.id}/ready`, { characterId: b.id, ready: true });
    assert.equal((await api(a.token, `/api/lobbies/${event.id}/launch`, { characterId: a.id })).lobby.launch.type, 'world_event');
    await api(d.token, `/api/lobbies/${arena.id}/leave`, { characterId: d.id });
    result = await api(d.token, `/api/characters/${d.id}/lobby`, { kind: 'custom', title: 'Fishing club', maxPlayers: 4 });
    assert.equal(result.status, 201, JSON.stringify(result));
    assert.equal((await api(d.token, `/api/lobbies/${result.lobby.id}/close`, { characterId: d.id })).closed, true);
    assert.equal((await api(d.token, `/api/characters/${d.id}/lobby`)).lobby, null);
  } finally {
    for (const socket of sockets) socket.close();
    child.kill('SIGTERM');
    await new Promise(resolve => {
      if (child.exitCode !== null) return resolve();
      child.once('exit', resolve);
      setTimeout(() => { child.kill('SIGKILL'); resolve(); }, 5000).unref();
    });
  }
});
