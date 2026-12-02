// Aincrad Fortress — playable floating capital scene.
'use strict';

// The 100 floors of Aincrad in ten regions of ten floors (matches world/hubs/aincrad-fortress.json). Each region has
// its own dungeon theme; floor n is recommended for level 3 + 7 x (n - 1); a guardian holds every tenth floor (and
// its checkpoint), a mini-boss every fifth, and the final guardian floor 100.
const AINCRAD_REGIONS = Object.freeze([
  { name: 'VERDANT DAWN', env: 'meadows, lakes and ancient woodland', theme: 'temple' },
  { name: 'AMBER COAST', env: 'sunlit harbours, cliffs and sea caverns', theme: 'dungeon' },
  { name: 'SILVERPINE REACH', env: 'deep forests, ruins and moonlit rivers', theme: 'crypt' },
  { name: 'DRAGONSPINE CROWN', env: 'alpine peaks, glaciers and wyvern nests', theme: 'ice' },
  { name: 'EMBERFALL MARCH', env: 'volcanic ridges, ashlands and fire temples', theme: 'lava' },
  { name: 'ECLIPSE VALE', env: 'haunted moors, cursed villages and shadow keeps', theme: 'void' },
  { name: 'ASTRAL GARDENS', env: 'floating isles, crystal groves and star temples', theme: 'temple' },
  { name: 'STORMWALL EXPANSE', env: 'thunder plains, sky bridges and storm citadels', theme: 'dungeon' },
  { name: 'FROSTVEIL DOMINION', env: 'frozen lakes, ice palaces and aurora fields', theme: 'ice' },
  { name: 'APEX OF AETHER', env: 'celestial halls, shattered heavens and the final throne', theme: 'void' },
]);
function aincradFloor(n) {
  const floor = Math.max(1, Math.min(100, Math.floor(Number(n) || 1))), r = AINCRAD_REGIONS[Math.floor((floor - 1) / 10)];
  return { floor, region: r.name, env: r.env, theme: r.theme, level: 3 + 7 * (floor - 1),
    boss: floor % 10 === 0, miniBoss: floor % 5 === 0 && floor % 10 !== 0, finalBoss: floor === 100, checkpoint: floor % 10 === 0 };
}
function aincradFloorTheme(n) { return aincradFloor(n).theme; }
function aincradFloorBanner(n) {
  const f = aincradFloor(n);
  if (typeof toast === 'function') toast(`AINCRAD FLOOR ${f.floor}`, `${f.region}${f.finalBoss ? ' · FINAL GUARDIAN' : f.boss ? ' · GUARDIAN' : f.miniBoss ? ' · MINI-BOSS' : ''}`, null, 'buff');
}
// FLOOR ARCHIVE: one page per region with its floors, levels, guardians and your progress
function aincradArchive() {
  const best = typeof towerBestOf === 'function' ? towerBestOf('tower') : (G.towerBest || 0);
  const label = (r, i) => `${best >= (i + 1) * 10 ? '* ' : best >= i * 10 + 1 ? '> ' : '  '}${r.name}`.slice(0, 20);
  choose(AINCRAD_REGIONS.map(label), i => {
    if (i < 0 || i >= AINCRAD_REGIONS.length) return;
    const r = AINCRAD_REGIONS[i], first = i * 10 + 1, last = first + 9, cleared = Math.max(0, Math.min(10, best - i * 10));
    say([`${r.name}: FLOORS ${first}-${last}`, `${r.env.toUpperCase()}.`, `LEVELS ${aincradFloor(first).level}-${aincradFloor(last).level}. MINI-BOSS F${first + 4}, ${last === 100 ? 'FINAL GUARDIAN' : 'GUARDIAN'} F${last}.`, `CLEARED ${cleared}/10${cleared >= 10 ? ' - REGION CONQUERED' : ''}.`], () => aincradArchive());
  }, `AINCRAD FLOOR ARCHIVE: BEST FLOOR ${best}/100. * CONQUERED  > IN PROGRESS`);
}

