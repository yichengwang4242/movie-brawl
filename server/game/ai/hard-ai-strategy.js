"use strict";

const { AiStrategy } = require("./ai-strategy.js");
const { TurnPlanner } = require("./turn-planner.js");

// Thinks the whole turn through instead of judging one card or attack at a time.
class HardAiStrategy extends AiStrategy {
  constructor(engine) {
    super(engine);
    this.planner = new TurnPlanner(engine, "enemy");
  }
}

module.exports = { HardAiStrategy };
