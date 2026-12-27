"use strict";

const { AiStrategy } = require("./ai-strategy.js");

class EasyAiStrategy extends AiStrategy {
  get cardPlayLimit() {
    return 1;
  }

  shouldAttack() {
    return this.engine.cards.random.next() >= 0.3;
  }

  chooseCard() {
    return this.engine.cards.random.item(this.playableCards());
  }

  orderAttackers(cards) {
    return this.engine.cards.random.shuffle(super.orderAttackers(cards));
  }

  chooseTarget(attacker, options = {}) {
    const { cards, hero } = this.targetOptions(attacker, options);
    const targets = cards.map((card) => card.instanceId);
    if (hero) targets.push("hero");
    return this.engine.cards.random.item(targets);
  }
}

module.exports = { EasyAiStrategy };
