"use strict";

const { RandomSource } = require("../random-source.js");
const { otherSide } = require("../rules.js");

const HIDDEN_CARD = Object.freeze({ instanceId: "hidden", type: "hidden" });

// Tries moves out on copies of a match with the real rules, so that planning
// can never touch the match itself. A position holds only what `side` may know:
// the opponent's hand is blank and undrawn cards are reshuffled.
class MatchSandbox {
  constructor(engine, side) {
    this.engine = engine;
    this.side = side;
    this.rules = engine.sandbox();
  }

  // The match as `side` sees it. Its random numbers are a guess of its own, not
  // the ones the match is about to use.
  position() {
    const { state, cards } = this.engine;
    const random = new RandomSource(state.turn * 7919 + state.eventCounter * 31);
    const players = {};
    for (const side of ["player", "enemy"]) {
      players[side] = MatchSandbox.copyPlayer(state.player(side));
      players[side].deck = random.shuffle(players[side].deck);
    }
    const rival = players[otherSide(this.side)];
    rival.hand = rival.hand.map(() => HIDDEN_CARD);
    return {
      players,
      phase: state.phase,
      winner: state.winner,
      turn: state.turn,
      activeSide: state.activeSide,
      instanceCounter: cards.instanceCounter,
      seed: random.seed,
    };
  }

  // The position after `side` takes one action; the given one is left as it was.
  after(position, side, action) {
    return this.run(position, (rules) => {
      if (action.type === "play") {
        const card = rules.players[side].hand.find(
          (candidate) => candidate.instanceId === action.cardId,
        );
        rules.resolvePlay(side, card);
      } else if (action.attackerId === "hero") {
        rules.combat.heroAttack(side, action.target);
      } else {
        rules.combat.attack(side, action.attackerId, action.target);
      }
    });
  }

  // The position once `side` starts its turn. Its draw is not guessed at.
  turnStart(position, side) {
    return this.run(position, (rules) =>
      rules.state.beginTurn(side, rules.cards, { draw: false }),
    );
  }

  run(position, change) {
    const { state, cards } = this.rules;
    state.players = {
      player: MatchSandbox.copyPlayer(position.players.player),
      enemy: MatchSandbox.copyPlayer(position.players.enemy),
    };
    state.phase = position.phase;
    state.winner = position.winner;
    state.turn = position.turn;
    state.activeSide = position.activeSide;
    cards.instanceCounter = position.instanceCounter;
    cards.random.seed = position.seed;
    change(this.rules);
    return {
      players: state.players,
      phase: state.phase,
      winner: state.winner,
      turn: state.turn,
      activeSide: state.activeSide,
      instanceCounter: cards.instanceCounter,
      seed: cards.random.seed,
    };
  }

  // Card fields are replaced, never edited in place, so a shallow copy of each
  // card is independent.
  static copyPlayer(player) {
    return {
      ...player,
      weapon: player.weapon ? { ...player.weapon } : null,
      cardTypesPlayedThisTurn: [...player.cardTypesPlayedThisTurn],
      graveyard: [],
      burned: [],
      exiled: [],
      deck: [...player.deck],
      hand: player.hand.map((card) => ({ ...card })),
      board: player.board.map((card) => ({ ...card })),
    };
  }
}

module.exports = { MatchSandbox };
