'use strict';
// Shared multiplayer lobby for dungeons, raids, PvP, world events and custom groups.
// Players gather, pick roles (and PvP teams), ready up and chat; the leader launches the lobby into the
// existing system for that activity (dungeon match group, raid group or PvP match).
const crypto = require('node:crypto');
const {
  KINDS, LOBBY_IDLE_HOURS, INVITE_SECONDS, LobbyRuleError,
  resolveLobbySettings, assignTeam, defaultRole, validateRoleChange, launchProblem,
  makeJoinCode, normalizeJoinCode, cleanChatText, activityCatalog
} = require('./mmorpg-lobby-rules.cjs');

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME = /^[A-Za-z0-9 _'-]{2,24}$/;
const ACTIONS = new Set(['leave', 'ready', 'role', 'kick', 'leader', 'messages', 'launch', 'close', 'invites']);

// A handled outcome: rolls the transaction back (status >= 400) and answers the request.
class Reply { constructor(status, body) { this.status = status; this.body = body; } }
const fail = (status, error, detail = {}) => new Reply(status, { error, ...detail });

async function closeIdleLobbies(db) {
  await db.query(`UPDATE lobbies SET status='closed',closed_at=now(),updated_at=now()
    WHERE status='open' AND updated_at<now()-($1 * interval '1 hour')`, [LOBBY_IDLE_HOURS]);
  await db.query("UPDATE lobby_invites SET status='expired' WHERE status='pending' AND expires_at<=now()");
}

function lobbyFromRow(row) {
  return {
    id: row.id, realmId: row.realm_id, kind: row.kind, activityId: row.activity_id, title: row.title,
    leaderCharacterId: row.leader_character_id, maxPlayers: Number(row.max_players), minLevel: Number(row.min_level),
    difficulty: row.difficulty, joinCode: row.join_code, status: row.status, launch: row.launch_ref || null,
    createdAt: row.created_at, updatedAt: row.updated_at, launchedAt: row.launched_at
  };
}
const LOBBY_COLS = 'id,realm_id,kind,activity_id,title,leader_character_id,max_players,min_level,difficulty,join_code,status,launch_ref,created_at,updated_at,launched_at';

async function readMembers(db, lobbyId, lock = false) {
  const result = await db.query(`SELECT m.character_id,c.name,c.level,c.class,m.role,m.team,m.ready,m.joined_at
    FROM lobby_members m JOIN characters c ON c.id=m.character_id
    WHERE m.lobby_id=$1 ORDER BY m.joined_at,m.character_id${lock ? ' FOR UPDATE OF m' : ''}`, [lobbyId]);
  return result.rows.map(row => ({
    characterId: row.character_id, name: row.name, level: Number(row.level), class: row.class,
    role: row.role, team: row.team, ready: row.ready, joinedAt: row.joined_at
  }));
}

async function readLobbyView(db, lobbyId) {
  const result = await db.query(`SELECT ${LOBBY_COLS} FROM lobbies WHERE id=$1`, [lobbyId]);
  if (!result.rowCount) return null;
  const lobby = lobbyFromRow(result.rows[0]);
  lobby.members = (await readMembers(db, lobbyId)).map(m => ({ ...m, isLeader: m.characterId === lobby.leaderCharacterId }));
  const messages = await db.query(`SELECT msg.id,msg.character_id,c.name,msg.body,msg.created_at FROM lobby_messages msg
    LEFT JOIN characters c ON c.id=msg.character_id WHERE msg.lobby_id=$1 ORDER BY msg.id DESC LIMIT 30`, [lobbyId]);
  lobby.messages = messages.rows.reverse().map(messageView);
  return lobby;
}
const messageView = row => ({ id: Number(row.id), characterId: row.character_id, name: row.name || null, body: row.body, createdAt: row.created_at });

async function ownedCharacter(db, characterId, accountId, lock = false) {
  if (!UUID.test(String(characterId || ''))) return null;
  const result = await db.query(`SELECT id,realm_id,level,name FROM characters WHERE id=$1 AND account_id=$2${lock ? ' FOR UPDATE' : ''}`, [characterId, accountId]);
  return result.rows[0] || null;
}

// A character can only be in one lobby: drop memberships of launched or closed lobbies, then refuse if still in an open one.
async function prepareToJoin(tx, characterId) {
  await tx.query("DELETE FROM lobby_members WHERE character_id=$1 AND lobby_id IN (SELECT id FROM lobbies WHERE status<>'open')", [characterId]);
  const current = await tx.query('SELECT lobby_id FROM lobby_members WHERE character_id=$1', [characterId]);
  return current.rowCount ? current.rows[0].lobby_id : null;
}

async function insertMember(tx, lobby, character, requestedRole) {
  if (lobby.status !== 'open') return fail(409, 'lobby_not_open', { status: lobby.status });
  if (lobby.realmId !== character.realm_id) return fail(409, 'cross_realm_lobby');
  if (Number(character.level) < lobby.minLevel) return fail(409, 'below_lobby_min_level', { minLevel: lobby.minLevel, characterLevel: Number(character.level) });
  const members = await readMembers(tx, lobby.id, true);
  if (members.length >= lobby.maxPlayers) return fail(409, 'lobby_full');
  const role = defaultRole(lobby.kind, members, requestedRole);
  const team = KINDS[lobby.kind].teams ? assignTeam(members, lobby.maxPlayers) : null;
  if (KINDS[lobby.kind].teams && !team) return fail(409, 'lobby_full');
  await tx.query('INSERT INTO lobby_members(lobby_id,character_id,role,team) VALUES($1,$2,$3,$4)', [lobby.id, character.id, role, team]);
  await tx.query('UPDATE lobbies SET updated_at=now() WHERE id=$1', [lobby.id]);
  return null;
}

async function lockLobby(tx, lobbyId) {
  const result = await tx.query(`SELECT ${LOBBY_COLS} FROM lobbies WHERE id=$1 FOR UPDATE`, [lobbyId]);
  return result.rowCount ? lobbyFromRow(result.rows[0]) : null;
}

// ------------------------------------------------------------------ launching into each activity's system
async function launchDungeon(tx, lobby, members) {
  const ids = members.map(m => m.characterId);
  await tx.query("UPDATE dungeon_queue_entries SET status='expired' WHERE character_id=ANY($1::uuid[]) AND status='queued' AND expires_at<=now()", [ids]);
  const busy = await tx.query("SELECT character_id FROM dungeon_queue_entries WHERE character_id=ANY($1::uuid[]) AND status IN ('queued','matched') LIMIT 1", [ids]);
  if (busy.rowCount) return fail(409, 'member_busy', { characterId: busy.rows[0].character_id, activity: 'dungeon_queue' });
  const groupId = crypto.randomUUID();
  const group = await tx.query('INSERT INTO dungeon_match_groups(id,realm_id,dungeon_id) VALUES($1,$2,$3) RETURNING instance_id', [groupId, lobby.realmId, lobby.activityId]);
  for (const member of members) {
    const entry = await tx.query(`INSERT INTO dungeon_queue_entries(character_id,account_id,realm_id,dungeon_id,role,character_level,status,group_id,matched_at)
      SELECT c.id,c.account_id,$2,$3,$4,c.level,'matched',$5,now() FROM characters c WHERE c.id=$1 RETURNING id`,
      [member.characterId, lobby.realmId, lobby.activityId, member.role, groupId]);
    await tx.query('INSERT INTO dungeon_match_members(group_id,queue_entry_id,character_id,role) VALUES($1,$2,$3,$4)', [groupId, entry.rows[0].id, member.characterId, member.role]);
  }
  return { type: 'dungeon_group', groupId, instanceId: group.rows[0].instance_id, dungeonId: lobby.activityId };
}

async function launchRaid(tx, lobby, members) {
  const ids = members.map(m => m.characterId);
  const busy = await tx.query('SELECT character_id FROM raid_group_members WHERE character_id=ANY($1::uuid[]) LIMIT 1', [ids]);
  if (busy.rowCount) return fail(409, 'member_busy', { characterId: busy.rows[0].character_id, activity: 'raid_group' });
  const raidGroupId = crypto.randomUUID();
  const name = (lobby.title || lobby.activityId).replace(/[^A-Za-z0-9 _-]/g, '').slice(0, 40);
  await tx.query('INSERT INTO raid_groups(id,realm_id,leader_character_id,name,raid_size) VALUES($1,$2,$3,$4,$5)', [raidGroupId, lobby.realmId, lobby.leaderCharacterId, name, lobby.maxPlayers]);
  for (const member of members) await tx.query('INSERT INTO raid_group_members(raid_group_id,character_id,role) VALUES($1,$2,$3)', [raidGroupId, member.characterId, member.role]);
  return { type: 'raid_group', raidGroupId, raidId: lobby.activityId, difficulty: lobby.difficulty };
}

async function launchPvp(tx, lobby, members) {
  const ids = members.map(m => m.characterId);
  await tx.query("UPDATE pvp_matches SET status='cancelled',ended_at=now() WHERE status='queued' AND created_at<=now()-interval '2 minutes'");
  const busy = await tx.query("SELECT id FROM pvp_matches WHERE status IN ('queued','active') AND (team_a ?| $1::text[] OR team_b ?| $1::text[]) LIMIT 1", [ids]);
  if (busy.rowCount) return fail(409, 'member_busy', { activity: 'pvp_match', matchId: busy.rows[0].id });
  const matchId = crypto.randomUUID();
  const teamA = members.filter(m => m.team === 'a').map(m => m.characterId), teamB = members.filter(m => m.team === 'b').map(m => m.characterId);
  await tx.query("INSERT INTO pvp_matches(id,realm_id,mode,status,team_a,team_b,started_at) VALUES($1,$2,$3,'active',$4::jsonb,$5::jsonb,now())",
    [matchId, lobby.realmId, lobby.activityId, JSON.stringify(teamA), JSON.stringify(teamB)]);
  return { type: 'pvp_match', matchId, mode: lobby.activityId, teamA, teamB };
}

async function launchLobby(tx, lobby, members) {
  if (lobby.kind === 'dungeon') return launchDungeon(tx, lobby, members);
  if (lobby.kind === 'raid') return launchRaid(tx, lobby, members);
  if (lobby.kind === 'pvp') return launchPvp(tx, lobby, members);
  return { type: KINDS[lobby.kind].launches, activityId: lobby.activityId, difficulty: lobby.difficulty };
}

// ------------------------------------------------------------------ request handler
async function handleLobbyRequest({ req, res, url, pool, accountFor, readBody, json, notify = () => {} }) {
  const path = url.pathname;
  const catalogRoute = path === '/api/lobbies/activities';
  const characterRoute = path.match(/^\/api\/characters\/([0-9a-f-]{36})\/lobby$/i);
  const joinRoute = path === '/api/lobbies/join';
  const inviteRoute = path.match(/^\/api\/lobby-invites\/([0-9a-f-]{36})\/(accept|decline)$/i);
  const actionRoute = path.match(/^\/api\/lobbies\/([0-9a-f-]{36})\/([a-z]+)$/i);
  if (!catalogRoute && !characterRoute && !joinRoute && !inviteRoute && !(actionRoute && ACTIONS.has(actionRoute[2].toLowerCase()))) return false;

  if (catalogRoute) {
    if (req.method !== 'GET') { json(res, 405, { error: 'method_not_allowed' }); return true; }
    const dungeons = await pool.query('SELECT id,name,min_level AS "minLevel",max_level AS "maxLevel" FROM dungeon_catalog WHERE enabled=true ORDER BY min_level,id');
    json(res, 200, activityCatalog(dungeons.rows));
    return true;
  }

  const account = await accountFor(req);
  if (!account) { json(res, 401, { error: 'unauthorized' }); return true; }
  const events = [];
  const emit = (type, characterIds, payload) => events.push([type, characterIds, payload]);
  const flush = () => { for (const event of events) { try { notify(...event); } catch (error) { console.error('Lobby notify failed:', error.message); } } };

  // runs `work` in a transaction; a Reply with status >= 400 (or a rule error) rolls back
  async function transact(work) {
    const tx = await pool.connect();
    try {
      await tx.query('BEGIN');
      let outcome;
      try { outcome = await work(tx); }
      catch (error) {
        if (error instanceof LobbyRuleError) outcome = fail(400, error.code, error.detail);
        else if (error && error.code === '23505') outcome = fail(409, 'lobby_conflict_retry');
        else throw error;
      }
      if (outcome.status >= 400) { await tx.query('ROLLBACK'); events.length = 0; }
      else await tx.query('COMMIT');
      json(res, outcome.status, outcome.body);
      if (outcome.status < 400) flush();
      return true;
    } catch (error) { await tx.query('ROLLBACK').catch(() => {}); throw error; }
    finally { tx.release(); }
  }

  if (characterRoute && req.method === 'GET') {
    const characterId = characterRoute[1];
    const character = await ownedCharacter(pool, characterId, account.id);
    if (!character) { json(res, 404, { error: 'character_not_found' }); return true; }
    await closeIdleLobbies(pool);
    const membership = await pool.query('SELECT m.lobby_id,l.status FROM lobby_members m JOIN lobbies l ON l.id=m.lobby_id WHERE m.character_id=$1', [characterId]);
    let lobby = null;
    if (membership.rowCount && membership.rows[0].status === 'closed') {
      await pool.query('DELETE FROM lobby_members WHERE character_id=$1 AND lobby_id=$2', [characterId, membership.rows[0].lobby_id]);
    } else if (membership.rowCount) lobby = await readLobbyView(pool, membership.rows[0].lobby_id);
    const invites = await pool.query(`SELECT i.id,i.lobby_id,i.expires_at,l.kind,l.activity_id,l.title,c.name AS inviter_name,
      (SELECT count(*)::int FROM lobby_members m WHERE m.lobby_id=l.id) AS members,l.max_players
      FROM lobby_invites i JOIN lobbies l ON l.id=i.lobby_id JOIN characters c ON c.id=i.inviter_character_id
      WHERE i.invitee_character_id=$1 AND i.status='pending' AND i.expires_at>now() AND l.status='open'
      ORDER BY i.created_at DESC LIMIT 20`, [characterId]);
    json(res, 200, { lobby, invites: invites.rows.map(row => ({
      id: row.id, lobbyId: row.lobby_id, kind: row.kind, activityId: row.activity_id, title: row.title,
      inviterName: row.inviter_name, members: row.members, maxPlayers: Number(row.max_players), expiresAt: row.expires_at
    })) });
    return true;
  }

  if (characterRoute && req.method === 'POST') {
    const characterId = characterRoute[1], body = await readBody(req);
    let settings;
    try { settings = resolveLobbySettings(body); }
    catch (error) { if (error instanceof LobbyRuleError) { json(res, 400, { error: error.code }); return true; } throw error; }
    return transact(async tx => {
      const character = await ownedCharacter(tx, characterId, account.id, true);
      if (!character) return fail(404, 'character_not_found');
      if (Number(character.level) < settings.minLevel) return fail(409, 'below_lobby_min_level', { minLevel: settings.minLevel, characterLevel: Number(character.level) });
      if (settings.kind === 'dungeon') {
        const dungeon = await tx.query('SELECT 1 FROM dungeon_catalog WHERE id=$1 AND enabled=true', [settings.activityId]);
        if (!dungeon.rowCount) return fail(404, 'dungeon_not_found');
      }
      await closeIdleLobbies(tx);
      const current = await prepareToJoin(tx, characterId);
      if (current) return fail(409, 'already_in_lobby', { lobbyId: current });
      const id = crypto.randomUUID();
      let inserted = false;
      for (let attempt = 0; attempt < 5 && !inserted; attempt++) {
        await tx.query('SAVEPOINT lobby_code');
        try {
          await tx.query(`INSERT INTO lobbies(id,realm_id,kind,activity_id,title,leader_character_id,max_players,min_level,difficulty,join_code)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
          [id, character.realm_id, settings.kind, settings.activityId, settings.title, characterId, settings.maxPlayers, settings.minLevel, settings.difficulty, makeJoinCode()]);
          inserted = true;
        } catch (error) {
          if (error.code !== '23505') throw error;
          await tx.query('ROLLBACK TO SAVEPOINT lobby_code');
        }
      }
      if (!inserted) return fail(503, 'lobby_code_unavailable');
      await tx.query('INSERT INTO lobby_members(lobby_id,character_id,role,team,ready) VALUES($1,$2,$3,$4,true)',
        [id, characterId, settings.role, KINDS[settings.kind].teams ? 'a' : null]);
      return new Reply(201, { lobby: await readLobbyView(tx, id) });
    });
  }

  if (joinRoute && req.method === 'POST') {
    const body = await readBody(req);
    let code;
    try { code = normalizeJoinCode(body.code); }
    catch (error) { json(res, 400, { error: error.code }); return true; }
    return transact(async tx => {
      const character = await ownedCharacter(tx, body.characterId, account.id, true);
      if (!character) return fail(404, 'character_not_found');
      await closeIdleLobbies(tx);
      const current = await prepareToJoin(tx, character.id);
      if (current) return fail(409, 'already_in_lobby', { lobbyId: current });
      const found = await tx.query("SELECT id FROM lobbies WHERE join_code=$1 AND status='open' AND realm_id=$2", [code, character.realm_id]);
      if (!found.rowCount) return fail(404, 'lobby_not_found');
      const lobby = await lockLobby(tx, found.rows[0].id);
      const refused = await insertMember(tx, lobby, character, body.role);
      if (refused) return refused;
      const view = await readLobbyView(tx, lobby.id);
      emit('lobby.updated', view.members.map(m => m.characterId), { lobbyId: lobby.id, reason: 'joined', characterId: character.id });
      return new Reply(200, { lobby: view });
    });
  }

  if (inviteRoute && req.method === 'POST') {
    const inviteId = inviteRoute[1], action = inviteRoute[2].toLowerCase(), body = await readBody(req);
    return transact(async tx => {
      const character = await ownedCharacter(tx, body.characterId, account.id, true);
      if (!character) return fail(404, 'character_not_found');
      const invite = await tx.query('SELECT id,lobby_id,inviter_character_id,invitee_character_id,status,expires_at FROM lobby_invites WHERE id=$1 FOR UPDATE', [inviteId]);
      if (!invite.rowCount || invite.rows[0].invitee_character_id !== character.id) return fail(404, 'invite_not_found');
      const row = invite.rows[0];
      if (row.status !== 'pending') return fail(409, 'invite_not_pending');
      if (action === 'decline') {
        await tx.query("UPDATE lobby_invites SET status='declined' WHERE id=$1", [inviteId]);
        emit('lobby.invite_declined', [row.inviter_character_id], { lobbyId: row.lobby_id, characterId: character.id, name: character.name });
        return new Reply(200, { declined: true });
      }
      if (new Date(row.expires_at).getTime() <= Date.now()) {
        await tx.query("UPDATE lobby_invites SET status='expired' WHERE id=$1", [inviteId]);
        return new Reply(410, { error: 'invite_expired' });
      }
      const current = await prepareToJoin(tx, character.id);
      if (current) return fail(409, 'already_in_lobby', { lobbyId: current });
      const lobby = await lockLobby(tx, row.lobby_id);
      if (!lobby) return fail(404, 'lobby_not_found');
      const refused = await insertMember(tx, lobby, character, body.role);
      if (refused) return refused;
      await tx.query("UPDATE lobby_invites SET status='accepted' WHERE id=$1", [inviteId]);
      const view = await readLobbyView(tx, lobby.id);
      emit('lobby.updated', view.members.map(m => m.characterId), { lobbyId: lobby.id, reason: 'joined', characterId: character.id });
      return new Reply(200, { lobby: view });
    });
  }

  if (actionRoute && req.method === 'POST') {
    const lobbyId = actionRoute[1], action = actionRoute[2].toLowerCase(), body = await readBody(req);
    return transact(async tx => {
      const actor = await ownedCharacter(tx, body.characterId, account.id);
      if (!actor) return fail(404, 'character_not_found');
      const lobby = await lockLobby(tx, lobbyId);
      if (!lobby) return fail(404, 'lobby_not_found');
      const members = await readMembers(tx, lobbyId, true);
      const me = members.find(m => m.characterId === actor.id);
      if (!me) return fail(403, 'not_lobby_member');
      const isLeader = lobby.leaderCharacterId === actor.id;
      const everyone = members.map(m => m.characterId);
      const touch = () => tx.query('UPDATE lobbies SET updated_at=now() WHERE id=$1', [lobbyId]);

      if (action === 'leave') {
        await tx.query('DELETE FROM lobby_members WHERE lobby_id=$1 AND character_id=$2', [lobbyId, actor.id]);
        const remaining = members.filter(m => m.characterId !== actor.id);
        let newLeader = null, closed = false;
        if (!remaining.length) {
          if (lobby.status === 'open') await tx.query("UPDATE lobbies SET status='closed',closed_at=now(),updated_at=now() WHERE id=$1", [lobbyId]);
          closed = true;
        } else if (isLeader) {
          newLeader = remaining[0].characterId;
          await tx.query('UPDATE lobbies SET leader_character_id=$1,updated_at=now() WHERE id=$2', [newLeader, lobbyId]);
          await tx.query('UPDATE lobby_members SET ready=true WHERE lobby_id=$1 AND character_id=$2', [lobbyId, newLeader]);
        } else await touch();
        emit('lobby.updated', remaining.map(m => m.characterId), { lobbyId, reason: 'left', characterId: actor.id, newLeader });
        return new Reply(200, { left: true, lobbyClosed: closed, newLeader });
      }

      if (action === 'messages') {
        const text = cleanChatText(body.text);
        const recent = await tx.query("SELECT 1 FROM lobby_messages WHERE lobby_id=$1 AND character_id=$2 AND created_at>now()-interval '1 second'", [lobbyId, actor.id]);
        if (recent.rowCount) return fail(429, 'lobby_chat_rate_limited');
        const inserted = await tx.query('INSERT INTO lobby_messages(lobby_id,character_id,body) VALUES($1,$2,$3) RETURNING id,character_id,body,created_at', [lobbyId, actor.id, text]);
        const message = messageView({ ...inserted.rows[0], name: me.name });
        emit('lobby.message', everyone, { lobbyId, message });
        return new Reply(201, { message });
      }

      if (lobby.status !== 'open') return fail(409, 'lobby_not_open', { status: lobby.status });

      if (action === 'ready') {
        if (typeof body.ready !== 'boolean') return fail(400, 'invalid_ready_state');
        await tx.query('UPDATE lobby_members SET ready=$1 WHERE lobby_id=$2 AND character_id=$3', [body.ready, lobbyId, actor.id]);
        await touch();
        emit('lobby.updated', everyone, { lobbyId, reason: 'ready', characterId: actor.id, ready: body.ready });
        return new Reply(200, { lobby: await readLobbyView(tx, lobbyId) });
      }

      if (action === 'role') {
        const target = body.targetCharacterId && body.targetCharacterId !== actor.id ? String(body.targetCharacterId) : actor.id;
        if (target !== actor.id && !isLeader) return fail(403, 'lobby_leader_required');
        if (!members.some(m => m.characterId === target)) return fail(404, 'lobby_member_not_found');
        const change = validateRoleChange(lobby, members, target, body.role, body.team);
        await tx.query(`UPDATE lobby_members SET role=COALESCE($1,role),team=COALESCE($2,team),
          ready=(character_id=$5) WHERE lobby_id=$3 AND character_id=$4`,
        [change.role, change.team, lobbyId, target, lobby.leaderCharacterId]);
        await touch();
        emit('lobby.updated', everyone, { lobbyId, reason: 'role', characterId: target });
        return new Reply(200, { lobby: await readLobbyView(tx, lobbyId) });
      }

      if (action === 'invites') {
        const inviteeName = String(body.inviteeName || '').trim();
        if (!NAME.test(inviteeName)) return fail(400, 'invalid_invitee_name');
        if (members.length >= lobby.maxPlayers) return fail(409, 'lobby_full');
        const invitee = await tx.query('SELECT id,name FROM characters WHERE lower(name)=lower($1) AND realm_id=$2', [inviteeName, lobby.realmId]);
        if (!invitee.rowCount) return fail(404, 'invitee_not_found');
        const inviteeId = invitee.rows[0].id;
        if (members.some(m => m.characterId === inviteeId)) return fail(409, 'invitee_already_in_lobby');
        const blocked = await tx.query("SELECT 1 FROM player_friends WHERE status='blocked' AND ((character_id=$1 AND friend_character_id=$2) OR (character_id=$2 AND friend_character_id=$1))", [actor.id, inviteeId]);
        if (blocked.rowCount) return fail(403, 'lobby_invite_blocked');
        await tx.query("UPDATE lobby_invites SET status='expired' WHERE lobby_id=$1 AND invitee_character_id=$2 AND status='pending' AND expires_at<=now()", [lobbyId, inviteeId]);
        const pending = await tx.query("SELECT 1 FROM lobby_invites WHERE lobby_id=$1 AND invitee_character_id=$2 AND status='pending'", [lobbyId, inviteeId]);
        if (pending.rowCount) return fail(409, 'invite_already_pending');
        const inviteId = crypto.randomUUID();
        await tx.query("INSERT INTO lobby_invites(id,lobby_id,inviter_character_id,invitee_character_id,expires_at) VALUES($1,$2,$3,$4,now()+($5 * interval '1 second'))",
          [inviteId, lobbyId, actor.id, inviteeId, INVITE_SECONDS]);
        emit('lobby.invite', [inviteeId], { inviteId, lobbyId, kind: lobby.kind, activityId: lobby.activityId, title: lobby.title, inviterName: me.name });
        return new Reply(201, { invite: { id: inviteId, lobbyId, inviteeCharacterId: inviteeId, inviteeName: invitee.rows[0].name, expiresInSeconds: INVITE_SECONDS } });
      }

      // everything below is leader-only
      if (!isLeader) return fail(403, 'lobby_leader_required');

      if (action === 'kick' || action === 'leader') {
        const target = String(body.targetCharacterId || '');
        if (target === actor.id) return fail(400, 'cannot_target_self');
        if (!members.some(m => m.characterId === target)) return fail(404, 'lobby_member_not_found');
        if (action === 'kick') {
          await tx.query('DELETE FROM lobby_members WHERE lobby_id=$1 AND character_id=$2', [lobbyId, target]);
          await touch();
          emit('lobby.kicked', [target], { lobbyId });
          emit('lobby.updated', everyone.filter(id => id !== target), { lobbyId, reason: 'kicked', characterId: target });
        } else {
          await tx.query('UPDATE lobbies SET leader_character_id=$1,updated_at=now() WHERE id=$2', [target, lobbyId]);
          await tx.query('UPDATE lobby_members SET ready=true WHERE lobby_id=$1 AND character_id=$2', [lobbyId, target]);
          emit('lobby.updated', everyone, { lobbyId, reason: 'leader', characterId: target });
        }
        return new Reply(200, { lobby: await readLobbyView(tx, lobbyId) });
      }

      if (action === 'close') {
        await tx.query("UPDATE lobbies SET status='closed',closed_at=now(),updated_at=now() WHERE id=$1", [lobbyId]);
        await tx.query("UPDATE lobby_invites SET status='expired' WHERE lobby_id=$1 AND status='pending'", [lobbyId]);
        await tx.query('DELETE FROM lobby_members WHERE lobby_id=$1', [lobbyId]);
        emit('lobby.closed', everyone, { lobbyId });
        return new Reply(200, { closed: true });
      }

      if (action === 'launch') {
        let extra = {};
        if (lobby.kind === 'dungeon') {
          const dungeon = await tx.query('SELECT id,name,min_level,max_level FROM dungeon_catalog WHERE id=$1 AND enabled=true', [lobby.activityId]);
          if (dungeon.rowCount) extra.dungeon = { id: dungeon.rows[0].id, name: dungeon.rows[0].name, minLevel: dungeon.rows[0].min_level, maxLevel: dungeon.rows[0].max_level };
        }
        const problem = launchProblem(lobby, members, extra);
        if (problem) return fail(409, problem.error, problem);
        const launch = await launchLobby(tx, lobby, members);
        if (launch instanceof Reply) return launch;
        await tx.query("UPDATE lobbies SET status='launched',launch_ref=$1::jsonb,launched_at=now(),updated_at=now() WHERE id=$2", [JSON.stringify(launch), lobbyId]);
        await tx.query("UPDATE lobby_invites SET status='expired' WHERE lobby_id=$1 AND status='pending'", [lobbyId]);
        emit('lobby.launched', everyone, { lobbyId, kind: lobby.kind, launch });
        return new Reply(200, { lobby: await readLobbyView(tx, lobbyId) });
      }
      return fail(405, 'method_not_allowed');
    });
  }

  json(res, 405, { error: 'method_not_allowed' });
  return true;
}

module.exports = { handleLobbyRequest };