const AINCRAD_CITY = Object.freeze({
  id: 'aincrad-fortress',
  width: 128, height: 128, tile: 16,
  spawn: { x: 64, y: 66, dir: 'down' },
  districts: [
    { id: 'crownward', name: 'CROWNWARD', x: 48, y: 48, w: 32, h: 24, cx: 64, cy: 60, tone: '#b9a98a' },
    { id: 'merchant-ring', name: 'MERCHANT RING', x: 12, y: 42, w: 28, h: 34, cx: 26, cy: 59, tone: '#b88c54' },
    { id: 'guildspire', name: 'GUILDSPIRE', x: 88, y: 42, w: 28, h: 34, cx: 102, cy: 59, tone: '#9d8a70' },
    { id: 'artisan-terrace', name: 'ARTISAN TERRACE', x: 12, y: 82, w: 30, h: 30, cx: 27, cy: 97, tone: '#a36e4c' },
    { id: 'sanctum-gardens', name: 'SANCTUM GARDENS', x: 86, y: 82, w: 30, h: 30, cx: 101, cy: 97, tone: '#769b65' },
    { id: 'sky-docks', name: 'SKY DOCKS', x: 45, y: 8, w: 38, h: 24, cx: 64, cy: 20, tone: '#9baeb7' },
    { id: 'hundred-floor-gate', name: 'HUNDRED-FLOOR GATE', x: 48, y: 84, w: 32, h: 28, cx: 64, cy: 98, tone: '#c3a85d' },
  ],
  nodes: [
    ['world-map-hall','WORLD MAP HALL','crownward','world_map',56,55],
    ['city-notice-board','NOTICE BOARD','crownward','quest_board',58,64],
    ['central-inn','CROWNWARD INN','sanctum-gardens','inn',95,93],
    ['bank-vault','ROYAL BANK','merchant-ring','bank',20,55],
    ['auction-house','GILDED AUCTION','merchant-ring','auction_house',31,60],
    ['market-stalls','MERCHANT MARKET','merchant-ring','market',22,68],
    ['guild-hall','HALL OF BANNERS','guildspire','guild_hall',96,53],
    ['party-finder','PARTY FINDER','guildspire','party_finder',107,65],
    ['raid-registration','RAID MARSHAL','guildspire','raid_registration',96,72],
    ['grand-forge','GRAND FORGE','artisan-terrace','blacksmith',21,96],
    ['crafting-hall','ARTISAN REGISTRY','artisan-terrace','crafting_hall',32,102],
    ['relic-forge','RELIC & RUNE FORGE','artisan-terrace','relic_forge',22,108],
    ['class-sanctum','CLASS TRAINERS','sanctum-gardens','class_trainers',103,90],
    ['healing-sanctuary','HEALING SANCTUARY','sanctum-gardens','healing',93,104],
    ['aether-harbour','AETHER HARBOUR','sky-docks','flight_master',64,15],
    ['continent-portals','SEVENFOLD PORTALS','sky-docks','portal_hub',73,24],
    ['mount-stable','CLOUDMANE STABLES','sky-docks','stable',53,24],
    ['ascension-lift','ASCENSION LIFT','hundred-floor-gate','tower_lobby',64,96],
    ['floor-archive','FLOOR ARCHIVE','hundred-floor-gate','tower_archive',55,103],
  ].map(([id,name,districtId,service,x,y]) => ({ id,name,districtId,service,x,y })),
  bridges: [[64,60,26,59],[64,60,102,59],[64,60,64,20],[64,60,27,97],[64,60,101,97],[64,60,64,98]],
  residents: [{"id":"captain-lyra","name":"CAPTAIN LYRA","title":"CROWNWARD SKY MARSHAL","districtId":"crownward","x":68,"y":64,"service":"world_map","greeting":"The skies are calm for now. Keep your eyes on the horizon, adventurer."},{"id":"mira-ledger","name":"MIRA LEDGER","title":"ROYAL BANKER","districtId":"merchant-ring","x":18,"y":58,"service":"bank","greeting":"Every coin has a story. I keep the important ones safe."},{"id":"orin-gilt","name":"ORIN GILT","title":"AUCTIONEER","districtId":"merchant-ring","x":29,"y":63,"service":"auction","greeting":"Rare finds change hands here. Browse carefully and bid wisely."},{"id":"pella-quickstep","name":"PELLA QUICKSTEP","title":"MARKET PROPRIETOR","districtId":"merchant-ring","x":24,"y":71,"service":"vendor","greeting":"Potions, provisions and a little luck. What can I get you?"},{"id":"thane-banners","name":"THANE OF BANNERS","title":"GUILD REGISTRAR","districtId":"guildspire","x":94,"y":56,"service":"guild","greeting":"A banner is more than cloth. It is a promise to stand together."},{"id":"seren-call","name":"SEREN CALL","title":"PARTY COORDINATOR","districtId":"guildspire","x":109,"y":68,"service":"lfg","greeting":"Looking for a group? Tell me what challenge calls to you."},{"id":"marshal-voss","name":"MARSHAL VOSS","title":"RAID REGISTRAR","districtId":"guildspire","x":94,"y":75,"service":"lfg","greeting":"Raid groups assemble here. Come prepared and know your role."},{"id":"brunna-iron","name":"BRUNNA IRONVEIN","title":"MASTER SMITH","districtId":"artisan-terrace","x":19,"y":99,"service":"blacksmith","greeting":"Bring me sound materials and I will make something worthy of legends."},{"id":"tovin-craft","name":"TOVIN ASHMARK","title":"ARTISAN REGISTRAR","districtId":"artisan-terrace","x":34,"y":105,"service":"crafting","greeting":"Every craft begins with patience, a pattern and the right materials."},{"id":"vesper-rune","name":"VESPER RUNEBINDER","title":"RELIC KEEPER","districtId":"artisan-terrace","x":20,"y":111,"service":"relic_forge","greeting":"Relics remember the hands that shaped history. Treat them with care."},{"id":"sister-elowen","name":"SISTER ELOWEN","title":"SANCTUM HEALER","districtId":"sanctum-gardens","x":91,"y":107,"service":"healing","greeting":"Rest here. Even the strongest hero must mend."},{"id":"master-kael","name":"MASTER KAEL","title":"CLASS MENTOR","districtId":"sanctum-gardens","x":106,"y":93,"service":"trainer","greeting":"Discipline gives power its direction. What would you learn?"},{"id":"pilot-aeris","name":"AERIS CLOUDWING","title":"AETHER PILOT","districtId":"sky-docks","x":62,"y":12,"service":"portal","greeting":"The currents are favourable. Which horizon shall we seek?"},{"id":"stablemaster-ryn","name":"RYN CLOUDMANE","title":"SKY STABLEMASTER","districtId":"sky-docks","x":50,"y":26,"service":"stable","greeting":"Your mount is ready when you are. The clouds are wide open."},{"id":"liftwarden-ash","name":"WARDEN ASH","title":"ASCENSION LIFT KEEPER","districtId":"hundred-floor-gate","x":67,"y":99,"service":"tower","greeting":"One hundred floors rise above us. Each step tests a different part of a hero."}],
});

