'use strict';
// Rules for the shared multiplayer lobby. Pure functions only (no database), so they are easy to test and reuse.
const crypto = require('node:crypto');

const ALL_ROLES = ['tank', 'healer', 'damage', 'support'];
const DIFFICULTIES = ['story', 'normal', 'heroic', 'mythic'];
const PVP_MODES = {
  duel: { label: 'Duel (1v1)', players: 2 },
  arena_2v2: { label: 'Arena 2v2', players: 4 },
  arena_3v3: { label: 'Arena 3v3', players: 6 },
  battleground: { label: 'Battleground (up to 10v10)', players: 20 }
};
const RAID_SIZES = [10, 20, 40];
const KINDS = {
  dungeon: { label: 'Dungeon', roles: ['tank', 'healer', 'damage'], teams: false, maxPlayers: [5], launches: 'dungeon_group' },
  raid: { label: 'Raid', roles: ALL_ROLES, teams: false, maxPlayers: RAID_SIZES, launches: 'raid_group' },
  pvp: { label: 'PvP', roles: ALL_ROLES, teams: true, maxPlayers: Object.values(PVP_MODES).map(mode => mode.players), launches: 'pvp_match' },
  event: { label: 'World event', roles: ALL_ROLES, teams: false, maxPlayers: [2, 40], launches: 'world_event' },
  custom: { label: 'Custom group', roles: ALL_ROLES, teams: false, maxPlayers: [2, 40], launches: 'custom_group' }
};
const ACTIVITY_PATTERNS = {
  dungeon: /^[a-z0-9-]{1,64}$/,
  raid: /^[a-z0-9_-]{2,48}$/,
  event: /^[a-z0-9_-]{1,64}$/,
  custom: /^[a-z0-9_-]{1,64}$/
};
const TITLE = /^[A-Za-z0-9 _'!.,-]{0,40}$/;
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const LOBBY_IDLE_HOURS = 2;
const INVITE_SECONDS = 300;

class LobbyRuleError extends Error {
  constructor(code, detail = {}) { super(code); this.code = code; this.detail = detail; }
}

function intIn(value, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN;
}

// Validate and normalise a "create lobby" request. Throws LobbyRuleError for bad input.
function resolveLobbySettings(body = {}) {
  const kind = String(body.kind || '').toLowerCase();
  const rules = KINDS[kind];
  if (!rules) throw new LobbyRuleError('invalid_lobby_kind');
  let activityId = String(body.activityId || '').trim().toLowerCase();
  let maxPlayers;
  if (kind === 'pvp') {
    if (!PVP_MODES[activityId]) throw new LobbyRuleError('invalid_pvp_mode');
    maxPlayers = PVP_MODES[activityId].players;
  } else {
    if (!activityId && kind === 'custom') activityId = 'custom';
    if (!ACTIVITY_PATTERNS[kind].test(activityId)) throw new LobbyRuleError('invalid_lobby_activity');
    if (kind === 'dungeon') maxPlayers = 5;
    else if (kind === 'raid') {
      maxPlayers = intIn(body.maxPlayers, 10, 40, 10);
      if (!RAID_SIZES.includes(maxPlayers)) throw new LobbyRuleError('invalid_raid_size');
    } else {
      maxPlayers = intIn(body.maxPlayers, 2, 40, 10);
      if (!Number.isInteger(maxPlayers)) throw new LobbyRuleError('invalid_lobby_size');
    }
  }
  const title = String(body.title || '').trim().replace(/\s+/g, ' ');
  if (!TITLE.test(title)) throw new LobbyRuleError('invalid_lobby_title');
  if (kind === 'custom' && !title) throw new LobbyRuleError('custom_lobby_title_required');
  const minLevel = intIn(body.minLevel, 1, 720, 1);
  if (!Number.isInteger(minLevel)) throw new LobbyRuleError('invalid_min_level');
  const difficulty = String(body.difficulty || 'normal').toLowerCase();
  if (!DIFFICULTIES.includes(difficulty)) throw new LobbyRuleError('invalid_difficulty');
  const role = body.role === undefined || body.role === '' ? rules.roles.includes('damage') ? 'damage' : rules.roles[0] : String(body.role).toLowerCase();
  if (!rules.roles.includes(role)) throw new LobbyRuleError('invalid_lobby_role');
  return { kind, activityId, title, maxPlayers, minLevel, difficulty, role };
}

// Team for a new PvP member: the smaller team that still has room (team A on ties), or null when full.
function assignTeam(members, maxPlayers) {
  const half = Math.floor(maxPlayers / 2);
  const a = members.filter(m => m.team === 'a').length, b = members.filter(m => m.team === 'b').length;
  if (a <= b && a < half) return 'a';
  if (b < half) return 'b';
  if (a < half) return 'a';
  return null;
}

// Role a joining member gets when they do not ask for one: fill the dungeon's missing tank/healer first.
function defaultRole(kind, members, requested) {
  const rules = KINDS[kind];
  if (requested) {
    const role = String(requested).toLowerCase();
    if (!rules.roles.includes(role)) throw new LobbyRuleError('invalid_lobby_role');
    return role;
  }
  if (kind === 'dungeon') {
    if (!members.some(m => m.role === 'tank')) return 'tank';
    if (!members.some(m => m.role === 'healer')) return 'healer';
  }
  return 'damage';
}

function validateRoleChange(lobby, members, characterId, role, team) {
  const rules = KINDS[lobby.kind];
  const nextRole = role === undefined || role === null || role === '' ? null : String(role).toLowerCase();
  if (nextRole !== null && !rules.roles.includes(nextRole)) throw new LobbyRuleError('invalid_lobby_role');
  let nextTeam = team === undefined || team === null || team === '' ? null : String(team).toLowerCase();
  if (nextTeam !== null) {
    if (!rules.teams) throw new LobbyRuleError('lobby_has_no_teams');
    if (!['a', 'b'].includes(nextTeam)) throw new LobbyRuleError('invalid_lobby_team');
    const others = members.filter(m => m.characterId !== characterId && m.team === nextTeam).length;
    if (others >= Math.floor(lobby.maxPlayers / 2)) throw new LobbyRuleError('lobby_team_full');
  }
  if (nextRole === null && nextTeam === null) throw new LobbyRuleError('nothing_to_change');
  return { role: nextRole, team: nextTeam };
}

// Why the leader cannot launch yet, or null when the lobby is ready. `members` carry characterId, level, role,
// team and ready; `extra.dungeon` (dungeon catalog row) is required for dungeon lobbies.
function launchProblem(lobby, members, extra = {}) {
  if (members.length < 2) return { error: 'lobby_needs_more_players', minPlayers: 2 };
  if (members.length > lobby.maxPlayers) return { error: 'lobby_over_capacity' };
  const notReady = members.filter(m => m.characterId !== lobby.leaderCharacterId && !m.ready).map(m => m.characterId);
  if (notReady.length) return { error: 'lobby_not_ready', notReady };
  const underLevel = members.filter(m => Number(m.level) < lobby.minLevel).map(m => m.characterId);
  if (underLevel.length) return { error: 'member_below_min_level', characterIds: underLevel, minLevel: lobby.minLevel };
  if (lobby.kind === 'dungeon') {
    const dungeon = extra.dungeon;
    if (!dungeon) return { error: 'dungeon_not_found' };
    const outside = members.filter(m => Number(m.level) < dungeon.minLevel || Number(m.level) > dungeon.maxLevel).map(m => m.characterId);
    if (outside.length) return { error: 'dungeon_level_ineligible', characterIds: outside, minLevel: dungeon.minLevel, maxLevel: dungeon.maxLevel };
    const tanks = members.filter(m => m.role === 'tank').length;
    if (tanks !== 1) return { error: 'dungeon_needs_one_tank', tanks };
  }
  if (lobby.kind === 'pvp') {
    const a = members.filter(m => m.team === 'a').length, b = members.filter(m => m.team === 'b').length;
    if (a + b !== members.length) return { error: 'pvp_member_without_team' };
    if (lobby.activityId === 'battleground') {
      if (a !== b || a < 2) return { error: 'pvp_teams_unbalanced', teamA: a, teamB: b };
    } else if (a !== lobby.maxPlayers / 2 || b !== lobby.maxPlayers / 2) {
      return { error: 'pvp_teams_incomplete', teamA: a, teamB: b, perTeam: lobby.maxPlayers / 2 };
    }
  }
  return null;
}

function makeJoinCode(randomInt = crypto.randomInt) {
  let code = '';
  for (let i = 0; i < 6; i++) code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return code;
}

function normalizeJoinCode(value) {
  const code = String(value || '').trim().toUpperCase().replace(/[\s-]/g, '');
  if (code.length !== 6 || [...code].some(ch => !CODE_ALPHABET.includes(ch))) throw new LobbyRuleError('invalid_join_code');
  return code;
}

function cleanChatText(value) {
  const text = String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text || text.length > 200) throw new LobbyRuleError('invalid_lobby_message');
  return text;
}

function activityCatalog(dungeons = []) {
  return {
    kinds: Object.entries(KINDS).map(([id, rules]) => ({ id, label: rules.label, roles: rules.roles, teams: rules.teams, maxPlayers: rules.maxPlayers, launches: rules.launches })),
    pvpModes: Object.entries(PVP_MODES).map(([id, mode]) => ({ id, label: mode.label, players: mode.players })),
    raidSizes: RAID_SIZES,
    difficulties: DIFFICULTIES,
    dungeons
  };
}

module.exports = {
  KINDS, PVP_MODES, RAID_SIZES, DIFFICULTIES, LOBBY_IDLE_HOURS, INVITE_SECONDS, LobbyRuleError,
  resolveLobbySettings, assignTeam, defaultRole, validateRoleChange, launchProblem,
  makeJoinCode, normalizeJoinCode, cleanChatText, activityCatalog
};
