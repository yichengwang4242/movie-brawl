"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { importClientModule } = require("../test-support/client-modules.js");

const FINAL = { gameId: "g", version: 5, phase: "playing", label: "final" };
const STEPS = [
  { type: "turn", side: "enemy", events: [], state: { label: "enemy-turn" } },
  {
    type: "play",
    side: "enemy",
    card: { instanceId: "c1" },
    events: [],
    state: { label: "after-play" },
  },
  {
    type: "attack",
    side: "enemy",
    attackerId: "c1",
    target: "hero",
    events: [],
    state: { label: "after-attack" },
  },
  { type: "turn", side: "player", events: [], state: { label: "ignored" } },
];

// Waits finish at once unless a test takes control of them.
async function stage({ startWait, motion = {} } = {}) {
  const { BattleDirector } = await importClientModule("client/battle-director.js");
  const calls = [];
  const record = (name, result) => (...args) => {
    calls.push([name, args[0]?.label ?? args[0]?.type ?? args[0]]);
    return result;
  };
  const director = new BattleDirector({
    motion: {
      announceTurn: record("announceTurn"),
      announceEncounter: record("announceEncounter"),
      lunge: record("lunge", 300),
      reveal: record("reveal", { node: true }),
      capture: () => new Map(),
      settle: record("settle"),
      clear: record("clear"),
      ...motion,
    },
    show: (frame, last) =>
      calls.push(["show", frame.label, frame.version, last, director.canSkip]),
    startWait:
      startWait || (() => ({ done: Promise.resolve(), finish() {} })),
  });
  return { director, calls, shown: () => calls.filter(([name]) => name === "show") };
}

test("演出逐步显示每个状态，最后一帧就是服务端最终状态", async () => {
  const { director, calls, shown } = await stage();
  await director.play(STEPS, FINAL);
  assert.deepEqual(
    shown().map(([, label, version, last]) => [label, version, last]),
    [
      ["enemy-turn", "5.0", false],
      ["after-play", "5.1", false],
      ["after-attack", "5.2", false],
      ["final", 5, true],
    ],
  );
  const names = calls.map(([name]) => name);
  assert.ok(names.indexOf("reveal") < names.indexOf("lunge"));
  assert.equal(director.playing, false);
  assert.equal(director.canSkip, false);
});

test("第一步不能跳过，避免双击结束回合时误跳", async () => {
  const { director, shown } = await stage();
  await director.play(STEPS, FINAL);
  assert.deepEqual(shown().map((call) => call[4]), [false, true, true, false]);
});

test("跳过后立即停止剩余步骤并落到最终状态", async () => {
  let director;
  let shown;
  const waits = [];
  ({ director, shown } = await stage({
    startWait: (duration) => {
      let finish;
      const done = new Promise((resolve) => (finish = resolve));
      waits.push(duration);
      // Let the first step through, then skip during the second.
      queueMicrotask(() => (director.canSkip ? director.skip() : finish()));
      return { done, finish };
    },
  }));
  await director.play(STEPS, FINAL);
  assert.ok(waits.length <= 3, "跳过后不应继续等待");
  assert.equal(shown().at(-1)[1], "final");
  assert.equal(shown().at(-1)[3], true);
  assert.equal(shown().some(([, label]) => label === "after-attack"), false);
});

test("动画出错时仍然显示最终状态，对局不会卡住", async (context) => {
  context.mock.method(console, "error", () => {});
  const { director, shown } = await stage({
    motion: {
      lunge() {
        throw new Error("animation failed");
      },
    },
  });
  await director.play(STEPS, FINAL);
  assert.equal(shown().at(-1)[1], "final");
  assert.equal(shown().at(-1)[3], true);
  assert.equal(director.playing, false);
});

function memoryStorage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
  };
}

test("刷新后恢复进行中的对局，结束或过期的对局不再恢复", async () => {
  const { MatchSession } = await importClientModule("client/match-session.js");
  const storage = memoryStorage();
  const session = new MatchSession(storage);
  const playing = { gameId: "g1", phase: "playing" };
  assert.equal(await session.restore({}), null);

  session.track(playing);
  const reopened = new MatchSession(storage);
  assert.equal(await reopened.restore({ getGame: async () => playing }), playing);

  session.track({ gameId: "g1", phase: "gameOver" });
  assert.equal(session.gameId, null);

  session.track(playing);
  const missing = Object.assign(new Error("gone"), { code: "GAME_NOT_FOUND" });
  assert.equal(
    await session.restore({ getGame: async () => Promise.reject(missing) }),
    null,
  );
  assert.equal(session.gameId, null, "过期对局应被清除");

  session.track(playing);
  const offline = Object.assign(new Error("offline"), { code: "REQUEST_FAILED" });
  await assert.rejects(
    session.restore({ getGame: async () => Promise.reject(offline) }),
  );
  assert.equal(session.gameId, "g1", "断线时保留对局，下次仍可恢复");

  const blocked = new MatchSession({
    getItem() {
      throw new Error("blocked");
    },
    setItem() {
      throw new Error("blocked");
    },
    removeItem() {
      throw new Error("blocked");
    },
  });
  assert.doesNotThrow(() => blocked.track(playing));
  assert.equal(blocked.gameId, null);
});

test("攻击选择只为仍在场的攻击者生成请求", async () => {
  const { AttackSelection } = await importClientModule(
    "client/attack-selection.js",
  );
  const game = { player: { weapon: null, board: [{ instanceId: "a" }] } };
  const selection = new AttackSelection();
  assert.equal(selection.action(game, "hero"), null);
  assert.equal(selection.toggle("a"), true);
  assert.deepEqual(selection.action(game, "x"), {
    type: "ATTACK",
    attackerId: "a",
    target: "x",
  });
  assert.equal(selection.toggle("a"), false);
  selection.toggle("hero");
  assert.equal(selection.action(game, "x"), null, "没有武器时英雄不能攻击");
  game.player.weapon = {};
  assert.deepEqual(selection.action(game, "x"), { type: "HERO_ATTACK", target: "x" });
});

test("动画默认跟随系统，玩家可以单独为游戏开启或减弱", async () => {
  const { MotionSettings } = await importClientModule(
    "client/motion-settings.js",
  );
  const root = { dataset: {} };
  let systemChanged;
  const query = {
    matches: true,
    addEventListener: (type, listener) => (systemChanged = listener),
  };
  const storage = memoryStorage();
  const settings = new MotionSettings(null, { root, query, storage });
  assert.equal(root.dataset.motion, "reduced");

  query.matches = false;
  systemChanged();
  assert.equal(root.dataset.motion, "full", "系统设置变化时立即生效");

  query.matches = true;
  settings.choose("full");
  assert.equal(settings.reduced, false, "玩家的选择优先于系统设置");
  assert.equal(new MotionSettings(null, { root, query, storage }).choice, "full");

  settings.choose("bogus");
  assert.equal(settings.choice, "full");
});
