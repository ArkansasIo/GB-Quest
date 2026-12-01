// Aincrad Fortress — playable floating capital scene.
'use strict';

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
    if (x >= 61 && x <= 67 && y >= 53 && y <= 59) return true; // central Crown Spire footprint\n    return AINCRAD_CITY.nodes.some(n => Math.abs(n.x-x) <= 1 && Math.abs(n.y-y) <= 1);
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
      const node = this.near || this.nearestNode();
      if (!node) { say('There is no service close enough to interact with.'); return; }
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
    this.near=this.nearestNode();
    this.camX += (Math.max(0,Math.min(AINCRAD_CITY.width*16-W,this.x*16-72))-this.camX)*0.35;
    this.camY += (Math.max(0,Math.min(AINCRAD_CITY.height*16-H,this.y*16-64))-this.camY)*0.35;
    G.aincradPosition={x:this.x,y:this.y,dir:this.dir};
  }
  interactNode(node) {
    SFX.open();
    const svc = {
      bank:'bank', auction_house:'auction', market:'vendor', guild_hall:'guild',
      party_finder:'lfg', raid_registration:'lfg', blacksmith:'blacksmith',
      inn:'inn', class_trainers:'trainer', healing:'healing', flight_master:'portal',
      portal_hub:'portal', stable:'stable', tower_lobby:'tower', world_map:'world_map',
      quest_board:'quest_board', crafting_hall:'crafting', relic_forge:'relic_forge',
      tower_archive:'tower_archive',
    }[node.service];
    if (svc === 'tower') return towerMenu('tower');
    if (svc === 'world_map') return push(new WorldMap());
    if (svc === 'healing') {
      const D=derive(G); G.hp=D.hpMax; G.res=resMax(G,D); SFX.heal(); saveGame(); return say('The sanctuary restores your party.');
    }
    if (svc === 'quest_board') return push(new SideQuestBoard(G.map,'CROWNWARD NOTICE BOARD'));
    if (svc === 'crafting') return push(new CraftScene());
    if (svc === 'relic_forge') return say('The Relic and Rune Forge is being prepared for its full service interface.');
    if (svc === 'tower_archive') return say(['AINCRAD FLOOR ARCHIVE','100 floors. Ten regions. Guardians every tenth floor.','The Ascension Lift opens the highest unlocked checkpoint.']);
    if (svc) return npcService({svc,name:node.name});
    say(node.name);
  }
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
  drawCrownSpire() {\n    const x=Math.round(64*16-this.camX),y=Math.round(55*16-this.camY);\n    ctx.fillStyle='#3d3030';ctx.fillRect(x-29,y-2,58,43);\n    ctx.fillStyle='#a99a82';ctx.fillRect(x-25,y-10,50,48);\n    ctx.fillStyle='#d4b76d';ctx.fillRect(x-31,y-14,62,7);\n    ctx.fillStyle='#6c4d38';ctx.fillRect(x-20,y-28,40,20);\n    ctx.fillStyle='#c6a85e';ctx.fillRect(x-24,y-32,48,6);\n    ctx.fillStyle='#5b3e39';ctx.fillRect(x-13,y-45,26,19);\n    ctx.fillStyle='#e5c77a';ctx.fillRect(x-16,y-49,32,5);\n    ctx.fillStyle='#4b3540';ctx.fillRect(x-5,y-63,10,16);\n    ctx.fillStyle='#f2d78b';ctx.fillRect(x-7,y-66,14,4);\n    ctx.fillStyle='#f6d77d';ctx.fillRect(x,y-79,2,13);ctx.fillRect(x+2,y-78,10,5);\n    ctx.fillStyle='#3a2b2c';ctx.fillRect(x-5,y+17,10,21);\n    ctx.fillStyle='#f2d18a';ctx.fillRect(x-17,y-8,5,8);ctx.fillRect(x+12,y-8,5,8);\n  }\n  drawBuilding(node) {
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
    this.drawCrownSpire();\n    for(const node of AINCRAD_CITY.nodes) this.drawBuilding(node);
    const player=typeof worldPortrait==='function'?worldPortrait(G,this.dir,(this.step>>1)%2,false):null;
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

globalThis.GBQAincradCity = { definition: AINCRAD_CITY, Scene: AincradCityScene, open: () => push(new AincradCityScene()) };
