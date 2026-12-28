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
    const header = readFileSync(file.filename).subarray(0, 12).toString("latin1");
    assert.match(header, /^RIFF.{4}WEBP$/s, card.role);
  }
  const names = [...new Set(illustrated.map((card) => card.art))].sort();
  const files = (folder, extension) =>
    readdirSync(path.join(root, folder))
      .filter((name) => name.endsWith(extension))
      .map((name) => name.slice(0, -extension.length))
      .sort();
  assert.deepEqual(files("assets/cards", ".webp"), names);
  assert.deepEqual(files("assets/cards/source", ".svg"), names, "应保留原稿");
  assert.equal(catalog.resolve("/assets/cards/../../package.json"), null);
});

test("对局状态会带上手牌的卡图名称", () => {
  const { player } = toPublicState(createGame({ seed: 7 }));
  assert.ok(player.hand.length > 0);
  for (const card of player.hand) {
    assert.equal(card.art, allCards.find(({ id }) => id === card.id).art);
  }
});
