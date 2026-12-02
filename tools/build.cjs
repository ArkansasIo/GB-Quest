const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const ORDER = ['data_rules', 'jobs_data', 'data_world', 'wow_raid_catalog', 'gen', 'creatures', 'rooms', 'engine', 'audio64', 'audio_library', 'video64', 'rules', 'effect_engine', 'combat', 'mmorpg/systems/pvp', 'systems', 'rank-system', 'art', 'art_gallery', 'scenes_menu', 'wow_raid_map', 'hd_character_art', 'scenes_world', 'aincrad_city', 'npc_art', 'inventory', 'items', 'gems', 'runes', 'boss_rewards', 'boss_progression', 'easter_eggs', 'secret_world', 'gem_ui', 'rune_ui', 'armory', 'wow_raid_runtime', 'trinkets', 'profperks', 'materials', 'companions', 'arts', 'netlocal', 'market', 'heirlooms', 'mmo_loop', 'season_systems', 'keystones', 'dread', 'polish', 'durability', 'guild_prog', 'world_quests', 'loadouts', 'jobs', 'necro_army', 'towns', 'buildings', 'underworld', 'cities', 'npc_ai', 'ui_dark', 'ui_mmo', 'ui_quest', 'menus_aelmoor', 'battlebg', 'asset_pack', 'pack_index', 'keyart_index', 'itemsheet_index', 'pack_art', 'retro_art', 'mount_data', 'mounts', 'tnl_systems', 'tnl_extras', 'guild_war', 'extras', 'aspects_data', 'd4_affixes', 'fallen_legends', 'd4_gear', 'gear_taxonomy', 'skill_cores', 'totems', 'awakening', 'gear_awaken', 'gear_enhance', 'gear_temper_masterwork', 'spell_schools', 'class_items', 'combat_effects', 'patch_notes', 'update_center', 'rifts', 'war_plans', 'gambler', 'skill_runes', 'detail_pages', 'front_end', 'guide', 'chatwow', 'admin', 'chatbox', 'chatframe', 'identity', 'main', 'player_hud', 'mmorpg-account', 'mmorpg-trade', 'mmorpg-lobby', 'debug', 'boot_screen'];

const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const clientFile = (name) => name === 'main' ? 'client/main.js' : name === 'mmorpg-account' ? 'client/mmorpg-account.js' : name === 'mmorpg-trade' ? 'client/mmorpg-trade.js' : name === 'mmorpg-lobby' ? 'client/mmorpg-lobby.js' : `src/${name}.js`;

const nes = '<script>window.NES_INDEX=' + JSON.stringify(JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'nes_index.json'), 'utf8'))) + ';</script>\n';
const hd64Files = fs.readdirSync(path.join(ROOT, 'assets_hd64')).filter(f => f.endsWith('.png')).sort();
const hd64Atlases = Object.fromEntries(hd64Files.map(f => [f.slice(0, -4), 'data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets_hd64', f)).toString('base64')]));
const hd64Indexes = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'assets_hd64')).filter(f => f.endsWith('.json')).map(f => [f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(ROOT, 'assets_hd64', f), 'utf8'))]));
const hd64 = '<script>window.GBQ_HD64_ATLASES=' + JSON.stringify(hd64Atlases) + ';window.GBQ_HD64_INDEXES=' + JSON.stringify(hd64Indexes) + ';</script>\n';
const citadelFiles = [];
function walkCitadel(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkCitadel(full);
    else if (entry.isFile() && entry.name.toLowerCase().endsWith('.svg')) {
      const rel = path.relative(ROOT, full).split(path.sep).join('/');
      citadelFiles.push([rel, 'data:image/svg+xml;base64,' + fs.readFileSync(full).toString('base64')]);
    }
  }
}
walkCitadel(path.join(ROOT, 'assets_citadel'));
const citadel = '<script>window.GBQ_CITADEL_ASSETS=' + JSON.stringify(Object.fromEntries(citadelFiles)) + ';</script>\n';
const themeShadows = rd('client/theme-shadows.css')
  .replaceAll('url("GBQ_MASTER_CATALOG")', 'url("data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', 'gbq_master_catalog.png')).toString('base64') + '")')
  .replaceAll('url("GBQ_UI_MOCKUP")', 'url("data:image/png;base64,' + fs.readFileSync(path.join(ROOT, 'assets', 'gbq_ui_mockup_catalog.png')).toString('base64') + '")');
