import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const rules = require('../backend/mmorpg-lobby-rules.cjs');
const { resolveLobbySettings, assignTeam, defaultRole, validateRoleChange, launchProblem, makeJoinCode, normalizeJoinCode, cleanChatText, activityCatalog, LobbyRuleError } = rules;

const errorCode = fn => { try { fn(); } catch (error) { assert.ok(error instanceof LobbyRuleError); return error.code; } return null; };
const member = (id, extra = {}) => ({ characterId: id, level: 10, role: 'damage', team: null, ready: true, ...extra });

test('lobby settings cover every activity kind with the right capacity', () => {
  assert.equal(resolveLobbySettings({ kind: 'dungeon', activityId: 'map-instance-01' }).maxPlayers, 5);
  assert.equal(resolveLobbySettings({ kind: 'raid', activityId: 'wow_rd_shadowbane_citadel', maxPlayers: 40 }).maxPlayers, 40);
  assert.equal(resolveLobbySettings({ kind: 'pvp', activityId: 'arena_3v3' }).maxPlayers, 6);
  assert.equal(resolveLobbySettings({ kind: 'pvp', activityId: 'duel' }).maxPlayers, 2);
  assert.equal(resolveLobbySettings({ kind: 'event', activityId: 'lantern-watch' }).maxPlayers, 10);
  const custom = resolveLobbySettings({ kind: 'custom', title: '  Fishing   club ', maxPlayers: 4 });
  assert.equal(custom.activityId, 'custom'); assert.equal(custom.title, 'Fishing club'); assert.equal(custom.maxPlayers, 4);
});

test('lobby settings reject bad kinds, modes, sizes, titles and roles', () => {
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'casino' })), 'invalid_lobby_kind');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'pvp', activityId: 'arena_9v9' })), 'invalid_pvp_mode');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'raid', activityId: 'x', maxPlayers: 10 })), 'invalid_lobby_activity');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'raid', activityId: 'core', maxPlayers: 15 })), 'invalid_raid_size');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'event', activityId: 'e', maxPlayers: 41 })), 'invalid_lobby_size');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'custom' })), 'custom_lobby_title_required');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'custom', title: '<script>' })), 'invalid_lobby_title');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'dungeon', activityId: 'map-instance-01', role: 'support' })), 'invalid_lobby_role');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'dungeon', activityId: 'map-instance-01', difficulty: 'nightmare' })), 'invalid_difficulty');
  assert.equal(errorCode(() => resolveLobbySettings({ kind: 'dungeon', activityId: 'map-instance-01', minLevel: 0 })), 'invalid_min_level');
});

test('joining members fill a missing dungeon tank and healer, and PvP teams stay even', () => {
  assert.equal(defaultRole('dungeon', [member('a', { role: 'damage' })]), 'tank');
  assert.equal(defaultRole('dungeon', [member('a', { role: 'tank' })]), 'healer');
  assert.equal(defaultRole('dungeon', [member('a', { role: 'tank' }), member('b', { role: 'healer' })]), 'damage');
  assert.equal(defaultRole('raid', [], 'SUPPORT'), 'support');
  assert.equal(errorCode(() => defaultRole('dungeon', [], 'support')), 'invalid_lobby_role');
  assert.equal(assignTeam([], 4), 'a');
  assert.equal(assignTeam([member('a', { team: 'a' })], 4), 'b');
  assert.equal(assignTeam([member('a', { team: 'a' }), member('b', { team: 'a' })], 4), 'b');
  assert.equal(assignTeam(['a', 'a', 'b', 'b'].map((team, i) => member(String(i), { team })), 4), null);
});

