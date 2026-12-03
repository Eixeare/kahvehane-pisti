'use strict';
// Kahvehane Pişti online sunucusu: oda kodu, 4 koltuk, boş koltuğa bot, yeniden bağlanma.
// Kartlar ve kurallar sunucuda tutulur; her oyuncuya yalnızca kendi eli gönderilir.
const http = require('http'), fs = require('fs'), path = require('path'), crypto = require('crypto');
const { WebSocketServer } = require('ws');
const Pisti = require('./engine.js');

const PORT = process.env.PORT || 3000;
const SPEED = Number(process.env.SPEED || 1);           // test için beklemeleri kısaltır
const INDEX_PATHS = [path.join(__dirname, 'index.html'), path.join(__dirname, 'public', 'index.html')];
const INDEX_FILE = INDEX_PATHS.find(p => fs.existsSync(p));
if (!INDEX_FILE) { console.error('index.html bulunamadı. Dosyayı server.js ile aynı klasöre koy.'); process.exit(1); }
const INDEX = fs.readFileSync(INDEX_FILE);
const CHAT = ['Selamünaleyküm', 'Eline sağlık ortak', 'Şansa bak!', 'Hadi be abi!', 'Çaylar benden'];
const REPLY = [['Aleykümselam!', 'Hoş geldin, otur.'], ['Sağ ol, daha dur.', 'Biz bu işi biliriz.'],
  ['Şans değil, ustalık.', 'Kıskanma, oyna.'], ['Acele işe şeytan karışır.', 'Çayını iç, sabret.'], ['Eyvallah!', 'Demli olsun.']];
const BOT_NAMES = ['Rıza', 'Hasan Abi', 'Cemal Dayı'];
const ORDER = [0, 2, 1, 3];                                // 2. oyuncu ortak olur (karşı koltuk)
const TURN_LIMIT = 30000, ROUND_GAP = 14000, MATCH_GAP = 20000;
const rooms = new Map();
const T = ms => Math.max(0, ms * SPEED);