// Bundled fonts: inline each woff2 as a data URI so no build requests fonts from the network.
const fontsCss = rd('client/fonts/fonts.css').replace(/url\("([a-z0-9-]+\.woff2)"\)/g, (m, f) =>
  'url("data:font/woff2;base64,' + fs.readFileSync(path.join(ROOT, 'client', 'fonts', f)).toString('base64') + '")');
const shell = rd('client/shell.html')
  .replace('<link rel="stylesheet" href="client/fonts/fonts.css">', '<style>\n' + fontsCss + '\n</style>')
  .replace('<link rel="stylesheet" href="theme-citadel.css">', '<style>\n' + rd('client/theme-citadel.css') + '\n' + themeShadows + '\n</style>')
  .replace('<link rel="stylesheet" href="client/player-hud.css">', '<style>\n' + rd('client/player-hud.css') + '\n</style>')
  .replace('<link rel="stylesheet" href="client/trade-panel.css">', '<style>\n' + rd('client/trade-panel.css') + '\n</style>')
  .replace('<link rel="stylesheet" href="client/lobby-panel.css">', '<style>\n' + rd('client/lobby-panel.css') + '\n</style>')

const files = fs.readdirSync(path.join(ROOT, 'assets'))
  .filter(f => f.endsWith('.png') && !f.startsWith('device_mockup') && !f.startsWith('bg_patterns'))
  .sort();

const names = files.map(f => f.slice(0, -4));
fs.writeFileSync(path.join(ROOT, 'assets', 'index.json'), JSON.stringify(names));

const dev = '<!doctype html>\n<html lang="en"><head>\n'
  + shell.replace('<aside', '</head><body class="theme-shadows">\n<aside') + '\n' + nes + '<script>fetch("dist/atlas.html").then(r => r.text()).then(t => window.ATLAS_HTML = t).catch(() => {});</script>\n'
  + ORDER.map(n => `<script src="${clientFile(n)}"></script>\n`).join('') + '</body></html>\n';
fs.writeFileSync(path.join(ROOT, 'index.html'), dev);

const assets = {};
for (const n of names) {
  const b64 = fs.readFileSync(path.join(ROOT, 'assets', n + '.png')).toString('base64');
  assets[n] = 'data:image/png;base64,' + b64;
}
// Embed 4x nearest-neighbour tile variants under the engine's hi-res alias.
// The 6x variants remain on disk for future zoom/desktop exports.
const hiTileDir = path.join(ROOT, 'assets_hd', 'gbtiles', '4x');
if (fs.existsSync(hiTileDir)) {
  for (const file of fs.readdirSync(hiTileDir).filter(f => f.toLowerCase().endsWith('.png')).sort()) {
    const key = 'gb_hi_' + file.slice(0, -4);
    assets[key] = 'data:image/png;base64,' + fs.readFileSync(path.join(hiTileDir, file)).toString('base64');
  }
}

fs.mkdirSync(path.join(ROOT, 'dist'), { recursive: true });
const atlas = '<script>window.ATLAS_HTML=' + JSON.stringify(rd('dist/atlas.html')).replace(/<\//g, '<\\/') + ';</script>\n';
const single = '<!doctype html>\n<html lang="en"><head>\n' + shell.replace('<aside', '</head><body class="theme-shadows">\n<aside')
  + '\n<script>window.GB_ASSETS=' + JSON.stringify(assets) + ';</script>\n' + nes + atlas
  + hd64 + citadel + ORDER.map(n => `<script>\n${rd(clientFile(n))}\n</script>\n`).join('') + '\n</body></html>\n';
fs.writeFileSync(path.join(ROOT, 'dist', 'gbquest.html'), single);

const fsHtml = rd('client/fullscreen.html');
let full = single.replace('<title>Lost Kingdom of Shadowbane Chronicles</title>', '<title>Lost Kingdom of Shadowbane Chronicles Full Screen</title>')
  .replace('</style>', '</style>\n' + fsHtml.split('<div class="fsbar"')[0]);
full = full.replace('<section class="chat"', '<div class="fsbar"' + fsHtml.split('<div class="fsbar"')[1] + '\n<section class="chat"');
fs.writeFileSync(path.join(ROOT, 'dist', 'gbquest-fullscreen.html'), full);

console.log(`Built index.html + dist/gbquest.html (${Math.round(single.length / 1024)} KB, ${Object.keys(assets).length} assets)`);

