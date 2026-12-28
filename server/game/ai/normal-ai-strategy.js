"use strict";

const { AiStrategy } = require("./ai-strategy.js");

class NormalAiStrategy extends AiStrategy {
  chooseCard() {
    return this.playableCards().sort(
      (left, right) =>
        right.cost - left.cost ||
        (right.currentAttack || 0) - (left.currentAttack || 0) ||
        (right.currentHealth || 0) - (left.currentHealth || 0),
    )[0];
  }

  chooseTarget(attacker, options = {}) {
    const { forced, cards, hero } = this.targetOptions(attacker, options);
    if (forced) {
      return (
        cards.sort(
          (left, right) =>
            left.currentHealth - right.currentHealth ||
            right.currentAttack - left.currentAttack,
        )[0]?.instanceId || null
      );
    }
    if (hero && this.hasLethal()) return "hero";

    const killable = cards
      .filter((card) => card.currentHealth <= attacker.currentAttack)
      .sort(
        (left, right) =>
          right.currentAttack - left.currentAttack ||
          left.currentHealth - right.currentHealth,
      );
    if (killable.length) return killable[0].instanceId;
    if (hero) return "hero";
    return cards[0]?.instanceId || null;
  }
}

module.exports = { NormalAiStrategy };
