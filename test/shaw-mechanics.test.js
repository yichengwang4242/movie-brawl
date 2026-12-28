"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  createAdventureStageGame,
  placeCard,
  runBeat,
} = require("../test-support/adventure-test-helpers.js");
const adventure = require("../shaw-adventure.js");

test("邵氏八种头目机制均按关卡规则改变战局", () => {
  const inn = createAdventureStageGame(adventure, 0);
  inn.players.enemy.board = [];
  runBeat(inn);
  assert.equal(inn.players.enemy.board[0].role, "山寨喽啰");

  const guillotine = createAdventureStageGame(adventure, 1);
  guillotine.players.player.board = [];
  const marked = placeCard(guillotine, "player", { health: 3 });
  runBeat(guillotine, 2);
  assert.equal(marked.currentHealth, 2);

  const swallow = createAdventureStageGame(adventure, 2);
  swallow.players.enemy.board = [];
  runBeat(swallow, 2);
  assert.equal(swallow.players.enemy.board[0].role, "燕影");

  const venoms = createAdventureStageGame(adventure, 3);
  venoms.players.enemy.board = [];
  runBeat(venoms, 2);
  assert.equal(venoms.players.enemy.board[0].role, "毒门伏兵");
  assert.ok(venoms.players.enemy.board[0].keywords.includes("reflect"));

  const blade = createAdventureStageGame(adventure, 4);
  blade.players.enemy.health = 18;
  runBeat(blade);
  assert.equal(blade.players.enemy.weapon.role, "断刃");

  const arm = createAdventureStageGame(adventure, 5);
  arm.players.enemy.board = [];
  const trainee = placeCard(arm, "enemy", { attack: 2 });
  runBeat(arm, 2);
  assert.equal(trainee.currentAttack, 3);

  const lotus = createAdventureStageGame(adventure, 6);
  lotus.players.enemy.board = [];
  runBeat(lotus);
  assert.equal(lotus.players.enemy.board[0].role, "白莲香众");

  const chambers = createAdventureStageGame(adventure, 7);
  chambers.players.enemy.board = [];
  runBeat(chambers);
  assert.equal(chambers.players.enemy.board[0].role, "木人桩");
  assert.ok(chambers.players.enemy.board[0].keywords.includes("taunt"));
});
