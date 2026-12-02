import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const [source, styles, hud, menu, build, shell, page] = await Promise.all([
  readFile(new URL('../../client/mmorpg-lobby.js', import.meta.url), 'utf8'),
  readFile(new URL('../../client/lobby-panel.css', import.meta.url), 'utf8'),
  readFile(new URL('../../src/player_hud.js', import.meta.url), 'utf8'),
  readFile(new URL('../../src/scenes_menu.js', import.meta.url), 'utf8'),
  readFile(new URL('../../tools/build.cjs', import.meta.url), 'utf8'),
  readFile(new URL('../../client/shell.html', import.meta.url), 'utf8'),
  readFile(new URL('../../index.html', import.meta.url), 'utf8')
]);

test('group lobby panel parses as standalone browser JavaScript', () => {
  assert.doesNotThrow(() => new vm.Script(source));
  assert.doesNotMatch(source, /^\s*import\s/m);
});

test('lobby panel covers every lobby action and live event', () => {
  for (const route of ['/api/lobbies/activities', '/lobby', '/api/lobbies/join', '/api/lobby-invites/', 'invites', 'ready', 'role', 'kick', 'leader', 'messages', 'launch', 'leave', 'close']) {
    assert.ok(source.includes(route), 'missing lobby route: ' + route);
  }
  for (const kind of ['dungeon', 'raid', 'pvp', 'event', 'custom']) assert.ok(source.includes(kind + ':'), 'missing lobby kind: ' + kind);
  for (const event of ['lobby.message', 'lobby.invite', 'lobby.kicked', 'lobby.closed', 'lobby.launched']) assert.ok(source.includes(event), 'missing live event: ' + event);
  assert.match(source, /GBQ_WOW_RAIDS/, 'raid names come from the game raid catalog');
  assert.match(source, /WORLD_EVENTS/, 'event names come from the game world events');
});

test('lobby panel escapes server text before inserting it into the page', () => {
  assert.match(source, /const esc = value =>/);
  for (const field of ['m.name', 'm.body', 'l.title', 'i.inviterName']) assert.ok(source.includes('esc(' + field), field + ' is escaped');
});

test('lobby panel is bundled and reachable from the V key and the Social menu', () => {
  assert.match(build, /'mmorpg-trade', 'mmorpg-lobby', 'debug'/);
  assert.match(build, /name === 'mmorpg-lobby' \? 'client\/mmorpg-lobby\.js'/);
  assert.match(build, /client\/lobby-panel\.css/);
  assert.match(shell, /client\/lobby-panel\.css/);
  assert.match(page, /client\/mmorpg-lobby\.js/);
  assert.match(hud, /key === 'v'/);
  assert.match(hud, /window\.GBQMMOLobby\.open\(\)/);
  assert.match(menu, /'GROUP LOBBY'/);
  assert.match(styles, /\.gbq-lobby-overlay/);
  assert.match(styles, /@media\(max-width:560px\)/);
});
