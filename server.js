'use strict';

const express = require('express');
const http = require('node:http');
const path = require('node:path');
const { Server } = require('socket.io');

const PORT = Number(process.env.PORT) || 3000;
const decks = {
  berserker: { name: 'เบอร์เซิร์กเกอร์', cards: [['ขวานคลั่ง', 'attack', 2], ['ฟันหนักหน่วง', 'attack', 3], ['ตั้งการ์ด', 'defense', 2], ['กวาดวงกว้าง', 'splash', 1], ['ฮึดสู้', 'heal', 2], ['โจมตีฉับพลัน', 'attack', 1]] },
  arcanist: { name: 'อาร์คานิสต์', cards: [['ลูกไฟอาคม', 'attack', 2], ['สายฟ้า', 'splash', 1], ['เกราะผลึก', 'defense', 2], ['ดูดพลัง', 'heal', 2], ['ระเบิดเวท', 'attack', 3], ['สะกดจิต', 'skip', 1]] },
  shadow: { name: 'ชาโดว์เบลด', cards: [['แทงจากเงา', 'attack', 2], ['มีดบิน', 'attack', 1], ['ก้าวพริบตา', 'defense', 2], ['พิษร้าย', 'attack', 2], ['ฟื้นตัว', 'heal', 2], ['โจมตีซ้ำ', 'attack', 3]] },
  guardian: { name: 'การ์เดียน', cards: [['กระแทกโล่', 'attack', 1], ['โล่พิทักษ์', 'defense', 3], ['ฟื้นฟู', 'heal', 3], ['ค้อนศักดิ์สิทธิ์', 'attack', 2], ['กำแพงแสง', 'defense', 2], ['ทุบพื้น', 'splash', 1]] }
};
const deckIds = Object.keys(decks);

