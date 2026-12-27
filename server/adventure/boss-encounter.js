"use strict";

const {
  EncounterRuleRegistry,
} = require("./encounter-rule-registry.js");

class BossEncounter {
  constructor(engine, stage) {
    this.engine = engine;
    this.stage = stage;
    this.triggered = new Set();
    // Enemy turns between two beats of the stage rule.
    this.pace = stage.mechanicPace || 1;
    this.rules = new EncounterRuleRegistry(this);
  }

  setup() {
    this.engine.state.addLog(
      `场地规则：${this.stage.mechanicTitle}。`,
      "encounter",
    );
  }

  // Stage rules count in beats, so a slower stage keeps its cycle but moves
  // through it less often.
  get beat() {
    return this.engine.turn / this.pace;
  }

  beforeEnemyTurn() {
    if (!Number.isInteger(this.beat)) return;
    this.rules.handle(this.stage.mechanic);
    this.engine.deaths.resolve();
  }

  beforePlayerTurn() {}

  summon(role, attack, health, motif, keywords = []) {
    this.engine.effects.resolve(
      [{
        type: "summon",
        amount: 1,
        token: { role, attack, health, motif, keywords },
      }],
      { side: "enemy", self: null },
    );
  }

  toPublicState() {
    return {
      stageId: this.stage.id,
      order: this.stage.order,
      movie: this.stage.movie,
      title: this.stage.title,
      bossName: this.stage.bossName,
      bossType: this.stage.bossType,
      mechanicTitle: this.stage.mechanicTitle,
      mechanicText: this.stage.mechanicText,
    };
  }
}

module.exports = { BossEncounter };
