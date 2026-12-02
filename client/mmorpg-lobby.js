// Group lobby panel: create or join a lobby for a dungeon, raid, PvP match, world event or custom group,
// pick a role (and team for PvP), ready up, chat, and let the leader launch. Opened with the V key.
// Uses the MMO realm service (backend/mmorpg-lobby-routes.cjs) and the GBQuestMMOApi client from mmorpg-trade.js.
(() => {
  'use strict';
  if (typeof window === 'undefined' || window.GBQMMOLobby) return;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const TOKEN_KEY = 'gbq.mmo.token', SERVER_KEY = 'gbq.mmo.trade.realm', CHARACTER_KEY = 'gbq.mmo.lobby.character';
  const ROLE_LABEL = { tank: 'TANK', healer: 'HEALER', damage: 'DAMAGE', support: 'SUPPORT' };
  const KIND_LABEL = { dungeon: 'DUNGEON', raid: 'RAID', pvp: 'PVP', event: 'WORLD EVENT', custom: 'CUSTOM' };
  const LAUNCH_HELP = {
    dungeon_group: 'Your dungeon group is formed. The tank can now start the run.',
    raid_group: 'Your raid group is formed. Raid invites, roles and lockouts now use the raid group.',
    pvp_match: 'The match is live. Good luck!',
    world_event: 'Head to the event together. Your lobby stays open for chat until you leave.',
    custom_group: 'Your group is set. Your lobby stays open for chat until you leave.'
  };
  // plain-language explanations for the lobby's own error codes
  const ERRORS = {
    already_in_lobby: 'This character is already in a lobby. Leave it first.',
    lobby_not_found: 'No open lobby has that code on your realm.',
    invalid_join_code: 'Join codes are 6 letters and numbers.',
    lobby_full: 'That lobby is full.',
    lobby_not_open: 'That lobby is no longer open.',
    below_lobby_min_level: 'Your level is below this lobby\'s minimum.',
    lobby_needs_more_players: 'You need at least 2 players to launch.',
    lobby_not_ready: 'Everyone has to be ready before launching.',
    dungeon_needs_one_tank: 'A dungeon group needs exactly one tank.',
    dungeon_level_ineligible: 'Someone is outside this dungeon\'s level range.',
    member_below_min_level: 'Someone is below the lobby\'s minimum level.',
    pvp_teams_incomplete: 'Both PvP teams have to be full.',
    pvp_teams_unbalanced: 'Battleground teams must be even, with at least 2 per side.',
    member_busy: 'Someone is already in another queue, group or match.',
    lobby_leader_required: 'Only the lobby leader can do that.',
    lobby_team_full: 'That team is full.',
    invitee_not_found: 'No character with that name on your realm.',
    invite_already_pending: 'That player already has an invite.',
    lobby_invite_blocked: 'You can\'t invite that player.',
    lobby_chat_rate_limited: 'Slow down a little.',
    custom_lobby_title_required: 'Give your custom group a name.',
    invalid_lobby_title: 'Names can use letters, numbers, spaces and . , \' ! _ -',
    invite_expired: 'That invite has expired.'
  };
  const state = {
    api: null, characters: [], characterId: null, lobby: null, invites: [], catalog: null,
    form: { kind: 'dungeon', activityId: '', maxPlayers: '', difficulty: 'normal', minLevel: 1, title: '', role: '' },
    status: 'disconnected', pollHandle: null, loading: false, authResolve: null
  };

  const panel = () => document.getElementById('gbq-lobby-panel');
  function serverBase() {
    let saved = ''; try { saved = localStorage.getItem(SERVER_KEY) || ''; } catch (_) {}
    if (saved) return saved;
    if (window.GBQMMOAccount && window.GBQMMOAccount.defaultServer) return window.GBQMMOAccount.defaultServer();
    return window.GBQ_MMO_REALM_URL || (/^https?:$/.test(location.protocol) && !window.GBQ_STATIC_HOST ? location.origin : '');
  }
  function explain(error) {
    if (error && error.code && ERRORS[error.code]) return ERRORS[error.code];
    return (error && error.message) || 'Something went wrong.';
  }
  function say(message, isError = false) {
    const node = panel()?.querySelector('[data-lobby-message]');
    if (!node) return;
    node.textContent = message || ''; node.hidden = !message; node.classList.toggle('is-error', !!isError);
  }
  function setStatus(value) {
    state.status = value;
    const node = panel()?.querySelector('[data-lobby-status]');
    if (node) node.textContent = value === 'live' ? 'LIVE' : value.toUpperCase();
  }
  const me = () => state.lobby?.members.find(m => m.characterId === state.characterId) || null;
  const isLeader = () => !!state.lobby && state.lobby.leaderCharacterId === state.characterId;
  const call = (path, body) => state.api.request(path, body === undefined ? {} : { method: 'POST', body });

  // ---------------------------------------------------------------- activity names from the game's own data
  function activities(kind) {
    if (kind === 'dungeon') return (state.catalog?.dungeons || []).map(d => ({ id: d.id, name: d.name + ' (LV ' + d.minLevel + '-' + d.maxLevel + ')' }));
    if (kind === 'raid') {
      const raids = typeof GBQ_WOW_RAIDS !== 'undefined' ? GBQ_WOW_RAIDS : [];
      return raids.length ? raids.map(r => ({ id: r.id, name: r.name + (r.lvl ? ' (LV ' + r.lvl + ')' : '') })) : [{ id: 'raid', name: 'RAID' }];
    }
    if (kind === 'pvp') return (state.catalog?.pvpModes || []).map(m => ({ id: m.id, name: m.label.toUpperCase() }));
    if (kind === 'event') {
      const events = typeof WORLD_EVENTS !== 'undefined' ? WORLD_EVENTS : [];
      return events.length ? events.map(e => ({ id: e.id, name: e.name + ' (LV ' + e.lvl + ')' })) : [{ id: 'world-event', name: 'WORLD EVENT' }];
    }
    return [];
  }
  function activityName(kind, id) {
    const found = activities(kind).find(a => a.id === id);
    return found ? found.name : kind === 'custom' ? 'CUSTOM GROUP' : String(id || '').toUpperCase();
  }
  const kindInfo = kind => (state.catalog?.kinds || []).find(k => k.id === kind) || { roles: ['tank', 'healer', 'damage', 'support'], teams: kind === 'pvp' };

  // ---------------------------------------------------------------- connection
  function onSocketStatus(value) {
    if (value === 'error' || value === 'disconnected') setStatus(state.api?.token ? 'polling' : 'disconnected');
  }
  function onSocketMessage(message) {
    const p = message.payload || {};
    if (message.type === 'authenticated') { state.authResolve?.(); state.authResolve = null; return; }
    if (message.type === 'zone.snapshot') { setStatus('live'); return; }
    if (!String(message.type).startsWith('lobby.')) return;
    if (message.type === 'lobby.message' && state.lobby && p.lobbyId === state.lobby.id) {
      if (!state.lobby.messages.some(m => m.id === p.message.id)) state.lobby.messages = state.lobby.messages.concat(p.message).slice(-30);
      renderChat(); return;
    }
    if (message.type === 'lobby.invite') say('Lobby invite from ' + (p.inviterName || 'a player') + '.');
    if (message.type === 'lobby.kicked') say('You were removed from the lobby.', true);
    if (message.type === 'lobby.closed') say('The leader closed the lobby.');
    if (message.type === 'lobby.launched') say('Launched! ' + (LAUNCH_HELP[p.launch?.type] || ''));
    refresh();
  }
  function createApi(base) {
    if (typeof GBQuestMMOApi !== 'function') throw new Error('The online client is still loading. Try again in a moment.');
    state.api?.logout();
    state.api = new GBQuestMMOApi({ baseUrl: base, onStatus: onSocketStatus, onMessage: onSocketMessage });
    try { localStorage.setItem(SERVER_KEY, state.api.baseUrl); } catch (_) {}
    return state.api;
  }
  // live updates through the realm socket; polling keeps working if it can't connect
  async function connectLive() {
    if (!state.api?.token || !state.characterId) return;
    try {
      state.api.connect();
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => { state.authResolve = null; reject(new Error('timeout')); }, 10000);
        state.authResolve = () => { clearTimeout(timer); resolve(); };
      });
      state.api.selectCharacter(state.characterId);
    } catch (_) { setStatus('polling'); }
  }

  // ---------------------------------------------------------------- data
  async function loadCatalog() {
    if (!state.catalog) state.catalog = await state.api.request('/api/lobbies/activities', { auth: false });
  }
  async function loadCharacters(list) {
    state.characters = list || (await state.api.characters()).characters || [];
    let saved = ''; try { saved = localStorage.getItem(CHARACTER_KEY) || ''; } catch (_) {}
    state.characterId = (state.characters.find(c => c.id === saved) || state.characters[0] || {}).id || null;
  }
  async function refresh() {
    if (!state.api?.token || !state.characterId || state.loading) return;
    state.loading = true;
    try {
      const result = await call('/api/characters/' + encodeURIComponent(state.characterId) + '/lobby');
      state.lobby = result.lobby; state.invites = result.invites || [];
      render();
    } catch (error) {
      if (error.status === 401) { signOut(); say('Your online session ended. Sign in again.', true); }
      else say(explain(error), true);
    } finally { state.loading = false; }
  }
  function startPolling() {
    stopPolling();
    state.pollHandle = setInterval(() => { if (panel()) refresh(); }, state.status === 'live' ? 20000 : 6000);
  }
  function stopPolling() { if (state.pollHandle) clearInterval(state.pollHandle); state.pollHandle = null; }
  async function enter() {
    await loadCatalog();
    if (!state.characters.length) { render(); say('Create a character on this realm first (Trading panel, Y key, or character creation).'); return; }
    await refresh();
    connectLive();
    startPolling();
  }
  function signOut() {
    stopPolling(); state.api?.logout(); state.api = null;
    state.characters = []; state.characterId = null; state.lobby = null; state.invites = [];
    try { localStorage.removeItem(TOKEN_KEY); } catch (_) {}
    setStatus('disconnected'); render();
  }

  // ---------------------------------------------------------------- rendering
  function render() {
    const root = panel(); if (!root) return;
    const body = root.querySelector('[data-lobby-body]');
    if (!state.api?.token) { body.innerHTML = authView(); return; }
    body.innerHTML = characterBar() + (state.lobby ? lobbyView() : homeView());
    renderChat();
  }
  function authView() {
    return '<section class="gbq-lobby-card"><h3>SIGN IN TO PLAY ONLINE</h3>' +
      '<label>MMO SERVER URL<input data-lobby-server type="url" spellcheck="false" value="' + esc(serverBase()) + '" placeholder="https://realm.example.com"></label>' +
      '<label>ACCOUNT NAME<input data-lobby-username autocomplete="username" maxlength="16"></label>' +
      '<label>PASSWORD<input data-lobby-password type="password" autocomplete="current-password" maxlength="72"></label>' +
      '<div class="gbq-lobby-actions"><button type="button" data-act="login">SIGN IN</button><button type="button" data-act="register">CREATE ACCOUNT</button></div>' +
      '<p class="gbq-lobby-note">Uses your MMO realm account, the same one as the Trading panel.</p></section>';
  }
  function characterBar() {
    const options = state.characters.map(c => '<option value="' + esc(c.id) + '"' + (c.id === state.characterId ? ' selected' : '') + '>' + esc(c.name) + ' · LV ' + esc(c.level || 1) + '</option>').join('');
    return '<div class="gbq-lobby-bar"><label>PLAYING AS<select data-lobby-character' + (state.lobby ? ' disabled title="Leave your lobby to switch characters"' : '') + '>' + options + '</select></label>' +
      '<button type="button" class="gbq-lobby-quiet" data-act="signout">SIGN OUT</button></div>';
  }
  function homeView() {
    const f = state.form, info = kindInfo(f.kind), list = activities(f.kind);
    if (f.kind !== 'custom' && !list.some(a => a.id === f.activityId)) f.activityId = list[0]?.id || '';
    const sizeField = f.kind === 'raid'
      ? '<label>RAID SIZE<select data-form="maxPlayers">' + (state.catalog?.raidSizes || [10, 20, 40]).map(n => '<option' + (Number(f.maxPlayers || 10) === n ? ' selected' : '') + '>' + n + '</option>').join('') + '</select></label>'
      : f.kind === 'event' || f.kind === 'custom'
        ? '<label>MAX PLAYERS<input data-form="maxPlayers" type="number" min="2" max="40" value="' + esc(f.maxPlayers || 10) + '"></label>' : '';
    const invites = state.invites.length ? state.invites.map(i =>
      '<article class="gbq-lobby-invite"><div><b>' + esc(KIND_LABEL[i.kind]) + ' · ' + esc(i.title || activityName(i.kind, i.activityId)) + '</b>' +
      '<span>FROM ' + esc(i.inviterName) + ' · ' + esc(i.members) + '/' + esc(i.maxPlayers) + ' PLAYERS</span></div>' +
      '<div class="gbq-lobby-actions"><button type="button" data-act="accept" data-id="' + esc(i.id) + '">JOIN</button><button type="button" class="gbq-lobby-quiet" data-act="decline" data-id="' + esc(i.id) + '">DECLINE</button></div></article>').join('')
      : '<p class="gbq-lobby-note">No invites right now.</p>';
    return '<div class="gbq-lobby-home">' +
      '<section class="gbq-lobby-card"><h3>CREATE A LOBBY</h3>' +
        '<div class="gbq-lobby-tabs" role="tablist">' + Object.keys(KIND_LABEL).map(k => '<button type="button" role="tab" data-act="kind" data-kind="' + k + '" aria-selected="' + (k === f.kind) + '">' + KIND_LABEL[k] + '</button>').join('') + '</div>' +
        (f.kind === 'custom' ? '' : '<label>' + (f.kind === 'pvp' ? 'MODE' : 'ACTIVITY') + '<select data-form="activityId">' + list.map(a => '<option value="' + esc(a.id) + '"' + (a.id === f.activityId ? ' selected' : '') + '>' + esc(a.name) + '</option>').join('') + '</select></label>') +
        '<label>' + (f.kind === 'custom' ? 'GROUP NAME' : 'LOBBY NAME (OPTIONAL)') + '<input data-form="title" maxlength="40" value="' + esc(f.title) + '" placeholder="' + (f.kind === 'custom' ? 'Fishing club' : 'Fast clear, all welcome') + '"></label>' +
        '<div class="gbq-lobby-grid">' + sizeField +
          (f.kind === 'dungeon' || f.kind === 'raid' || f.kind === 'event' ? '<label>DIFFICULTY<select data-form="difficulty">' + (state.catalog?.difficulties || ['story', 'normal', 'heroic', 'mythic']).map(d => '<option value="' + d + '"' + (d === f.difficulty ? ' selected' : '') + '>' + d.toUpperCase() + '</option>').join('') + '</select></label>' : '') +
          '<label>MIN LEVEL<input data-form="minLevel" type="number" min="1" max="720" value="' + esc(f.minLevel) + '"></label>' +
          '<label>YOUR ROLE<select data-form="role">' + info.roles.map(r => '<option value="' + r + '"' + (r === (f.role || 'damage') ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>').join('') + '</select></label>' +
        '</div>' +
        '<button type="button" class="gbq-lobby-primary" data-act="create">CREATE LOBBY</button>' +
      '</section>' +
      '<section class="gbq-lobby-card"><h3>JOIN WITH A CODE</h3>' +
        '<div class="gbq-lobby-row"><input data-lobby-code maxlength="7" placeholder="ABC123" autocapitalize="characters" spellcheck="false"><button type="button" data-act="join">JOIN</button></div>' +
        '<h3>INVITES</h3>' + invites +
      '</section></div>';
  }
  function lobbyView() {
    const l = state.lobby, mine = me() || {}, leader = isLeader(), open = l.status === 'open', info = kindInfo(l.kind);
    const half = l.maxPlayers / 2;
    const memberRow = m => '<li class="gbq-lobby-member' + (m.ready ? ' is-ready' : '') + '">' +
      '<span class="gbq-lobby-who">' + (m.isLeader ? '<em title="Leader">★</em> ' : '') + esc(m.name) + '<small>LV ' + esc(m.level) + '</small></span>' +
      '<span class="gbq-lobby-role">' + esc(ROLE_LABEL[m.role] || m.role) + '</span>' +
      '<span class="gbq-lobby-ready">' + (m.isLeader ? 'LEADER' : m.ready ? 'READY' : 'NOT READY') + '</span>' +
      '<span class="gbq-lobby-member-actions">' + (leader && open && m.characterId !== state.characterId ? '<button type="button" class="gbq-lobby-quiet" data-act="promote" data-id="' + esc(m.characterId) + '">MAKE LEADER</button><button type="button" class="gbq-lobby-quiet" data-act="kick" data-id="' + esc(m.characterId) + '">KICK</button>' : '') + '</span>' +
      '</li>';
    const roster = info.teams
      ? ['a', 'b'].map(t => { const team = l.members.filter(m => m.team === t); return '<div class="gbq-lobby-team"><h4>TEAM ' + t.toUpperCase() + ' <small>' + team.length + '/' + half + '</small>' + (open && mine.team !== t ? ' <button type="button" class="gbq-lobby-quiet" data-act="team" data-team="' + t + '">SWITCH HERE</button>' : '') + '</h4><ul>' + team.map(memberRow).join('') + '</ul></div>'; }).join('')
      : '<ul>' + l.members.map(memberRow).join('') + '</ul>';
    const launched = l.status === 'launched'
      ? '<div class="gbq-lobby-launched"><b>LAUNCHED</b><span>' + esc(LAUNCH_HELP[l.launch?.type] || '') + '</span></div>' : '';
    const controls = open
      ? '<div class="gbq-lobby-controls">' +
          '<label>YOUR ROLE<select data-lobby-role>' + info.roles.map(r => '<option value="' + r + '"' + (r === mine.role ? ' selected' : '') + '>' + ROLE_LABEL[r] + '</option>').join('') + '</select></label>' +
          (leader ? '' : '<button type="button" class="' + (mine.ready ? 'gbq-lobby-quiet' : 'gbq-lobby-primary') + '" data-act="ready">' + (mine.ready ? 'NOT READY' : 'READY') + '</button>') +
          (leader ? '<button type="button" class="gbq-lobby-primary" data-act="launch">LAUNCH</button>' : '') +
        '</div>' +
        '<div class="gbq-lobby-row"><input data-lobby-invitee maxlength="24" placeholder="Invite a player by character name"><button type="button" data-act="invite">INVITE</button></div>'
      : '';
    return '<section class="gbq-lobby-card gbq-lobby-room">' +
      '<header class="gbq-lobby-room-head"><div><small>' + esc(KIND_LABEL[l.kind]) + (l.difficulty && l.kind !== 'pvp' && l.kind !== 'custom' ? ' · ' + esc(l.difficulty.toUpperCase()) : '') + (l.minLevel > 1 ? ' · LV ' + esc(l.minLevel) + '+' : '') + '</small>' +
        '<h3>' + esc(l.title || activityName(l.kind, l.activityId)) + '</h3>' + (l.title && l.kind !== 'custom' ? '<span>' + esc(activityName(l.kind, l.activityId)) + '</span>' : '') + '</div>' +
        (open ? '<button type="button" class="gbq-lobby-code" data-act="copy" title="Copy join code">CODE <b>' + esc(l.joinCode) + '</b></button>' : '') + '</header>' +
      launched +
      '<h4>PLAYERS <small>' + l.members.length + '/' + l.maxPlayers + '</small></h4>' + roster + controls +
      '<div class="gbq-lobby-chat"><div class="gbq-lobby-chatlog" data-lobby-chat aria-live="polite"></div>' +
        '<form class="gbq-lobby-row" data-lobby-chatform><input data-lobby-chatinput maxlength="200" placeholder="Say something to the lobby"><button type="submit">SEND</button></form></div>' +
      '<div class="gbq-lobby-actions gbq-lobby-footer-actions"><button type="button" class="gbq-lobby-quiet" data-act="leave">LEAVE LOBBY</button>' +
        (leader && open ? '<button type="button" class="gbq-lobby-quiet" data-act="close">CLOSE LOBBY</button>' : '') + '</div>' +
      '</section>';
  }
  function renderChat() {
    const log = panel()?.querySelector('[data-lobby-chat]');
    if (!log || !state.lobby) return;
    log.innerHTML = state.lobby.messages.length
      ? state.lobby.messages.map(m => '<p><b>' + esc(m.name || '?') + ':</b> ' + esc(m.body) + '</p>').join('')
      : '<p class="gbq-lobby-note">No messages yet.</p>';
    log.scrollTop = log.scrollHeight;
  }

  // ---------------------------------------------------------------- actions
  async function authenticate(kind) {
    const root = panel();
    const base = root.querySelector('[data-lobby-server]').value.trim();
    const username = root.querySelector('[data-lobby-username]').value.trim(), password = root.querySelector('[data-lobby-password]').value;
    if (!base || !username || !password) throw new Error('Enter the server URL, account name and password.');
    const api = createApi(base);
    const result = await api[kind](username, password);
    try { localStorage.setItem(TOKEN_KEY, api.token); } catch (_) {}
    await loadCharacters(result.characters);
    await enter();
  }
  function readForm() {
    panel().querySelectorAll('[data-form]').forEach(input => { state.form[input.dataset.form] = input.value; });
  }
  async function act(button) {
    const a = button.dataset.act, id = button.dataset.id, lobbyPath = state.lobby ? '/api/lobbies/' + state.lobby.id + '/' : '';
    const self = { characterId: state.characterId };
    if (a === 'login' || a === 'register') return authenticate(a);
    if (a === 'signout') return signOut();
    if (a === 'kind') { readForm(); state.form.kind = button.dataset.kind; state.form.activityId = ''; state.form.role = ''; return render(); }
    if (a === 'create') {
      readForm();
      const f = state.form, body = { kind: f.kind, title: f.title.trim(), minLevel: Number(f.minLevel) || 1, role: f.role || undefined };
      if (f.kind !== 'custom') body.activityId = f.activityId;
      if (f.kind === 'raid' || f.kind === 'event' || f.kind === 'custom') body.maxPlayers = Number(f.maxPlayers) || 10;
      if (f.kind !== 'pvp' && f.kind !== 'custom') body.difficulty = f.difficulty;
      const result = await call('/api/characters/' + encodeURIComponent(state.characterId) + '/lobby', body);
      state.lobby = result.lobby; state.form.title = ''; say('Lobby created. Share the code ' + result.lobby.joinCode + ' or invite players by name.'); return render();
    }
    if (a === 'join') {
      const code = panel().querySelector('[data-lobby-code]').value;
      const result = await call('/api/lobbies/join', { ...self, code });
      state.lobby = result.lobby; say('Joined the lobby.'); return render();
    }
    if (a === 'accept' || a === 'decline') {
      const result = await call('/api/lobby-invites/' + encodeURIComponent(id) + '/' + a, self);
      if (result.lobby) { state.lobby = result.lobby; say('Joined the lobby.'); }
      return refresh();
    }
    if (!state.lobby) return;
    if (a === 'copy') {
      try { await navigator.clipboard.writeText(state.lobby.joinCode); say('Join code copied.'); } catch (_) { say('Join code: ' + state.lobby.joinCode); }
      return;
    }
    if (a === 'ready') { const result = await call(lobbyPath + 'ready', { ...self, ready: !me()?.ready }); state.lobby = result.lobby; return render(); }
    if (a === 'team') { const result = await call(lobbyPath + 'role', { ...self, team: button.dataset.team }); state.lobby = result.lobby; return render(); }
    if (a === 'kick') { const result = await call(lobbyPath + 'kick', { ...self, targetCharacterId: id }); state.lobby = result.lobby; return render(); }
    if (a === 'promote') { const result = await call(lobbyPath + 'leader', { ...self, targetCharacterId: id }); state.lobby = result.lobby; return render(); }
    if (a === 'invite') {
      const input = panel().querySelector('[data-lobby-invitee]');
      const result = await call(lobbyPath + 'invites', { ...self, inviteeName: input.value.trim() });
      input.value = ''; say('Invite sent to ' + result.invite.inviteeName + '. It lasts 5 minutes.'); return;
    }
    if (a === 'launch') { const result = await call(lobbyPath + 'launch', self); state.lobby = result.lobby; say('Launched! ' + (LAUNCH_HELP[result.lobby.launch?.type] || '')); return render(); }
    if (a === 'leave') { await call(lobbyPath + 'leave', self); state.lobby = null; say('You left the lobby.'); return refresh(); }
    if (a === 'close') { await call(lobbyPath + 'close', self); state.lobby = null; say('Lobby closed.'); return refresh(); }
  }
  async function onClick(event) {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.hasAttribute('data-close')) return close();
    if (!button.dataset.act) return;
    say('');
    button.disabled = true;
    try { await act(button); }
    catch (error) { say(explain(error), true); }
    finally { if (button.isConnected) button.disabled = false; }
  }
  async function onChange(event) {
    const target = event.target;
    try {
      if (target.matches('[data-lobby-character]')) {
        state.characterId = target.value;
        try { localStorage.setItem(CHARACTER_KEY, state.characterId); } catch (_) {}
        await refresh(); connectLive(); return;
      }
      if (target.matches('[data-lobby-role]') && state.lobby) {
        const result = await call('/api/lobbies/' + state.lobby.id + '/role', { characterId: state.characterId, role: target.value });
        state.lobby = result.lobby; render(); return;
      }
      if (target.matches('select[data-form]')) { readForm(); if (target.dataset.form === 'activityId') return; render(); }
    } catch (error) { say(explain(error), true); refresh(); }
  }
  async function onSubmit(event) {
    if (!event.target.matches('[data-lobby-chatform]')) return;
    event.preventDefault();
    const input = event.target.querySelector('[data-lobby-chatinput]'), text = input.value.trim();
    if (!text || !state.lobby) return;
    try {
      const result = await call('/api/lobbies/' + state.lobby.id + '/messages', { characterId: state.characterId, text });
      input.value = '';
      if (!state.lobby.messages.some(m => m.id === result.message.id)) state.lobby.messages = state.lobby.messages.concat(result.message).slice(-30);
      renderChat(); input.focus();
    } catch (error) { say(explain(error), true); }
  }

  function open() {
    if (panel()) return;
    const root = document.createElement('section');
    root.id = 'gbq-lobby-panel'; root.className = 'gbq-lobby-overlay';
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.setAttribute('aria-label', 'Group lobby');
    root.innerHTML = '<div class="gbq-lobby-window"><header class="gbq-lobby-header"><div><small>GB-QUEST · MULTIPLAYER</small><h2>GROUP LOBBY</h2>' +
      '<span data-lobby-status>DISCONNECTED</span></div><button type="button" data-close aria-label="Close lobby">×</button></header>' +
      '<div class="gbq-lobby-message" data-lobby-message role="status" hidden></div><div class="gbq-lobby-body" data-lobby-body></div>' +
      '<footer>DUNGEONS · RAIDS · PVP · WORLD EVENTS · CUSTOM GROUPS</footer></div>';
    document.body.appendChild(root);
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('submit', onSubmit);
    root.addEventListener('keydown', event => { event.stopPropagation(); if (event.key === 'Escape') close(); });
    setStatus(state.status === 'live' ? 'live' : 'disconnected');
    render();
    if (state.api?.token) { enter().catch(error => say(explain(error), true)); return; }
    let token = null; try { token = localStorage.getItem(TOKEN_KEY); } catch (_) {}
    const base = serverBase();
    if (token && base) {
      try { createApi(base).token = token; } catch (error) { say(explain(error), true); return; }
      say('Signing in…');
      state.api.me().then(result => loadCharacters(result.characters)).then(() => { say(''); return enter(); })
        .catch(() => { signOut(); say('Sign in to use lobbies.'); });
    }
  }
  function close() { stopPolling(); state.api?.disconnect(); setStatus('disconnected'); panel()?.remove(); }

  window.GBQMMOLobby = { open, close, refresh, get lobby() { return state.lobby; }, get status() { return state.status; } };
})();
