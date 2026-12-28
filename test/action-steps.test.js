"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const studioRegistry = require("../studio-registry.js");
const { GameService } = require("../server/game-service.js");
const { createGame, performAction } = require("../server/game-engine.js");
const {
  createAdventureStageGame,
  placeCard,
} = require("../test-support/adventure-test-helpers.js");

function comparable(state) {
  const { version, ...rest } = structuredClone(state);
  for (const side of ["player", "enemy"]) {
    delete rest[side].zones;
    delete rest[side].deckBreakdown;
  }
  return rest;
}

test("攻击步骤记录双方伤害和退场，并附带结算后的状态", () => {
  const game = createGame({ seed: 3 });
  game.players.player.board = [];
  const attacker = placeCard(game, "player", { attack: 4, health: 5 });
  attacker.attacksRemaining = 1;
  const defender = placeCard(game, "enemy", { attack: 2, health: 3 });
  performAction(game, {
    type: "ATTACK",
    attackerId: attacker.instanceId,
    target: defender.instanceId,
  });

  const [step, ...others] = game.actionSteps();
  assert.equal(others.length, 0);
  assert.equal(step.type, "attack");
  assert.equal(step.side, "player");
  assert.equal(step.attackerId, attacker.instanceId);
  assert.equal(step.target, defender.instanceId);
  assert.deepEqual(step.events, [
    { type: "damage", side: "enemy", target: defender.instanceId, amount: 4 },
    { type: "damage", side: "player", target: attacker.instanceId, amount: 2 },
    { type: "death", side: "enemy", target: defender.instanceId },
  ]);
  assert.equal(step.state.enemy.board.length, 0);
  assert.equal(step.state.player.board[0].currentHealth, 3);
});

test("结束回合按 对手回合、场地、行动、我方回合 的顺序给出步骤", () => {
  // Hard AI may attack first and play a card afterwards.
  const order = { turn: 0, encounter: 1, play: 2, attack: 2 };
  for (const adventure of studioRegistry.adventures) {
    const game = createAdventureStageGame(adventure, 7);
    for (let turn = 0; turn < 8 && game.phase === "playing"; turn += 1) {
      performAction(game, { type: "END_TURN" });
      const steps = game.actionSteps();
      assert.equal(steps[0].type, "turn");
      assert.equal(steps[0].side, "enemy");
      const last = steps.at(-1);
      if (game.phase === "playing") {
        assert.equal(last.type, "turn");
        assert.equal(last.side, "player");
      }
      const middle = steps
        .slice(1, game.phase === "playing" ? -1 : undefined)
        .map((step) => order[step.type]);
      assert.deepEqual(middle, [...middle].sort((a, b) => a - b));
      assert.ok(steps.filter((step) => step.type === "encounter").length <= 1);
      assert.deepEqual(
        comparable(last.state),
        comparable(game.toPublicState()),
        "最后一步必须与服务端最终状态一致",
      );
      for (const step of steps) {
        assert.deepEqual(step.state.enemy.hand, [], "步骤不能泄露对手手牌");
      }
    }
  }
});

test("场地机制本回合没有动作时不产生空步骤", () => {
  const shaw = studioRegistry.adventures[0];
  const game = createAdventureStageGame(shaw, 1);
  performAction(game, { type: "END_TURN" });
  assert.equal(
    game.actionSteps().some((step) => step.type === "encounter"),
    false,
    "索命印记只在偶数回合触发",
  );
  performAction(game, { type: "END_TURN" });
  assert.equal(
    game.actionSteps().some((step) => step.type === "encounter"),
    true,
  );
});

test("被拒绝的动作不留下步骤，也不沿用上一次的步骤", () => {
  const game = createGame({ seed: 3 });
  performAction(game, { type: "END_TURN" });
  assert.ok(game.actionSteps().length > 0);
  assert.throws(() =>
    performAction(game, { type: "PLAY_CARD", cardId: "missing" }),
  );
  assert.deepEqual(game.actionSteps(), []);
});

test("步骤只随动作响应返回，读取对局时不重复播放", () => {
  const service = new GameService();
  const created = service.create({ seed: 12 });
  assert.equal("steps" in created, false);
  const acted = service.act(created.gameId, { type: "END_TURN" });
  assert.ok(acted.steps.length >= 2);
  assert.equal("steps" in service.get(created.gameId), false);
});
