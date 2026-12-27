// The attacker the player has picked and is about to aim.
export class AttackSelection {
  constructor() {
    this.attackerId = null;
  }

  clear() {
    this.attackerId = null;
  }

  toggle(attackerId) {
    this.attackerId = this.attackerId === attackerId ? null : attackerId;
    return Boolean(this.attackerId);
  }

  // The request for attacking `target`, or null when nothing usable is picked.
  action(game, target) {
    if (this.attackerId === "hero") {
      return game.player.weapon ? { type: "HERO_ATTACK", target } : null;
    }
    const attacker = game.player.board.find(
      (card) => card.instanceId === this.attackerId,
    );
    return attacker
      ? { type: "ATTACK", attackerId: attacker.instanceId, target }
      : null;
  }
}
