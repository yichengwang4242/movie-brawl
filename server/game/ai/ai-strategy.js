"use strict";

const { CombatResolver } = require("../combat-resolver.js");

class AiStrategy {
  constructor(engine) {
    this.engine = engine;
  }

  playableCards() {
    return this.engine.players.enemy.hand.filter((card) =>
      this.engine.isCardPlayable("enemy", card),
    );
  }

  get cardPlayLimit() {
    return 12;
  }

  shouldAttack() {
    return true;
  }

  orderAttackers(cards) {
    return cards.filter((card) => CombatResolver.canAttack(card, "minion"));
  }

  // Characters and hero this attacker may legally choose, minus any target
  // that would cost the enemy hero its own life.
  targetOptions(attacker, options = {}) {
    const board = this.engine.players.player.board;
    const taunts = board.filter((card) => card.keywords.includes("taunt"));
    const legal = taunts.length ? taunts : [...board];
    return {
      forced: taunts.length > 0,
      cards: options.heroAttacker
        ? legal.filter((card) => this.survivesHeroAttackOn(card))
        : legal,
      hero:
        !taunts.length &&
        (options.heroAttacker || CombatResolver.canAttack(attacker, "hero")),
    };
  }

  // Attacking with a weapon exposes the hero to the target's attack and, when
  // the hit gets past a Shield, to Retaliate as well.
  survivesHeroAttackOn(card) {
    const returned = card.currentAttack + (card.shield ? 0 : card.reflect || 0);
    return returned < this.engine.players.enemy.health;
  }

  // True when everything that can still hit the player hero adds up to a win.
  hasLethal() {
    const { player, enemy } = this.engine.players;
    if (player.board.some((card) => card.keywords.includes("taunt"))) return false;
    const boardDamage = enemy.board
      .filter((card) => CombatResolver.canAttack(card, "hero"))
      .reduce((total, card) => total + card.currentAttack, 0);
    const weaponDamage = this.engine.combat.canHeroAttack("enemy")
      ? enemy.weapon.currentAttack
      : 0;
    return boardDamage + weaponDamage >= player.health;
  }

  chooseHeroTarget() {
    const { enemy } = this.engine.players;
    return this.chooseTarget(
      {
        currentAttack: enemy.weapon?.currentAttack || 0,
        currentHealth: enemy.health,
      },
      { heroAttacker: true },
    );
  }

  chooseTarget() {
    return null;
  }
}

module.exports = { AiStrategy };
