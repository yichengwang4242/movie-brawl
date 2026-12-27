"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const studioRegistry = require("../studio-registry.js");
const {
  beginnerTurn,
  expertTurn,
  stageMatch,
  winRate,
} = require("../test-support/practice-players.js");

const GAMES_PER_STAGE = 8;

// Win rate in each studio's stage of that order. Seeds are fixed, so a rate is
// the same on every run. The bounds below are loose on purpose: they catch a
// stage that drifted far from its place, not small changes.
function stageRates(order, takeTurn) {
  return studioRegistry.adventures.map((adventure) =>
    winRate(
      GAMES_PER_STAGE,
      takeTurn,
      stageMatch(adventure, adventure.stages[order - 1]),
    ),
  );
}

function average(values) {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function assertBetween(value, low, high, label) {
  assert.ok(
    value >= low && value <= high,
    `${label}：胜率 ${value.toFixed(1)}%，应在 ${low}% 到 ${high}% 之间`,
  );
}

test("第 3、5、8 关难度递增，新手玩法也有机会通关", () => {
  const [third, fifth, final] = [3, 5, 8].map((order) =>
    average(stageRates(order, beginnerTurn)),
  );
  assertBetween(third, 40, 75, "第 3 关");
  assertBetween(fifth, 30, 65, "第 5 关");
  assertBetween(final, 5, 40, "第 8 关");
  assert.ok(third > final && fifth > final);
});

test("第 6 关是小头目，没有哪个片场明显偏难", () => {
  const rates = stageRates(6, beginnerTurn);
  studioRegistry.adventures.forEach((adventure, index) => {
    assertBetween(rates[index], 60, 100, `${adventure.name}第 6 关`);
  });
});

test("会规划的玩家能打赢每个片场的最终头目，但不会稳赢", () => {
  const rates = stageRates(8, expertTurn);
  assertBetween(average(rates), 35, 75, "第 8 关");
  studioRegistry.adventures.forEach((adventure, index) => {
    assert.ok(rates[index] > 0, `${adventure.name}第 8 关没有赢过`);
  });
});
