"use strict";

const { CombatResolver } = require("../combat-resolver.js");
const { RULES, otherSide } = require("../rules.js");
const { MatchSandbox } = require("./match-sandbox.js");
const { PositionEvaluator } = require("./position-evaluator.js");

const DEFAULTS = Object.freeze({
  // Most promising lines kept after each action.
  beamWidth: 10,
  // Longest line of actions looked at in one plan.
  maxDepth: 14,
  // Positions one plan may try, so that a crowded board cannot make the player
  // wait.
  maxPositions: 800,
  // Openings also checked against the opponent's answer.
  repliesChecked: 6,
});

// Plans the rest of a turn by playing it out in a sandbox: it follows the best
// lines of plays and attacks, lets the opponent strike back with what is already
// in play, and opens the line that still leaves the best position.
class TurnPlanner {
  constructor(engine, side, options = {}) {
    this.side = side;
    this.rival = otherSide(side);
    this.options = { ...DEFAULTS, ...options };
    this.sandbox = new MatchSandbox(engine, side);
    this.evaluator = new PositionEvaluator(side, options.weights);
  }

  // The next action, or null when ending the turn is best.
  nextAction() {
    const ranked = this.bestOpenings(this.sandbox.position())
      .map(({ opening, position }) => ({
        opening,
        score: this.scoreAfterReply(position),
      }))
      .sort((left, right) => right.score - left.score);
    return ranked[0].opening;
  }

  // The most promising line for each different first action.
  bestOpenings(start) {
    const best = new Map();
    for (const line of this.explore(start)) {
      const key = JSON.stringify(line.opening);
      if (!best.has(key) || best.get(key).score < line.score) best.set(key, line);
    }
    return [...best.values()]
      .sort((left, right) => right.score - left.score)
      .slice(0, this.options.repliesChecked);
  }

  // Every line looked at, including ending the turn right away.
  explore(start) {
    const { maxDepth, maxPositions, beamWidth } = this.options;
    const seen = new Set();
    const lines = [
      { position: start, opening: null, score: this.evaluator.score(start) },
    ];
    let tried = 0;
    let beam = [...lines];
    for (let depth = 0; depth < maxDepth && beam.length; depth += 1) {
      const next = [];
      for (const line of beam) {
        for (const action of this.actions(line.position, this.side)) {
          if (tried >= maxPositions) break;
          tried += 1;
          const position = this.sandbox.after(line.position, this.side, action);
          const fingerprint = PositionEvaluator.fingerprint(position);
          if (seen.has(fingerprint)) continue;
          seen.add(fingerprint);
          next.push({
            position,
            opening: line.opening || action,
            score: this.evaluator.score(position),
          });
        }
      }
      lines.push(...next);
      beam = next
        .filter((line) => line.position.phase === "playing")
        .sort((left, right) => right.score - left.score)
        .slice(0, beamWidth);
    }
    return lines;
  }

  // The opponent answers with the characters and weapon already in play; the
  // cards in its hand are unknown.
  scoreAfterReply(position) {
    if (position.phase !== "playing") return this.evaluator.score(position);
    let current = this.sandbox.turnStart(position, this.rival);
    if (this.canFinish(current, this.rival)) return -PositionEvaluator.WIN;
    let score = this.evaluator.score(current);
    for (;;) {
      let answer = null;
      for (const action of this.attacks(current, this.rival)) {
        const option = this.sandbox.after(current, this.rival, action);
        const optionScore = this.evaluator.score(option);
        if (optionScore < score) {
          score = optionScore;
          answer = option;
        }
      }
      if (!answer || answer.phase !== "playing") return score;
      current = answer;
    }
  }

  canFinish(position, side) {
    const owner = position.players[side];
    const opponent = position.players[otherSide(side)];
    if (opponent.board.some((card) => card.keywords.includes("taunt"))) return false;
    const damage = owner.board
      .filter((card) => CombatResolver.canAttack(card, "hero"))
      .reduce((total, card) => total + card.currentAttack, 0);
    const weapon = TurnPlanner.weaponReady(owner) ? owner.weapon.currentAttack : 0;
    return damage + weapon >= opponent.health;
  }

  actions(position, side) {
    const owner = position.players[side];
    const plays = owner.hand
      .filter(
        (card) =>
          card.cost <= owner.mana &&
          (card.type !== "role" || owner.board.length < RULES.boardLimit) &&
          owner.board.length >= (card.requirements?.minFriendly || 0),
      )
      .map((card) => ({ type: "play", cardId: card.instanceId }));
    return [...plays, ...this.attacks(position, side)];
  }

  attacks(position, side) {
    const owner = position.players[side];
    const rivals = position.players[otherSide(side)].board;
    const taunts = rivals.filter((card) => card.keywords.includes("taunt"));
    const targets = (taunts.length ? taunts : rivals).map(
      (card) => card.instanceId,
    );
    const options = (attackerId, mayHitHero) =>
      [...targets, ...(mayHitHero && !taunts.length ? ["hero"] : [])].map(
        (target) => ({ type: "attack", attackerId, target }),
      );
    return [
      ...owner.board
        .filter((card) => CombatResolver.canAttack(card))
        .flatMap((card) =>
          options(card.instanceId, CombatResolver.canAttack(card, "hero")),
        ),
      ...(TurnPlanner.weaponReady(owner) ? options("hero", true) : []),
    ];
  }

  static weaponReady({ weapon, heroAttacksRemaining }) {
    return Boolean(
      weapon &&
      weapon.currentDurability > 0 &&
      weapon.currentAttack > 0 &&
      heroAttacksRemaining > 0,
    );
  }
}

module.exports = { TurnPlanner };