const server = http.createServer((req, res) => {
  if (req.url === '/healthz') { res.writeHead(200); return res.end('ok'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-cache' });
  res.end(INDEX);
});
const wss = new WebSocketServer({ server, maxPayload: 2048 });

const send = (ws, o) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };
const clean = s => String(s || '').replace(/[\u0000-\u001f<>&"']/g, '').trim().slice(0, 16);
const mapTeams = (room, me) => [room.totals[me % 2], room.totals[1 - me % 2]];

function newCode() {
  const A = 'ABCDEFGHJKLMNPRSTUVYZ';
  for (;;) { let c = ''; for (let i = 0; i < 4; i++) c += A[Math.floor(Math.random() * A.length)]; if (!rooms.has(c)) return c; }
}
function lobbyMsg(room) {
  return { t: 'lobby', room: room.code, host: room.host, phase: room.phase,
    seats: room.seats.map(s => s && { name: s.name, bot: !!s.bot, on: !!s.bot || !!s.ws }) };
}
const broadcast = (room, fn) => room.seats.forEach((s, i) => { if (s && s.ws) send(s.ws, fn(i)); });
const humans = room => room.seats.filter(s => s && !s.bot);

// Oyuncunun gördüğü masa: kendi eli açık, diğerlerinin eli ve yerdeki gizli kartlar boş (null).
function viewFor(room, me) {
  const g = room.game, my = me % 2, hid = n => Array.from({ length: n }, () => null), rot = s => (s - me + 4) % 4;
  return {
    deck: hid(g.deck.length),
    pile: g.pile.map((c, i) => i < g.hidden ? null : c), hidden: g.hidden,
    hands: [0, 1, 2, 3].map(l => { const s = (l + me) % 4; return s === me ? g.hands[s] : hid(g.hands[s].length); }),
    won: [g.won[my], g.won[1 - my]], pisti: [g.pisti[my], g.pisti[1 - my]],
    turn: rot(g.turn), dealer: rot(g.dealer), last: g.last === null ? null : rot(g.last),
    seen: [], over: g.over, deals: g.deals,
    names: [0, 1, 2, 3].map(l => room.seats[(l + me) % 4].name),
  };
}
function evFor(r, me) {
  return { card: r.card, player: (r.player - me + 4) % 4, captured: r.captured ? r.captured.length : null,
    pisti: r.pisti, dealt: r.dealt, leftover: r.leftover ? { team: r.leftover.team === me % 2 ? 0 : 1, n: r.leftover.cards.length } : null };
}

function join(room, ws, name) {
  const i = ORDER.find(k => !room.seats[k]);
  room.seats[i] = { name, token: crypto.randomUUID(), ws };
  if (room.host < 0) room.host = i;
  attach(room, i, ws);
}
function attach(room, i, ws) {
  const s = room.seats[i];
  if (s.ws && s.ws !== ws) { s.ws.room = null; try { s.ws.close(); } catch (e) {} }
  s.ws = ws; ws.room = room; ws.seat = i;
  clearTimeout(room.cleanup);
  send(ws, { t: 'joined', room: room.code, seat: i, token: s.token, host: room.host });
  if (room.phase !== 'lobby' && room.game) {
    send(ws, { t: 'sync', phase: room.phase, view: viewFor(room, i), prior: mapTeams({ totals: room.prior }, i) });
  }
  broadcast(room, () => lobbyMsg(room));
  if (room.phase === 'play' && room.game && !room.game.over && room.game.turn === i) scheduleTurn(room);
}
function detach(ws) {
  const room = ws.room; if (!room) return;
  const s = room.seats[ws.seat];
  if (s && s.ws === ws) {
    s.ws = null;
    if (room.phase === 'lobby') {
      room.seats[ws.seat] = null;
      if (room.host === ws.seat) { const n = room.seats.findIndex(x => x && !x.bot); room.host = n; }
    }
  }
  if (!humans(room).some(h => h.ws)) {
    if (room.phase === 'lobby') return closeRoom(room);
    clearTimeout(room.cleanup); room.cleanup = setTimeout(() => closeRoom(room), 120000);
  }
  broadcast(room, () => lobbyMsg(room));
  if (room.phase === 'play' && room.game && room.game.turn === ws.seat) scheduleTurn(room);
}
function closeRoom(room) { clearTimeout(room.timer); clearTimeout(room.cleanup); clearTimeout(room.next); rooms.delete(room.code); }

function startGame(room) {
  let k = 0;
  for (let i = 0; i < 4; i++) if (!room.seats[i]) room.seats[i] = { name: BOT_NAMES[k++], bot: true };
  room.totals = [0, 0]; room.prior = [0, 0]; room.dealer = 3;
  newRound(room);
}
function newRound(room) {
  room.dealer = (room.dealer + 1) % 4;
  room.game = Pisti.newRound(room.dealer);
  room.phase = 'play';
  room.busyUntil = Date.now() + T(7000);
  broadcast(room, me => ({ t: 'round', view: viewFor(room, me), totals: mapTeams(room, me) }));
  scheduleTurn(room);
}
function scheduleTurn(room) {
  clearTimeout(room.timer);
  const g = room.game; if (!g || g.over || room.phase !== 'play') return;
  const seat = g.turn, s = room.seats[seat], wait = Math.max(0, room.busyUntil - Date.now());
  const delay = s.bot ? wait + T(1200 + Math.random() * 900) : wait + (s.ws ? T(TURN_LIMIT) : T(3000));
  room.timer = setTimeout(() => doMove(room, seat, Pisti.botChoose(g, seat)), delay);
}
function doMove(room, seat, id) {
  const g = room.game;
  if (!g || g.over || room.phase !== 'play' || g.turn !== seat || !g.hands[seat].some(c => c.id === id)) return false;
  clearTimeout(room.timer);
  const r = Pisti.play(g, seat, id);
  const busy = 700 + (r.captured ? 1500 : 0) + (r.pisti ? 1100 : 0) + (r.leftover ? 1800 : 0) + (r.dealt ? 2400 : 0);
  room.busyUntil = Date.now() + T(busy);
  broadcast(room, me => ({ t: 'move', ev: evFor(r, me), view: viewFor(room, me) }));
  if (g.over) endRound(room); else scheduleTurn(room);
  return true;
}
function endRound(room) {
  room.phase = 'over';
  room.prior = [...room.totals];
  broadcast(room, me => ({ t: 'over', view: viewFor(room, me), prior: mapTeams({ totals: room.prior }, me) }));
  const s = Pisti.score(room.game);
  room.totals = [room.totals[0] + s[0].total, room.totals[1] + s[1].total];
  const done = Math.max(...room.totals) >= 101 && room.totals[0] !== room.totals[1];
  clearTimeout(room.next);
  room.next = setTimeout(() => { if (done) room.totals = [0, 0]; room.prior = [...room.totals]; newRound(room); }, T(done ? MATCH_GAP : ROUND_GAP));
}

function handle(ws, m) {
  switch (m.t) {
    case 'create': {
      if (ws.room || rooms.size >= 300) return send(ws, { t: 'error', msg: 'Şu an oda açılamıyor' });
      const room = { code: newCode(), seats: [null, null, null, null], host: -1, phase: 'lobby', game: null,
        totals: [0, 0], prior: [0, 0], dealer: 3, busyUntil: 0 };
      rooms.set(room.code, room); join(room, ws, clean(m.name) || 'Oyuncu'); break;
    }
    case 'join': {
      const room = rooms.get(String(m.room || '').toUpperCase().slice(0, 4));
      if (!room) return send(ws, { t: 'error', msg: 'Böyle bir oda yok' });
      const idx = m.token ? room.seats.findIndex(s => s && !s.bot && s.token === m.token) : -1;
      if (idx >= 0) { ws.room = null; return attach(room, idx, ws); }
      if (ws.room) return;
      if (room.phase !== 'lobby') return send(ws, { t: 'error', msg: 'Bu odada oyun başlamış' });
      if (room.seats.filter(Boolean).length >= 4) return send(ws, { t: 'error', msg: 'Oda dolu' });
      join(room, ws, clean(m.name) || 'Oyuncu'); break;
    }
    case 'start': {
      const room = ws.room;
      if (!room || room.phase !== 'lobby' || room.host !== ws.seat) return;
      startGame(room); break;
    }
    case 'play': {
      const room = ws.room; if (!room) return;
      if (!doMove(room, ws.seat, String(m.id))) send(ws, { t: 'error', msg: 'Şimdi bu kartı atamazsın' }); break;
    }
    case 'chat': {
      const room = ws.room, i = Number(m.i); if (!room || !(i >= 0 && i < CHAT.length)) return;
      const now = Date.now(); if (now - (ws.lastChat || 0) < 1200) return; ws.lastChat = now;
      broadcast(room, () => ({ t: 'chat', seat: ws.seat, i, text: CHAT[i] }));
      const bots = room.seats.map((s, k) => s && s.bot ? k : -1).filter(k => k >= 0);
      if (bots.length && Math.random() < 0.7) {
        const b = bots[Math.floor(Math.random() * bots.length)], rep = REPLY[i][Math.floor(Math.random() * 2)];
        setTimeout(() => { if (rooms.has(room.code)) broadcast(room, () => ({ t: 'chat', seat: b, text: rep })); }, T(900 + Math.random() * 700));
      }
      break;
    }
  }
}

wss.on('connection', ws => {
  ws.alive = true; ws.on('pong', () => { ws.alive = true; });
  ws.on('message', raw => {
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    try { handle(ws, m); } catch (e) { console.error(e); send(ws, { t: 'error', msg: 'Bir hata oluştu' }); }
  });
  ws.on('close', () => detach(ws));
  ws.on('error', () => {});
});
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 25000).unref();

if (require.main === module) server.listen(PORT, () => console.log('Kahvehane Pişti sunucusu: http://localhost:' + PORT));
module.exports = { server, rooms };
