"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createGame, performAction } = require("../server/game-engine.js");
const { MatchSandbox } = require("../server/game/ai/match-sandbox.js");
const { TurnPlanner } = require("../server/game/ai/turn-planner.js");
const { baseRole, placeCard } = require("../test-support/adventure-test-helpers.js");
const {
  beginnerTurn,
  practiceMatch,
  winRate,
} = require("../test-support/practice-players.js");

// A hard match with empty boards and hands, set to give the enemy `mana`.
function setUp({ mana = 0 } = {}) {
  const game = createGame({ seed: 5, difficulty: "hard" });
  const { player, enemy } = game.players;
  player.hand = [];
  enemy.hand = [];
  // Nothing useful to draw, so only the cards named by a test matter.
  enemy.deck = enemy.deck.map(() => ({ ...baseRole({ cost: 10 }), role: "候场" }));
  enemy.maxMana = mana - 1;
  return { game, player, enemy };
}

function giveCard(game, overrides) {
  const card = game.cards.createInstance(baseRole(overrides));
  game.players.enemy.hand.push(card);
  return card;
}

function endTurn(game) {
  performAction(game, { type: "END_TURN" });
  return game;
}

// A real mid-game position with the enemy to act.
function midGame(seed, turns = 5) {
  const game = createGame({ seed, difficulty: "hard" });
  for (let turn = 0; turn < turns && game.phase === "playing"; turn += 1) {
    beginnerTurn(game);
    if (game.phase === "playing") endTurn(game);
  }
  if (game.phase === "playing") game.state.beginTurn("enemy", game.cards);
  return game;
}

test("困难 AI 先清掉嘲讽再完成斩杀", () => {
  const { game, player, enemy } = setUp();
  player.health = 5;
  placeCard(game, "player", { attack: 1, health: 2, keywords: ["taunt"] });
  placeCard(game, "enemy", { attack: 5, health: 2 });
  placeCard(game, "enemy", { attack: 2, health: 5 });
  endTurn(game);
  assert.equal(game.winner, "enemy");
  assert.equal(enemy.health, 30);
});

test("困难 AI 会把手牌伤害算进斩杀", () => {
  const { game, player } = setUp({ mana: 3 });
  player.health = 7;
  placeCard(game, "enemy", { attack: 4, health: 4 });
  placeCard(game, "player", { attack: 4, health: 4 });
  // A sturdier character costs the same but does not win this turn.
  giveCard(game, { role: "壮汉", cost: 3, attack: 5, health: 6 });
  giveCard(game, {
    role: "爆破",
    type: "spell",
    cost: 3,
    attack: 0,
    health: 0,
    effects: [{ type: "damageEnemyHero", amount: 3 }],
  });
  endTurn(game);
  assert.equal(game.winner, "enemy");
});

test("困难 AI 面对致命场面时选择防守", () => {
  const { game, enemy } = setUp({ mana: 3 });
  enemy.health = 5;
  placeCard(game, "player", { attack: 6, health: 6 });
  giveCard(game, { role: "强攻手", cost: 3, attack: 5, health: 4 });
  const guard = giveCard(game, {
    role: "护卫",
    cost: 3,
    attack: 1,
    health: 4,
    keywords: ["taunt"],
  });
  endTurn(game);
  assert.ok(enemy.board.includes(guard), "应打出嘲讽挡住致命攻击");
});

test("困难 AI 不会拿大角色去换小角色", () => {
  const { game, player, enemy } = setUp();
  const small = placeCard(game, "enemy", { role: "小将", attack: 2, health: 2 });
  const big = placeCard(game, "enemy", { role: "主将", attack: 6, health: 3 });
  placeCard(game, "player", { attack: 3, health: 2 });
  endTurn(game);
  assert.equal(player.board.length, 0);
  assert.ok(enemy.board.includes(big));
  assert.equal(enemy.board.includes(small), false);
  assert.equal(player.health, 24);
});

test("困难 AI 不偷看玩家手牌、牌库顺序和接下来的随机数", () => {
  for (const seed of [11, 23, 47, 86]) {
    const game = midGame(seed);
    if (game.phase !== "playing") continue;
    const planner = new TurnPlanner(game, "enemy");
    const { player, enemy } = game.players;
    const original = planner.nextAction();

    player.hand = player.hand.map(() =>
      game.cards.createInstance(baseRole({ attack: 9, health: 9, cost: 0 })),
    );
    assert.deepEqual(planner.nextAction(), original, "不应读取玩家手牌");

    game.cards.random.seed = 123456;
    assert.deepEqual(planner.nextAction(), original, "不应读取接下来的随机数");

    // It knows which cards are left in its own deck, but not their order.
    const order = (deck) => deck.map((card) => card.id);
    const { players } = planner.sandbox.position();
    assert.deepEqual(order(players.enemy.deck).sort(), order(enemy.deck).sort());
    assert.notDeepEqual(order(players.enemy.deck), order(enemy.deck));
    assert.ok(players.player.hand.every((card) => card.instanceId === "hidden"));
  }
});

test("困难 AI 推演时不改动真实对局", () => {
  for (const seed of [3, 19, 58]) {
    const game = midGame(seed, 6);
    if (game.phase !== "playing") continue;
    const capture = () =>
      JSON.stringify([
        game.players,
        game.logs,
        game.phase,
        game.cards.random.seed,
        game.cards.instanceCounter,
      ]);
    const before = capture();
    new TurnPlanner(game, "enemy").nextAction();
    assert.equal(capture(), before);
  }
});

test("场面和手牌全满时，每次思考的推演次数仍有上限", () => {
  const { game, enemy } = setUp({ mana: 10 });
  for (let index = 0; index < 7; index += 1) {
    placeCard(game, "player", { attack: 2 + index, health: 9 });
    placeCard(game, "enemy", { attack: 2 + index, health: 9 });
  }
  for (let index = 0; index < 9; index += 1) giveCard(game, { cost: 1 });
  enemy.maxMana = 9;
  let busiest = 0;
  let tried = 0;
  const { planner } = game.ai.strategy;
  const plan = planner.nextAction.bind(planner);
  const after = MatchSandbox.prototype.after;
  planner.sandbox.after = function count(...args) {
    tried += 1;
    return after.apply(this, args);
  };
  planner.nextAction = () => {
    tried = 0;
    const action = plan();
    busiest = Math.max(busiest, tried);
    return action;
  };
  endTurn(game);
  assert.ok(busiest > 0);
  assert.ok(busiest <= 4500, `一次思考推演了 ${busiest} 个局面`);
});

// Seeds are fixed, so these rates are the same on every run.
test("三档 AI 的强度逐级提高，困难明显强于标准", () => {
  const [easy, normal, hard] = ["easy", "normal", "hard"].map((difficulty) =>
    winRate(60, beginnerTurn, practiceMatch(difficulty)),
  );
  assert.ok(easy - normal >= 20, `玩家胜率 简单 ${easy}% / 标准 ${normal}%`);
  assert.ok(normal - hard >= 20, `玩家胜率 标准 ${normal}% / 困难 ${hard}%`);
});
