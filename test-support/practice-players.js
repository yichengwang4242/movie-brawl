"use strict";

const { createGame, performAction } = require("../server/game-engine.js");
const {
  AdventureService,
} = require("../server/adventure/adventure-service.js");
const {
  MemoryProfileRepository,
} = require("../server/adventure/profile-repository.js");
const { TurnPlanner } = require("../server/game/ai/turn-planner.js");

const MAX_TURNS = 60;

// Plays like a beginner: the dearest card first, then every attack at a kill
// worth taking or straight at the boss.
function beginnerTurn(game) {
  const { player, enemy } = game.players;
  for (;;) {
    const card = player.hand
      .filter((candidate) => game.isCardPlayable("player", candidate))
      .sort((left, right) => right.cost - left.cost)[0];
    if (!card) break;
    performAction(game, { type: "PLAY_CARD", cardId: card.instanceId });
    if (game.phase !== "playing") return;
  }
  const choose = (attack, minionsOnly) => {
    const taunts = enemy.board.filter((card) => card.keywords.includes("taunt"));
    const pool = taunts.length ? taunts : enemy.board;
    const kill = pool
      .filter((card) => card.currentHealth <= attack)
      .sort((left, right) => right.currentAttack - left.currentAttack)[0];
    if (taunts.length) return (kill || taunts[0]).instanceId;
    if (kill?.currentAttack >= 2) return kill.instanceId;
    return minionsOnly ? pool[0]?.instanceId : "hero";
  };
  for (const card of [...player.board]) {
    if (!player.board.includes(card)) continue;
    if (card.attacksRemaining <= 0 || card.stunned || card.currentAttack <= 0) continue;
    const target = choose(card.currentAttack, card.attackRestriction === "minions");
    if (!target) continue;
    performAction(game, { type: "ATTACK", attackerId: card.instanceId, target });
    if (game.phase !== "playing") return;
  }
  if (game.combat.canHeroAttack("player")) {
    const target = choose(player.weapon.currentAttack, false);
    performAction(game, { type: "HERO_ATTACK", target });
  }
}

// Plays like an experienced player: thinks the turn through as Hard AI does.
function expertTurn(game) {
  const planner = new TurnPlanner(game, "player");
  for (let count = 0; count < 40 && game.phase === "playing"; count += 1) {
    const action = planner.nextAction();
    if (!action) return;
    if (action.type === "play") {
      performAction(game, { type: "PLAY_CARD", cardId: action.cardId });
    } else if (action.attackerId === "hero") {
      performAction(game, { type: "HERO_ATTACK", target: action.target });
    } else {
      performAction(game, {
        type: "ATTACK",
        attackerId: action.attackerId,
        target: action.target,
      });
    }
  }
}

function playOut(game, takeTurn) {
  for (let turn = 0; turn < MAX_TURNS && game.phase === "playing"; turn += 1) {
    takeTurn(game);
    if (game.phase === "playing") performAction(game, { type: "END_TURN" });
  }
  return game.winner;
}

// Share of games the player wins, in percent, over fixed seeds.
function winRate(games, takeTurn, createMatch) {
  let wins = 0;
  for (let index = 0; index < games; index += 1) {
    const game = createMatch(index * 7919 + 13, index);
    if (playOut(game, takeTurn) === "player") wins += 1;
  }
  return (wins / games) * 100;
}

function practiceMatch(difficulty) {
  return (seed) => createGame({ seed, difficulty });
}

// A stage as reached by clearing the ones before it, with varied rewards.
function stageMatch(adventure, stage) {
  const previous = adventure.stages.filter(({ order }) => order < stage.order);
  return (seed, index) => {
    const profile = {
      schemaVersion: 2,
      completedStageIds: previous.map(({ id }) => id),
      claimedStageIds: previous.map(({ id }) => id),
      ownedCardIds: previous.map(
        ({ rewardCardIds }) => rewardCardIds[index % rewardCardIds.length],
      ),
    };
    const service = new AdventureService({
      repository: new MemoryProfileRepository(profile),
    });
    return createGame(service.createGameOptions(stage.id, seed));
  };
}

module.exports = {
  beginnerTurn,
  expertTurn,
  playOut,
  practiceMatch,
  stageMatch,
  winRate,
};
