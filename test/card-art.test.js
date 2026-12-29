"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const path = require("node:path");
const { allCards } = require("../game-data.js");
const { createGame, toPublicState } = require("../server/game-engine.js");
const {
  StaticFileCatalog,
} = require("../server/static-file-catalog.js");

const root = path.resolve(__dirname, "..");
const illustrated = allCards.filter((card) => card.art);

test("每张有卡图的牌都能取到图片，也没有多余的图片", () => {
  const catalog = new StaticFileCatalog(root);
  for (const card of illustrated) {
    const file = catalog.resolve(`/assets/cards/${card.art}.webp`);
    assert.ok(file, `${card.role} 的卡图地址应可访问`);
    assert.equal(file.contentType, "image/webp");
    const picture = readFileSync(file.filename);
    const header = picture.subarray(0, 12).toString("latin1");
    assert.match(header, /^RIFF.{4}WEBP$/s, card.role);
    assert.ok(picture.length < 200 * 1024, `${card.role} 的卡图应小于 200 KB`);
  }
  const names = [...new Set(illustrated.map((card) => card.art))].sort();
  assert.deepEqual(
    readdirSync(path.join(root, "assets/cards")).sort(),
    names.map((name) => `${name}.webp`).sort(),
    "只放游戏用的小图，原图不进仓库",
  );
  assert.equal(catalog.resolve("/assets/cards/../../package.json"), null);
});

test("对局状态会带上手牌的卡图名称", () => {
  const { player } = toPublicState(createGame({ seed: 7 }));
  assert.ok(player.hand.length > 0);
  for (const card of player.hand) {
    assert.equal(card.art, allCards.find(({ id }) => id === card.id).art);
  }
});
