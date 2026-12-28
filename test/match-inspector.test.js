"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const messages = require("../localization/messages.js");
const { importClientModule } = require("../test-support/client-modules.js");

// Just enough of the page's info bar: labelled nodes and a round line.
function infoBar() {
  const label = (key) => ({ dataset: { i18n: key }, textContent: "" });
  const round = label("battle.round");
  const line = {
    childNodes: [round, " ", { id: "inspector-turn" }],
    set textContent(value) {
      this.childNodes = [value];
    },
    replaceChildren(...nodes) {
      this.childNodes = nodes;
    },
  };
  const elements = {
    inspector: {
      className: "",
      querySelectorAll: () => [
        elements.inspectorStar,
        elements.inspectorTitle,
        elements.inspectorText,
        ...line.childNodes.filter((node) => node.dataset),
      ],
    },
    inspectorMotif: label("battle.playerMark"),
    inspectorStar: label("battle.currentMatch"),
    inspectorTitle: label("battle.stageReady"),
    inspectorText: label("battle.serverOwnsState"),
    inspectorMovie: line,
    inspectorStats: { hidden: false },
  };
  return { elements, round };
}

async function setUp() {
  const { MatchInspector } = await importClientModule("client/match-inspector.js");
  const { elements, round } = infoBar();
  const text = messages["zh-CN"];
  const inspector = new MatchInspector(elements, {
    locale: "zh-CN",
    t: (key) => text[key] ?? key,
    stage: (stage) => stage,
    movie: (movie) => movie,
  });
  return { elements, round, inspector, text };
}

const encounter = {
  order: 8,
  movie: "少林三十六房",
  bossName: "三德和尚",
  mechanicTitle: "逐房修炼",
  mechanicText: "每四个对手回合推进一房。",
};

test("打完头目后开练习局，信息栏不再显示上一关的规则", async () => {
  const { elements, round, inspector, text } = await setUp();
  inspector.render({ gameId: "boss", encounter }, null);
  assert.equal(elements.inspectorTitle.textContent, "逐房修炼");
  assert.equal(elements.inspectorMovie.childNodes.includes(round), false);

  inspector.render({ gameId: "practice", encounter: null }, null);
  assert.equal(elements.inspectorTitle.textContent, text["battle.stageReady"]);
  assert.equal(elements.inspectorText.textContent, text["battle.serverOwnsState"]);
  assert.equal(elements.inspectorStar.textContent, text["battle.currentMatch"]);
  assert.ok(elements.inspectorMovie.childNodes.includes(round), "应恢复回合数");
  assert.equal(elements.inspector.className.includes("palette-crimson"), false);
});

test("练习局中查看卡牌后，同一局的更新不会清掉卡牌说明", async () => {
  const { elements, inspector } = await setUp();
  inspector.render({ gameId: "practice", encounter: null }, null);
  elements.inspectorTitle.textContent = "唐伯虎";
  inspector.render({ gameId: "practice", encounter: null }, null);
  assert.equal(elements.inspectorTitle.textContent, "唐伯虎");
});

test("头目战选择进攻角色时保留当前说明，取消后回到场地规则", async () => {
  const { elements, inspector } = await setUp();
  inspector.render({ gameId: "boss", encounter }, null);
  elements.inspectorTitle.textContent = "黄飞鸿";
  inspector.render({ gameId: "boss", encounter }, { instanceId: "card-1" });
  assert.equal(elements.inspectorTitle.textContent, "黄飞鸿");
  inspector.render({ gameId: "boss", encounter }, null);
  assert.equal(elements.inspectorTitle.textContent, "逐房修炼");
});