class AincradCityScene {
  constructor() {
    this.opaque = true;
    const saved = G.aincradPosition || AINCRAD_CITY.spawn;
    this.x = Math.max(1, Math.min(126, Number(saved.x) || 64));
    this.y = Math.max(1, Math.min(126, Number(saved.y) || 66));
    this.dir = saved.dir || 'down';
    this.camX = this.x * 16 - 72;
    this.camY = this.y * 16 - 64;
    this.step = 0;
    this.moveCooldown = 0;
    this.message = 'THE FLOATING CAPITAL';
    this.near = null;
  }
  districtAt(x, y) {
    return AINCRAD_CITY.districts.find(d => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h) || null;
  }
  onBridge(x, y) {
    return AINCRAD_CITY.bridges.some(([x0,y0,x1,y1]) => {
      const midX=x1, midY=y0;
      const horizontal=Math.abs(y-y0)<=1 && x>=Math.min(x0,midX) && x<=Math.max(x0,midX);
      const vertical=Math.abs(x-midX)<=1 && y>=Math.min(midY,y1) && y<=Math.max(midY,y1);
      return horizontal || vertical;
    });
  }
  blocked(x, y) {
    if (x < 1 || y < 1 || x >= AINCRAD_CITY.width - 1 || y >= AINCRAD_CITY.height - 1) return true;
    const district=this.districtAt(x,y);
    if (!district && !this.onBridge(x,y)) return true;
    const edge=district && (x===district.x || y===district.y || x===district.x+district.w-1 || y===district.y+district.h-1);
    if (edge && !this.onBridge(x,y)) return true;
    if (x >= 61 && x <= 67 && y >= 53 && y <= 59) return true; // central Crown Spire footprint
    if (AINCRAD_CITY.residents.some(n => n.x===x && n.y===y)) return true;
    return AINCRAD_CITY.nodes.some(n => Math.abs(n.x-x) <= 1 && Math.abs(n.y-y) <= 1);
  }
  nearestNode() {
    let best = null, distance = Infinity;
    for (const node of AINCRAD_CITY.nodes) {
      const d = Math.abs(node.x-this.x) + Math.abs(node.y-this.y);
      if (d <= 3 && d < distance) { best=node; distance=d; }
    }
    return best ? { ...best, distance } : null;
  }
  update() {
    if (P('b') || P('start')) {
      G.aincradPosition = { x:this.x, y:this.y, dir:this.dir };
      SFX.back(); removeScene(this); return;
    }
    if (P('select')) { push(new WorldMap()); return; }
    if (P('a')) {
      const node = this.near || this.nearestResident() || this.nearestNode();
      if (!node) { say('There is no service close enough to interact with.'); return; }
      if(node.title) return this.interactResident(node);
      return this.interactNode(node);
    }
    if (this.moveCooldown > 0) this.moveCooldown--;
    let dx=0,dy=0;
    for (const d of ['up','down','left','right']) if (held[d] && this.moveCooldown === 0) {
      this.dir=d;
      if(d==='up')dy=-1; else if(d==='down')dy=1; else if(d==='left')dx=-1; else dx=1;
      break;
    }
    if (dx || dy) {
      const nx=this.x+dx,ny=this.y+dy;
      if (!this.blocked(nx,ny)) { this.x=nx;this.y=ny;this.step++; this.moveCooldown=7; }
      else if (P(this.dir)) SFX.cursor();
    }
    this.near=this.nearestResident() || this.nearestNode();
    this.camX += (Math.max(0,Math.min(AINCRAD_CITY.width*16-W,this.x*16-72))-this.camX)*0.35;
    this.camY += (Math.max(0,Math.min(AINCRAD_CITY.height*16-H,this.y*16-64))-this.camY)*0.35;
    G.aincradPosition={x:this.x,y:this.y,dir:this.dir};
  }
  nearestResident() {
    let best=null,distance=Infinity;
    for(const resident of AINCRAD_CITY.residents){
      const d=Math.abs(resident.x-this.x)+Math.abs(resident.y-this.y);
      if(d<=2 && d<distance){best=resident;distance=d;}
    }
    return best?{...best,distance}:null;
  }
  interactNode(node) { SFX.open(); push(new AincradInteriorScene(node,false)); }
  interactResident(resident) { G.aincradLastResident=resident.id; SFX.open(); push(new AincradInteriorScene(resident,true)); }
  drawTile(x,y,sx,sy) {
    const d=this.districtAt(x,y), bridge=this.onBridge(x,y);
    if (!d && !bridge) return;
    const x0=Math.round(sx),y0=Math.round(sy);
    ctx.fillStyle=bridge?'#8c765c':d.tone;ctx.fillRect(x0,y0,16,16);
    ctx.fillStyle=bridge?'#c0a77d':'rgba(255,235,190,.17)';
    if ((x+y)%3===0) ctx.fillRect(x0+3,y0+4,2,2);
    if ((x+y)%4===0) ctx.fillRect(x0+10,y0+11,3,1);
    if ((x===d?.x || y===d?.y || x===d?.x+d?.w-1 || y===d?.y+d?.h-1) && !bridge) {
      ctx.fillStyle='#4b3e37';ctx.fillRect(x0,y0,16,3);ctx.fillStyle='#e0c18a';ctx.fillRect(x0,y0+3,16,2);
    }
  }
  drawCrownSpire() {
    const x=Math.round(64*16-this.camX),y=Math.round(55*16-this.camY);
    ctx.fillStyle='#3d3030';ctx.fillRect(x-29,y-2,58,43);
    ctx.fillStyle='#a99a82';ctx.fillRect(x-25,y-10,50,48);
    ctx.fillStyle='#d4b76d';ctx.fillRect(x-31,y-14,62,7);
    ctx.fillStyle='#6c4d38';ctx.fillRect(x-20,y-28,40,20);
    ctx.fillStyle='#c6a85e';ctx.fillRect(x-24,y-32,48,6);
    ctx.fillStyle='#5b3e39';ctx.fillRect(x-13,y-45,26,19);
    ctx.fillStyle='#e5c77a';ctx.fillRect(x-16,y-49,32,5);
    ctx.fillStyle='#4b3540';ctx.fillRect(x-5,y-63,10,16);
    ctx.fillStyle='#f2d78b';ctx.fillRect(x-7,y-66,14,4);
    ctx.fillStyle='#f6d77d';ctx.fillRect(x,y-79,2,13);ctx.fillRect(x+2,y-78,10,5);
    ctx.fillStyle='#3a2b2c';ctx.fillRect(x-5,y+17,10,21);
    ctx.fillStyle='#f2d18a';ctx.fillRect(x-17,y-8,5,8);ctx.fillRect(x+12,y-8,5,8);
  }
  drawResident(resident) {
    const x=Math.round(resident.x*16-this.camX),y=Math.round(resident.y*16-this.camY);
    ctx.fillStyle='#332a32';ctx.fillRect(x+3,y+5,9,10);
    ctx.fillStyle='#d6b18a';ctx.fillRect(x+4,y,7,7);
    ctx.fillStyle='#5b3941';ctx.fillRect(x+3,y-2,9,4);
    ctx.fillStyle='#e6c77f';ctx.fillRect(x+1,y+7,2,5);ctx.fillRect(x+12,y+7,2,5);
    ctx.fillStyle='#fff0b2';ctx.fillRect(x+6,y+2,1,1);
  }
  drawBuilding(node) {
    const x=Math.round(node.x*16-this.camX),y=Math.round(node.y*16-this.camY);
    const colors={bank:['#e7cf91','#80603a'],auction_house:['#c99c58','#6c482f'],market:['#b87c49','#5e3929'],guild_hall:['#a8a08d','#45404a'],party_finder:['#a8a08d','#45404a'],raid_registration:['#9b876d','#403a37'],blacksmith:['#ba6b3d','#573026'],crafting_hall:['#b77d55','#553629'],relic_forge:['#8e72aa','#382f4c'],class_trainers:['#a5a3c2','#46415c'],healing:['#8ebf99','#365b48'],inn:['#bd8b57','#583b2b'],flight_master:['#93b4c4','#394e62'],portal_hub:['#9c8bd1','#433b72'],stable:['#a37d55','#513c2b'],tower_lobby:['#d7bc6d','#6c4e25'],tower_archive:['#c7b48c','#63513d'],world_map:['#c7b48c','#63513d'],quest_board:['#b78b5b','#533a29']};
    const [roof,wall]=colors[node.service]||['#b99b6c','#574331'];
    ctx.fillStyle='#3c3028';ctx.fillRect(x-8,y-5,32,27);
    ctx.fillStyle=wall;ctx.fillRect(x-7,y-7,30,25);
    ctx.fillStyle=roof;ctx.fillRect(x-9,y-11,34,9);
    ctx.fillStyle='#e9d49b';ctx.fillRect(x-7,y-12,30,2);
    ctx.fillStyle='#3b2c27';ctx.fillRect(x+4,y+7,7,11);
    ctx.fillStyle='#f6d78a';ctx.fillRect(x-2,y-4,5,5);ctx.fillRect(x+13,y-4,5,5);
    ctx.fillStyle='#30241f';ctx.fillRect(x+6,y-18,4,7);ctx.fillRect(x+15,y-16,3,5);
  }
  draw() {
    fill(0,0,W,H,'#8fc1d9');
    ctx.save();
    for(let i=0;i<8;i++){const x=((i*47-frameN*0.15)%220+220)%220-30,y=14+(i*23)%112;ctx.fillStyle='rgba(255,255,255,.45)';ctx.fillRect(x,y,22,3);ctx.fillRect(x+6,y-2,11,2);}
    for(let ty=Math.floor(this.camY/16);ty<=Math.floor((this.camY+H)/16);ty++)
      for(let tx=Math.floor(this.camX/16);tx<=Math.floor((this.camX+W)/16);tx++) this.drawTile(tx,ty,tx*16-this.camX,ty*16-this.camY);
    this.drawCrownSpire();
    for(const node of AINCRAD_CITY.nodes) this.drawBuilding(node);
    for(const resident of AINCRAD_CITY.residents) this.drawResident(resident);
    const player=typeof worldPortrait==='function'?worldPortrait(G,this.dir,false):null;
    if(player) blit(player,this.x*16-this.camX,this.y*16-this.camY-5);
    else { fill(this.x*16-this.camX+4,this.y*16-this.camY+3,8,10,'#f1d6a5');fill(this.x*16-this.camX+3,this.y*16-this.camY+2,10,4,'#44313a'); }
    const district=this.districtAt(this.x,this.y);
    fill(2,2,156,13,'#171a20');textC('AINCRAD FORTRESS',5,4,'#f4d38b');
    textC(district?district.name:'SKYBRIDGE',154,4,'#e9e1d0',1);
    if(this.near){fill(2,126,156,15,'#171a20');textC('A: '+this.near.name,5,129,'#f4d38b');}
    else {fill(2,126,156,15,'#171a20');textC('D-PAD MOVE  A INTERACT  B EXIT',5,129,'#e9e1d0');}
    ctx.restore();
  }
}

