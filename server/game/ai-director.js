"use strict";

const { EasyAiStrategy } = require("./ai/easy-ai-strategy.js");
const { NormalAiStrategy } = require("./ai/normal-ai-strategy.js");
const { HardAiStrategy } = require("./ai/hard-ai-strategy.js");

const STRATEGIES = {
  easy: EasyAiStrategy,
  normal: NormalAiStrategy,
  hard: HardAiStrategy,
};

// Cards that return to hand could otherwise be replayed without end.
const MAX_PLANNED_ACTIONS = 40;

class AiDirector {
  constructor(engine, difficulty = "normal") {
    this.engine = engine;
    this.difficulty = STRATEGIES[difficulty] ? difficulty : "normal";
    const Strategy = STRATEGIES[this.difficulty];
    this.strategy = new Strategy(engine);
  }

  runTurn() {
    if (this.strategy.planner) {
      this.followPlan(this.strategy.planner);
      return;
    }
    this.playCards();
    this.attackWithBoard();
    this.attackWithWeapon();
  }

  // Plans again after every action, because draws and random effects can change
  // what is best.
  followPlan(planner) {
    for (let count = 0; count < MAX_PLANNED_ACTIONS; count += 1) {
      if (this.engine.phase !== "playing") return;
      const action = planner.nextAction();
      if (!action) return;
      if (action.type === "play") {
        this.engine.playCard("enemy", action.cardId);
      } else if (action.attackerId === "hero") {
        this.engine.heroAttack("enemy", action.target);
      } else {
        this.engine.attack("enemy", action.attackerId, action.target);
      }
    }
  }

  playCards() {
    let plays = 0;
    while (
      this.engine.phase === "playing" &&
      plays < this.strategy.cardPlayLimit
    ) {
      const card = this.strategy.chooseCard();
      if (!card) return;
      this.engine.playCard("enemy", card.instanceId);
      plays += 1;
    }
  }

  attackWithBoard() {
    const attackers = this.strategy.orderAttackers(
      [...this.engine.players.enemy.board],
    );
    for (const card of attackers) {
      if (this.engine.phase !== "playing") return;
      if (!this.engine.players.enemy.board.includes(card)) continue;
      if (!this.strategy.shouldAttack(card)) continue;
      const target = this.strategy.chooseTarget(card);
      if (target) this.engine.attack("enemy", card.instanceId, target);
    }
  }

  attackWithWeapon() {
    if (
      this.engine.phase !== "playing" ||
      !this.engine.combat.canHeroAttack("enemy")
    ) {
      return;
    }
    if (!this.strategy.shouldAttack()) return;
    const target = this.strategy.chooseHeroTarget();
    if (target) this.engine.heroAttack("enemy", target);
  }
}

module.exports = { AiDirector, STRATEGIES };
