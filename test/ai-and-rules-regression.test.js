"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const {
  AdventureService,
} = require("../server/adventure/adventure-service.js");
const { createGame, performAction } = require("../server/game-engine.js");
const { placeCard } = require("../test-support/adventure-test-helpers.js");

// An enemy turn with an empty hand and no mana, so only attacks happen.
function attackOnlyGame(difficulty) {
  const game = createGame({ seed: 3, difficulty });
  const { player, enemy } = game.players;
  player.board = [];
  enemy.board = [];
  enemy.hand = [];
  enemy.maxMana = -1;
  return { game, player, enemy };
}

function equip(game, side, attack, overrides = {}) {
  const weapon = game.cards.createInstance({
    id: "test-weapon",
    type: "weapon",
    star: "测试",
    role: "测试兵器",
    movie: "测试片场",
    cost: 1,
    attack,
    health: 0,
    durability: 3,
    motif: "兵",
    palette: "steel",
    text: "",
    keywords: [],
    effects: [],
    deathEffects: [],
    ...overrides,
  });
  game.players[side].weapon = weapon;
  return weapon;
}

test("没有指定种子时，同一关头目的牌组每局都会变化", () => {
  const service = new AdventureService();
  const decks = new Set(
    Array.from({ length: 6 }, () =>
      service
        .createGameOptions("shaw-01-inn")
        .enemyDeck.map((card) => card.id)
        .join(),
    ),
  );
  assert.ok(decks.size > 1, "头目牌组不应固定不变");

  const fixed = () =>
    service.createGameOptions("shaw-01-inn", 77).enemyDeck.map((card) => card.id);
  assert.deepEqual(fixed(), fixed(), "指定种子时仍应可复现");
});

for (const difficulty of ["easy", "normal", "hard"]) {
  test(`${difficulty} AI 不会用武器攻击把自己打死`, () => {
    for (const keywords of [[], ["taunt"]]) {
      const { game, player, enemy } = attackOnlyGame(difficulty);
      enemy.health = 2;
      equip(game, "enemy", 3);
      placeCard(game, "player", { attack: 5, health: 2, keywords });
      // Easy AI skips some attacks; force it to always want one.
      game.ai.strategy.shouldAttack = () => true;
      performAction(game, { type: "END_TURN" });
      assert.equal(game.phase, "playing");
      assert.equal(enemy.health, 2);
      if (keywords.length) assert.equal(player.health, 30);
    }
  });
}

test("AI 计算反伤，不会因反伤把自己打死", () => {
  const { game, enemy } = attackOnlyGame("hard");
  enemy.health = 3;
  equip(game, "enemy", 5);
  placeCard(game, "player", {
    attack: 1,
    health: 4,
    keywords: ["taunt", "reflect"],
    reflect: 2,
  });
  performAction(game, { type: "END_TURN" });
  assert.equal(enemy.health, 3);
});

for (const difficulty of ["normal", "hard"]) {
  test(`${difficulty} AI 场攻足够时直接完成斩杀`, () => {
    const { game, player } = attackOnlyGame(difficulty);
    player.health = 10;
    placeCard(game, "enemy", { attack: 6, health: 6 });
    placeCard(game, "enemy", { attack: 6, health: 6 });
    placeCard(game, "player", { attack: 1, health: 1 });
    performAction(game, { type: "END_TURN" });
    assert.equal(game.winner, "enemy");
  });

  test(`${difficulty} AI 斩杀计算包含武器，且不越过嘲讽`, () => {
    const lethal = attackOnlyGame(difficulty);
    lethal.player.health = 9;
    placeCard(lethal.game, "enemy", { attack: 6, health: 6 });
    equip(lethal.game, "enemy", 3);
    placeCard(lethal.game, "player", { attack: 1, health: 1 });
    performAction(lethal.game, { type: "END_TURN" });
    assert.equal(lethal.game.winner, "enemy");

    const blocked = attackOnlyGame(difficulty);
    blocked.player.health = 5;
    placeCard(blocked.game, "enemy", { attack: 6, health: 6 });
    placeCard(blocked.game, "player", {
      attack: 1,
      health: 9,
      keywords: ["taunt"],
    });
    performAction(blocked.game, { type: "END_TURN" });
    assert.equal(blocked.game.phase, "playing");
    assert.equal(blocked.player.health, 5);
  });
}

test("疾冲不会让本回合已经攻击过的角色再次攻击", () => {
  const { game } = attackOnlyGame("normal");
  const attacker = placeCard(game, "player", { health: 20, keywords: ["rush"] });
  attacker.summonedTurn = game.turn;
  attacker.attacksRemaining = 1;
  attacker.attackRestriction = "minions";
  const defender = placeCard(game, "enemy", { attack: 1, health: 20 });
  const grantRush = () =>
    game.effects.resolve([{ type: "rushAllFriendly" }], {
      side: "player",
      self: null,
    });

  performAction(game, {
    type: "ATTACK",
    attackerId: attacker.instanceId,
    target: defender.instanceId,
  });
  grantRush();
  assert.equal(attacker.attacksRemaining, 0);

  const fresh = placeCard(game, "player", { health: 4 });
  fresh.summonedTurn = game.turn;
  grantRush();
  assert.equal(fresh.attacksRemaining, 1, "还没攻击过的新角色应正常获得疾冲");
});

test("亡语连锁中的增益不会让已经倒下的角色复活", () => {
  const { game, player, enemy } = attackOnlyGame("normal");
  const doomed = placeCard(game, "player", { role: "倒下的人", health: 1 });
  const bomber = placeCard(game, "enemy", {
    role: "爆破手",
    keywords: ["deathrattle"],
    deathEffects: [{ type: "damageAllEnemies", amount: 3 }],
  });
  const mentor = placeCard(game, "enemy", { role: "同场师傅" });
  mentor.deathEffects = [];
  const healer = placeCard(game, "player", {
    role: "鼓舞者",
    keywords: ["deathrattle"],
    deathEffects: [{ type: "buffAllFriendly", attack: 1, health: 1 }],
  });
  // Both deathrattles sit in one batch: the bomb lands first, then the buff.
  bomber.currentHealth = 0;
  healer.currentHealth = 0;
  game.state.takeDeadCards = ((original) => {
    let first = true;
    return () => {
      const fallen = original();
      if (!first) return fallen;
      first = false;
      return fallen.sort((left) => (left.card === bomber ? -1 : 1));
    };
  })(game.state.takeDeadCards.bind(game.state));
  game.deaths.resolve();

  assert.equal(player.board.includes(doomed), false, "倒下的角色应退场");
  assert.equal(enemy.board.includes(mentor), true);
});