class AincradInteriorScene {
  constructor(place,resident=false){this.opaque=true;this.place=place;this.resident=resident;this.pulse=0;}
  update(){
    if(P('b')||P('start')){SFX.back();removeScene(this);return;}
    if(!P('a'))return;
    if(this.resident){
      return say([this.place.name+': '+this.place.greeting],()=>{
        const svc=this.place.service;
        if(svc==='tower')return towerMenu('tower');
        if(svc==='relic_forge')return say(['The old forge is dormant. Its restoration requires a recovered aether core.','Return when you have recovered one.']);
        return npcService({svc,name:this.place.name});
      },{who:this.place.name});
    }
    const service=this.place.service;
    if(service==='tower_lobby')return towerMenu('tower');
    if(service==='tower_archive')return aincradArchive();
    if(service==='relic_forge')return say(['THE RELIC & RUNE FORGE','The forge is waiting for an aether core.','Speak with Vesper Runebinder after recovering one.']);
    if(service==='world_map')return push(new WorldMap());
    if(service==='quest_board')return push(new SideQuestBoard(G.map,'CROWNWARD NOTICE BOARD'));
    if(service==='crafting_hall')return push(new CraftScene());
    const svc={bank:'bank',auction_house:'auction',market:'vendor',guild_hall:'guild',party_finder:'lfg',raid_registration:'lfg',blacksmith:'blacksmith',inn:'inn',class_trainers:'trainer',healing:'healing',flight_master:'portal',portal_hub:'portal',stable:'stable'}[service];
    if(service==='healing'){const D=derive(G);G.hp=D.hpMax;G.res=resMax(G,D);SFX.heal();saveGame();return say('The sanctuary restores your party.');}
    if(svc)return npcService({svc,name:this.place.name});
    return say(this.place.name);
  }
  draw(){
    const kind=this.place.service;
    const themes={
      bank:['#aa936f','#e0c78d','#5b4936'],auction_house:['#a98b61','#d9b06c','#62432f'],
      market:['#bd9665','#e0c17d','#6d4530'],guild_hall:['#756c68','#c6aa75','#423944'],
      party_finder:['#756c68','#c6aa75','#423944'],raid_registration:['#756c68','#c6aa75','#423944'],
      blacksmith:['#6f4b3c','#c9824e','#382a2b'],crafting_hall:['#9a7658','#d6b17a','#594333'],
      relic_forge:['#544a6c','#b29bd7','#342d4b'],class_trainers:['#797b91','#d0c9a4','#3d4056'],
      healing:['#76957c','#b9d6a7','#3e5c4b'],inn:['#a77d57','#d8b47c','#5b3c2c'],
      flight_master:['#708c9e','#c4d8df','#3b5264'],portal_hub:['#71659b','#c1a9ef','#40365f'],
      stable:['#9b7957','#c8a578','#503a2c'],tower_lobby:['#8a7958','#e1c77c','#55452c'],
      tower_archive:['#91836d','#d7c69f','#514638'],world_map:['#91836d','#d7c69f','#514638'],
      quest_board:['#9b7957','#d0a978','#503a2c']
    };
    const [floor,trim,shadow]=themes[kind]||['#9b7957','#d0a978','#503a2c'];
    fill(0,0,W,H,'#171923');fill(8,8,144,128,shadow);fill(12,12,136,116,floor);
    fill(18,18,124,10,shadow);fill(22,22,116,3,trim);
    fill(18,104,124,15,shadow);fill(22,107,116,7,'#4b342c');
    fill(22,38,28,55,shadow);fill(25,41,22,48,trim);
    fill(110,38,28,55,shadow);fill(113,41,22,48,trim);
    fill(65,30,30,30,shadow);fill(69,34,22,22,trim);
    fill(69,81,22,25,shadow);fill(73,84,14,22,'#3c2b29');
    for(let n=0;n<5;n++){const x=30+n*24;fill(x,30,3,7,trim);fill(x-2,28,7,2,shadow);}
    if(kind==='bank'){fill(112,43,20,42,'#62533f');fill(116,48,12,32,'#d8c18a');fill(120,58,4,4,'#6c583a');}
    else if(kind==='blacksmith'||kind==='relic_forge'){fill(104,78,24,12,'#3a3033');fill(109,73,14,8,trim);fill(113,67,6,7,'#f1a04d');fill(115,63,3,5,'#f7d17b');}
    else if(kind==='guild_hall'||kind==='party_finder'||kind==='raid_registration'){for(let n=0;n<3;n++){const x=42+n*34;fill(x,39,11,26,shadow);fill(x+2,42,7,18,trim);fill(x+4,46,3,10,'#8c4246');}}
    else if(kind==='inn'||kind==='market'){fill(35,75,25,6,shadow);fill(38,70,19,5,trim);fill(99,75,25,6,shadow);fill(102,70,19,5,trim);}
    else if(kind==='portal_hub'||kind==='flight_master'){ctx.strokeStyle=trim;ctx.lineWidth=3;ctx.beginPath();ctx.ellipse(80,67,22,29,0,0,Math.PI*2);ctx.stroke();fill(77,43,6,46,'rgba(155,195,255,.22)');}
    else if(kind==='tower_lobby'){fill(61,38,38,53,'#493c32');fill(67,43,26,43,'#d1b56e');fill(76,51,8,35,'#493b37');fill(69,42,22,4,'#f0d58b');}
    else if(kind==='healing'){fill(67,45,26,34,'#9fc6a4');fill(74,51,12,22,'#e3f0d1');fill(78,47,4,30,'#e3f0d1');}
    else if(kind==='class_trainers'){for(let n=0;n<3;n++){const x=35+n*45;fill(x,66,4,28,shadow);fill(x-5,63,14,4,trim);}}
    else if(kind==='stable'){fill(35,48,28,42,'#6d5037');fill(40,53,18,32,'#c49a63');fill(100,48,28,42,'#6d5037');fill(105,53,18,32,'#c49a63');}
    else if(kind==='tower_archive'||kind==='world_map'||kind==='quest_board'){fill(105,40,27,43,'#594936');for(let n=0;n<4;n++)fill(109,44+n*9,19,2,trim);}
    fill(4,2,152,24,'#10131b');textC(this.place.name,80,5,'#f1d28b');
    textC(this.resident?this.place.title:'AINCRAD CITY INTERIOR',80,15,'#e4d4b7');
    if(this.resident){fill(57,42,46,34,'#44313a');fill(62,47,36,25,'#c29a68');fill(69,38,22,15,'#6a4c46');fill(75,52,10,18,'#352b32');}
    else {fill(69,38,22,38,'#76533b');fill(74,44,12,32,'#3c2a28');}
    fill(7,116,146,25,'#11151d');textC(this.resident?'A: SPEAK  B: RETURN':'A: USE SERVICE  B: EXIT',80,126,'#f1d28b',1);
  }
}

// Entering a tower floor or dungeon from the city (the Ascension Lift, a resident) closes the city screens and the
// menus they were opened from, so the floor is not left hidden underneath them.
if (typeof enterInstance === 'function' && typeof scenes !== 'undefined') {
  const enterInstance0 = enterInstance;
  enterInstance = function () {
    if (scenes.some(s => s instanceof AincradCityScene || s instanceof AincradInteriorScene)) {
      const field = typeof Field === 'function' ? scenes.findIndex(s => s instanceof Field) : -1;
      for (const s of scenes.slice(field + 1)) removeScene(s);
    }
    return enterInstance0.apply(this, arguments);
  };
}
globalThis.GBQAincradCity = { definition: AINCRAD_CITY, Scene: AincradCityScene, InteriorScene: AincradInteriorScene, regions: AINCRAD_REGIONS, floor: aincradFloor, open: () => push(new AincradCityScene()) };
Object.assign(globalThis, { aincradFloor, aincradFloorTheme, aincradFloorBanner, aincradArchive });
