"use strict";

const { otherSide } = require("../rules.js");

const WIN = 100000;

// Rates how good a position is for one side, in points of card stats.
class PositionEvaluator {
  constructor(side, weights = {}) {
    this.side = side;
    this.rival = otherSide(side);
    this.weights = { ...PositionEvaluator.WEIGHTS, ...weights };
  }

  score(position) {
    if (position.phase === "gameOver") {
      if (position.winner === this.side) return WIN;
      return position.winner === "draw" ? -WIN / 2 : -WIN;
    }
    return (
      this.strength(position.players[this.side], position.players[this.rival]) -
      this.strength(position.players[this.rival], position.players[this.side])
    );
  }

  strength(owner, opponent) {
    const { weights } = this;
    const board = owner.board.reduce(
      (total, card) => total + this.cardValue(card),
      0,
    );
    const { weapon } = owner;
    return (
      board +
      this.healthValue(owner.health) +
      Math.min(owner.hand.length, 9) * weights.handCard +
      (weapon ? weapon.currentAttack * weapon.currentDurability * weights.weapon : 0) -
      (owner.deck.length ? 0 : owner.fatigue * weights.fatigue) +
      (opponent.board.length || !owner.board.length ? 0 : weights.emptyRivalBoard)
    );
  }

  // Each point of health matters more the fewer are left.
  healthValue(health) {
    const { healthScale, healthCurve } = this.weights;
    return healthScale * Math.pow(Math.max(0, health) / 30, healthCurve) * 30;
  }

  cardValue(card) {
    const { weights } = this;
    const attack = card.currentAttack;
    const health = card.currentHealth;
    if (health <= 0) return 0;
    const has = (keyword) => card.keywords.includes(keyword);
    return (
      weights.body +
      attack * weights.attack +
      health * weights.health +
      (has("taunt") ? weights.taunt + health * 0.15 : 0) +
      (has("lifesteal") ? attack * weights.lifesteal : 0) +
      (card.shield ? weights.shield + attack * 0.35 : 0) +
      (card.reflect || 0) * weights.reflect +
      (card.deathEffects?.length || 0) * weights.deathEffect -
      (card.stunned || card.skipNextReady ? attack * weights.stunned : 0)
    );
  }

  // Positions with the same fingerprint play on identically.
  static fingerprint(position) {
    const sides = ["player", "enemy"].map((side) => {
      const owner = position.players[side];
      const cards = owner.board
        .map((card) =>
          [
            card.instanceId,
            card.currentAttack,
            card.currentHealth,
            card.attacksRemaining,
            card.attackRestriction ? 1 : 0,
            card.shield ? 1 : 0,
            card.reflect,
            card.keywords.length,
            card.deathEffects.length,
          ].join(),
        )
        .sort();
      const hand = owner.hand.map((card) => card.instanceId).sort();
      const { weapon } = owner;
      return [
        owner.health,
        owner.mana,
        owner.heroAttacksRemaining,
        weapon ? `${weapon.instanceId}:${weapon.currentDurability}` : "",
        hand.join(),
        cards.join("|"),
      ].join("/");
    });
    return sides.join("#");
  }
}

PositionEvaluator.WIN = WIN;
PositionEvaluator.WEIGHTS = Object.freeze({
  body: 0.6,
  attack: 1.1,
  health: 0.9,
  taunt: 0.4,
  lifesteal: 0.5,
  shield: 1,
  reflect: 0.8,
  deathEffect: 0.9,
  stunned: 0.5,
  handCard: 1.6,
  weapon: 0.7,
  fatigue: 1.5,
  emptyRivalBoard: 1,
  healthScale: 0.55,
  healthCurve: 0.7,
});

module.exports = { PositionEvaluator };