function createGameServer(options = {}) {
  const app = express();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: options.corsOrigin || true } });
  const rooms = new Map();
  const timers = new Set();
  const staticDir = path.join(__dirname, 'public');

  app.disable('x-powered-by');
  app.use(express.static(staticDir, { extensions: ['html'] }));
  app.get('/health', (_req, res) => res.json({ ok: true, service: 'dungeon-mayhem-online', version: '1.0.0', rooms: rooms.size }));

  function schedule(fn, delay) {
    const timer = setTimeout(() => { timers.delete(timer); fn(); }, delay);
    timers.add(timer);
  }
  function makeCode() {
    let value;
    do { value = Array.from({ length: 6 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[Math.floor(Math.random() * 32)]).join(''); }
    while (rooms.has(value));
    return value;
  }
  function cleanName(value, fallback = 'Player', max = 18) {
    const name = String(value || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, max);
    return name || fallback;
  }
  function makePlayer(id, name, deckId, host = false, bot = false) {
    return { id, name: cleanName(name), deckId: decks[deckId] ? deckId : 'berserker', host, bot, hp: 10, hand: [], shield: 0 };
  }
  function publicRoom(room) {
    return { code: room.code, name: room.name, maxPlayers: room.maxPlayers, started: room.started,
      players: room.players.map(p => ({ id: p.id, name: p.name, host: p.host, deckId: p.deckId, bot: p.bot })) };
  }
  function snapshot(room, viewerId) {
    return { code: room.code,
      players: room.players.map(p => ({ id: p.id, name: p.name, deckId: p.deckId, host: !!p.host,
        hp: p.hp, shield: p.shield, hand: p.id === viewerId ? p.hand.map((card, index) => ({ ...card, index })) : undefined,
        bot: p.bot, alive: p.hp > 0 })),
      turn: room.turn, activeId: room.players[room.turn]?.id || null, started: room.started,
      log: room.log.slice(-8), winner: room.winner };
  }
  function emitGame(room) {
    for (const player of room.players) if (!player.bot) io.to(player.id).emit('game:update', snapshot(room, player.id));
  }
  function draw(player) {
    const deck = decks[player.deckId] || decks.berserker;
    const card = deck.cards[Math.floor(Math.random() * deck.cards.length)];
    return { name: card[0], type: card[1], power: card[2], deck: player.deckId };
  }
  function living(room) { return room.players.filter(p => p.hp > 0); }
  function startGame(room) {
    room.players.forEach(player => { player.hp = 10; player.shield = 0; player.hand = Array.from({ length: 4 }, () => draw(player)); });
    room.turn = 0;
    room.started = true;
    room.winner = null;
    room.log = ['เริ่มการต่อสู้! ผู้เล่นทุกคนมี HP 10'];
  }
  function finishIfNeeded(room) {
    const survivors = living(room);
    if (survivors.length > 1) return false;
    room.winner = survivors[0]?.name || 'ไม่มีผู้ชนะ';
    room.log.push(`🏆 ${room.winner} เป็นผู้ชนะ!`);
    emitGame(room);
    return true;
  }
  function nextTurn(room) {
    if (finishIfNeeded(room)) return;
    for (let i = 0; i < room.players.length; i++) {
      room.turn = (room.turn + 1) % room.players.length;
      if (room.players[room.turn]?.hp > 0) break;
    }
    emitGame(room);
    if (room.started && !room.winner && room.players[room.turn]?.bot) schedule(() => botTurn(room), 700);
  }
  function playCard(room, player, index, targetId) {
    if (!room.started || room.winner || room.players[room.turn] !== player || player.hp <= 0) return { ok: false, error: 'ยังไม่ใช่เทิร์นของคุณ' };
    if (!Number.isInteger(index) || index < 0 || index >= player.hand.length) return { ok: false, error: 'ไม่พบการ์ดใบนี้' };
    const card = player.hand[index];
    const opponents = living(room).filter(p => p !== player);
    const needsTarget = card.type === 'attack' || card.type === 'skip';
    const target = targetId ? opponents.find(p => p.id === targetId) : opponents.length === 1 ? opponents[0] : null;
    if (needsTarget && !target) return { ok: false, error: 'กรุณาเลือกเป้าหมายที่ยังมีชีวิต' };

    player.hand.splice(index, 1);
    let message;
    if (card.type === 'attack' || card.type === 'skip') {
      const blocked = Math.min(target.shield, card.power);
      target.shield -= blocked;
      const damage = card.power - blocked;
      target.hp = Math.max(0, target.hp - damage);
      message = `${player.name} ใช้ ${card.name} โจมตี ${target.name} ${damage} ดาเมจ`;
    } else if (card.type === 'splash') {
      for (const opponent of opponents) {
        const blocked = Math.min(opponent.shield, card.power);
        opponent.shield -= blocked;
        opponent.hp = Math.max(0, opponent.hp - (card.power - blocked));
      }
      message = `${player.name} ใช้ ${card.name} โจมตีผู้เล่นอื่นทุกคน ${card.power} ดาเมจ`;
    } else if (card.type === 'defense') {
      player.shield += card.power;
      message = `${player.name} ใช้ ${card.name} เพิ่มเกราะ ${card.power}`;
    } else if (card.type === 'heal') {
      const healed = Math.min(card.power, 10 - player.hp);
      player.hp += healed;
      message = `${player.name} ใช้ ${card.name} ฟื้นฟู ${healed} HP`;
    } else {
      return { ok: false, error: 'การ์ดชนิดนี้ยังไม่รองรับ' };
    }
    player.hand.push(draw(player));
    room.log.push(message);
    nextTurn(room);
    return { ok: true };
  }
  function botTurn(room) {
    if (!room.started || room.winner || !room.players[room.turn]?.bot) return;
    const player = room.players[room.turn];
    const opponents = living(room).filter(p => p !== player);
    if (!opponents.length) return finishIfNeeded(room);
    let index = player.hand.findIndex(c => c.type === 'heal' && player.hp <= 7);
    if (index < 0 && player.shield <= 0) index = player.hand.findIndex(c => c.type === 'defense');
    if (index < 0 && opponents.length >= 3) index = player.hand.findIndex(c => c.type === 'splash');
    if (index < 0) index = player.hand.findIndex(c => c.type === 'attack' || c.type === 'skip');
    if (index < 0) index = player.hand.findIndex(c => c.type === 'heal' || c.type === 'defense' || c.type === 'splash');
    if (index < 0) index = 0;
    const target = opponents.sort((a, b) => (a.hp + a.shield) - (b.hp + b.shield))[0];
    const result = playCard(room, player, index, target?.id);
    if (!result.ok) { room.log.push(`${player.name} ข้ามเทิร์น`); nextTurn(room); }
  }
  function removePlayer(socket) {
    const code = socket.data.roomCode;
    if (!code) return;
    socket.data.roomCode = null;
    socket.leave(code);
    const room = rooms.get(code);
    if (!room) return;
    const index = room.players.findIndex(p => p.id === socket.id);
    if (index < 0) return;
    room.players.splice(index, 1);
    if (!room.players.some(p => !p.bot)) { rooms.delete(code); return; }
    if (!room.players.some(p => p.host)) {
      const nextHost = room.players.find(p => !p.bot);
      if (nextHost) nextHost.host = true;
    }
    if (room.started) {
      if (index < room.turn) room.turn--;
      if (room.turn >= room.players.length) room.turn = 0;
      if (living(room).length <= 1) finishIfNeeded(room);
      else {
        while (room.players[room.turn] && room.players[room.turn].hp <= 0) room.turn = (room.turn + 1) % room.players.length;
        emitGame(room);
        if (room.players[room.turn]?.bot) schedule(() => botTurn(room), 700);
      }
    } else io.to(code).emit('room:update', publicRoom(room));
  }

  io.on('connection', socket => {
    socket.on('room:create', (data = {}, callback = () => {}) => {
      removePlayer(socket);
      const maxPlayers = Math.max(2, Math.min(6, Number(data.maxPlayers) || 6));
      const player = makePlayer(socket.id, data.playerName, data.deckId, true);
      const room = { code: makeCode(), name: cleanName(data.roomName, 'Dungeon Room', 28), maxPlayers,
        players: [player], started: false, turn: 0, log: [], winner: null };
      rooms.set(room.code, room);
      socket.join(room.code);
      socket.data.roomCode = room.code;
      callback({ ok: true, room: publicRoom(room) });
    });
    socket.on('room:join', (data = {}, callback = () => {}) => {
      const room = rooms.get(String(data.code || '').trim().toUpperCase());
      if (!room) return callback({ ok: false, error: 'ไม่พบห้องนี้' });
      if (room.started) return callback({ ok: false, error: 'เกมเริ่มไปแล้ว' });
      if (room.players.length >= room.maxPlayers) return callback({ ok: false, error: 'ห้องเต็มแล้ว' });
      removePlayer(socket);
      const player = makePlayer(socket.id, data.playerName, data.deckId);
      room.players.push(player);
      socket.join(room.code);
      socket.data.roomCode = room.code;
      io.to(room.code).emit('room:update', publicRoom(room));
      callback({ ok: true, room: publicRoom(room) });
    });
    socket.on('room:start', (data = {}, callback = () => {}) => {
      const room = rooms.get(socket.data.roomCode);
      if (!room || !room.players.some(p => p.id === socket.id && p.host)) return callback({ ok: false, error: 'เฉพาะเจ้าของห้องเริ่มเกมได้' });
      if (room.started) return callback({ ok: false, error: 'เกมเริ่มแล้ว' });
      const bots = Math.max(0, Math.min(5, Number(data.bots) || 0));
      if (bots > room.maxPlayers - room.players.length) return callback({ ok: false, error: 'จำนวนบอทเกินช่องว่างในห้อง' });
      while (room.players.filter(p => p.bot).length < bots) {
        const n = room.players.length;
        room.players.push(makePlayer(`bot-${room.code}-${n}`, `บอท ${n}`, deckIds[n % deckIds.length], false, true));
      }
      if (room.players.length < 2) return callback({ ok: false, error: 'ต้องมีผู้เล่นอย่างน้อย 2 คน' });
      startGame(room);
      callback({ ok: true });
      emitGame(room);
      if (room.players[room.turn]?.bot) schedule(() => botTurn(room), 700);
    });
    socket.on('game:solo', (data = {}, callback = () => {}) => {
      removePlayer(socket);
      const player = makePlayer(socket.id, data.playerName, data.deckId, true);
      const room = { code: makeCode(), name: 'Solo Battle', maxPlayers: 6, players: [player], started: false, turn: 0, log: [], winner: null };
      rooms.set(room.code, room);
      socket.join(room.code);
      socket.data.roomCode = room.code;
      const botCount = Math.max(1, Math.min(5, Number(data.bots) || 3));
      for (let i = 0; i < botCount; i++) room.players.push(makePlayer(`bot-${room.code}-${i}`, ['บอทนักรบ', 'บอทจอมเวท', 'บอทนักฆ่า', 'บอทผู้พิทักษ์', 'บอท'][i], deckIds[(i + 1) % deckIds.length], false, true));
      startGame(room);
      callback({ ok: true });
      emitGame(room);
      if (room.players[room.turn]?.bot) schedule(() => botTurn(room), 700);
    });
    socket.on('game:play', (data = {}, callback = () => {}) => {
      const room = rooms.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === socket.id);
      if (!room || !player) return callback({ ok: false, error: 'ไม่พบเกม' });
      callback(playCard(room, player, Number(data.index), data.targetId));
    });
    socket.on('game:rematch', (_data = {}, callback = () => {}) => {
      const room = rooms.get(socket.data.roomCode);
      const player = room?.players.find(p => p.id === socket.id);
      if (!room || !player || !player.host) return callback({ ok: false, error: 'เฉพาะเจ้าของห้องเริ่มเกมใหม่ได้' });
      if (!room.winner) return callback({ ok: false, error: 'เกมยังไม่จบ' });
      startGame(room);
      callback({ ok: true });
      emitGame(room);
      if (room.players[room.turn]?.bot) schedule(() => botTurn(room), 700);
    });
    socket.on('room:leave', () => removePlayer(socket));
    socket.on('disconnect', () => removePlayer(socket));
  });

  return { app, server, io, rooms, listen: (port = PORT) => new Promise(resolve => server.listen(port, () => resolve(server.address().port))), close: async () => {
    for (const timer of timers) clearTimeout(timer);
    timers.clear();
    await new Promise(resolve => io.close(() => resolve()));
  } };
}

if (require.main === module) {
  const gameServer = createGameServer();
  gameServer.server.listen(PORT, () => console.log(`Dungeon Mayhem Online listening on ${PORT}`));
}

module.exports = { createGameServer };