test('role and team changes respect the kind and team capacity', () => {
  const pvp = { kind: 'pvp', maxPlayers: 4 };
  const roster = [member('a', { team: 'a' }), member('b', { team: 'a' }), member('c', { team: 'b' })];
  assert.equal(errorCode(() => validateRoleChange(pvp, roster, 'c', undefined, 'a')), 'lobby_team_full');
  assert.deepEqual(validateRoleChange(pvp, roster, 'a', undefined, 'b'), { role: null, team: 'b' });
  assert.equal(errorCode(() => validateRoleChange({ kind: 'raid', maxPlayers: 10 }, roster, 'a', undefined, 'b')), 'lobby_has_no_teams');
  assert.equal(errorCode(() => validateRoleChange({ kind: 'raid', maxPlayers: 10 }, roster, 'a')), 'nothing_to_change');
});

test('launch checks readiness, levels, dungeon tanks and PvP team sizes', () => {
  const dungeon = { kind: 'dungeon', leaderCharacterId: 'a', maxPlayers: 5, minLevel: 1, activityId: 'map-instance-01' };
  const range = { dungeon: { minLevel: 1, maxLevel: 15 } };
  assert.equal(launchProblem(dungeon, [member('a')], range).error, 'lobby_needs_more_players');
  assert.deepEqual(launchProblem(dungeon, [member('a', { ready: false, role: 'tank' }), member('b', { ready: false })], range).notReady, ['b'], 'the leader never needs to ready up');
  assert.equal(launchProblem(dungeon, [member('a', { role: 'tank' }), member('b', { level: 30 })], range).error, 'dungeon_level_ineligible');
  assert.equal(launchProblem(dungeon, [member('a'), member('b')], range).error, 'dungeon_needs_one_tank');
  assert.equal(launchProblem(dungeon, [member('a', { role: 'tank' }), member('b')], range), null);
  assert.equal(launchProblem({ ...dungeon, minLevel: 20 }, [member('a', { role: 'tank' }), member('b')], range).error, 'member_below_min_level');
  const arena = { kind: 'pvp', leaderCharacterId: 'a', maxPlayers: 4, minLevel: 1, activityId: 'arena_2v2' };
  assert.equal(launchProblem(arena, [member('a', { team: 'a' }), member('b', { team: 'b' })]).error, 'pvp_teams_incomplete');
  assert.equal(launchProblem(arena, ['a', 'a', 'b', 'b'].map((team, i) => member(String(i), { team }))), null);
  const bg = { ...arena, maxPlayers: 20, activityId: 'battleground' };
  assert.equal(launchProblem(bg, ['a', 'a', 'a', 'b', 'b'].map((team, i) => member(String(i), { team }))).error, 'pvp_teams_unbalanced');
  assert.equal(launchProblem(bg, ['a', 'a', 'b', 'b'].map((team, i) => member(String(i), { team }))), null);
});

test('join codes are short, unambiguous and normalised', () => {
  const code = makeJoinCode();
  assert.match(code, /^[A-HJKMNP-Z2-9]{6}$/);
  assert.equal(normalizeJoinCode(' ab-c 23k '), 'ABC23K');
  assert.equal(errorCode(() => normalizeJoinCode('ABC10O')), 'invalid_join_code', '0, 1, O and I are never used');
  assert.equal(errorCode(() => normalizeJoinCode('ABC')), 'invalid_join_code');
});

test('lobby chat text is trimmed, flattened and length-limited', () => {
  assert.equal(cleanChatText('  hi\n\tthere  '), 'hi there');
  assert.equal(errorCode(() => cleanChatText('   ')), 'invalid_lobby_message');
  assert.equal(errorCode(() => cleanChatText('x'.repeat(201))), 'invalid_lobby_message');
});

test('activity catalog lists all five lobby kinds and PvP modes', () => {
  const catalog = activityCatalog([{ id: 'map-instance-01' }]);
  assert.deepEqual(catalog.kinds.map(k => k.id), ['dungeon', 'raid', 'pvp', 'event', 'custom']);
  assert.deepEqual(catalog.pvpModes.map(m => m.id), ['duel', 'arena_2v2', 'arena_3v3', 'battleground']);
  assert.equal(catalog.dungeons.length, 1);
});
