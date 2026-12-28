import { CombatFeedback } from "./combat-feedback.js";

const LUNGE_MS = 300;
const GLIDE_MS = 300;
const GHOST_MS = 720;
const BANNER_MS = 1150;

function center(rect) {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

// Movement on the battle stage. The battle view rebuilds its cards on every
// render, so continuity comes from measuring before and after a render: cards
// that stayed glide from their old place, cards that left are shown once more
// as a fading copy in the effects layer.
export class StageMotion {
  constructor(elements, cardRenderer, i18n, settings) {
    this.elements = elements;
    this.cards = cardRenderer;
    this.i18n = i18n;
    this.layer = elements.fxLayer;
    this.settings = settings;
  }

  get reduced() {
    return this.settings.reduced;
  }

  get zones() {
    const { playerBoard, enemyBoard, playerHand } = this.elements;
    return [playerBoard, enemyBoard, playerHand];
  }

  clear() {
    this.layer.replaceChildren();
  }

  capture(revealed = null) {
    const cards = new Map();
    for (const zone of this.zones) {
      for (const node of zone.querySelectorAll(".game-card")) {
        cards.set(node.dataset.instanceId, {
          node,
          zone,
          rect: node.getBoundingClientRect(),
        });
      }
    }
    if (revealed) {
      cards.set(revealed.dataset.instanceId, {
        node: revealed,
        zone: this.layer,
        rect: revealed.getBoundingClientRect(),
      });
      revealed.parentElement.remove();
    }
    return cards;
  }

  settle(before, step) {
    const after = this.capture();
    for (const [id, card] of after) {
      const previous = before.get(id);
      if (previous) this.glide(card, previous.rect);
      else if (card.zone === this.elements.playerHand) this.deal(card.node);
    }
    for (const [id, card] of before) {
      if (!after.has(id)) this.depart(id, card, step.events || []);
    }
  }

  glide({ node, rect, zone }, from) {
    if (this.reduced || !rect.width) return;
    const start = center(from);
    const end = center(rect);
    const x = start.x - end.x;
    const y = start.y - end.y;
    if (Math.abs(x) + Math.abs(y) < 2) return;
    node.classList.remove("fx-enter");
    this.raise(zone);
    node.animate(
      [{
        offset: 0,
        transform: `translate(${x}px, ${y}px) scale(${from.width / rect.width})`,
      }],
      { duration: GLIDE_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
    );
  }

  deal(node) {
    if (this.reduced) return;
    node.animate(
      [{ offset: 0, opacity: 0, transform: "translate(70px, 16px) rotate(6deg)" }],
      { duration: GLIDE_MS, easing: "ease-out" },
    );
  }

  depart(id, { node, rect, zone }, events) {
    const own = events.filter((event) => event.target === id);
    const died = own.some((event) => event.type === "death");
    const damage = own
      .filter((event) => event.type === "damage")
      .reduce((total, event) => total + event.amount, 0);
    const onBoard = zone === this.elements.playerBoard || zone === this.elements.enemyBoard;
    const origin = this.layer.getBoundingClientRect();
    const ghost = node.cloneNode(true);
    ghost.classList.remove("fx-enter", "fx-hit", "fx-heal", "selected", "targetable");
    ghost.classList.add(
      "fx-ghost",
      died ? "fx-ghost-death" : onBoard ? "fx-ghost-leave" : "fx-ghost-cast",
    );
    ghost.style.removeProperty("--fx-offset");
    ghost.querySelectorAll(".fx-float").forEach((float) => float.remove());
    Object.assign(ghost.style, {
      left: `${rect.left - origin.left}px`,
      top: `${rect.top - origin.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
    });
    if (damage) ghost.append(CombatFeedback.floatNumber(-damage));
    this.show(ghost, GHOST_MS);
  }

  // Sends the attacker at its target and returns the time until impact. A card
  // is redrawn at that moment and glides home; a hero panel is never redrawn,
  // so its own animation includes the way back.
  lunge({ side, attackerId, target }) {
    const attacker = this.find(side, attackerId);
    const goal = this.find(side === "player" ? "enemy" : "player", target);
    if (this.reduced || !attacker || !goal) return 0;
    const from = center(attacker.getBoundingClientRect());
    const to = center(goal.getBoundingClientRect());
    const move = (share, scale) =>
      `translate(${(to.x - from.x) * share}px, ${(to.y - from.y) * share}px) scale(${scale})`;
    const isHero = attackerId === "hero";
    const zone = isHero
      ? attacker
      : side === "player"
        ? this.elements.playerBoard
        : this.elements.enemyBoard;
    this.raise(zone, LUNGE_MS * 2);
    const windUp = { transform: move(-0.07, 1.08), offset: isHero ? 0.2 : 0.4 };
    const strike = { transform: move(0.74, 1.06), offset: isHero ? 0.5 : 1 };
    const frames = [{ transform: "none", offset: 0 }, windUp, strike];
    if (isHero) frames.push({ transform: "none", offset: 1 });
    attacker.animate(frames, {
      duration: isHero ? LUNGE_MS * 2 : LUNGE_MS,
      easing: "ease-in",
      fill: isHero ? "none" : "forwards",
    });
    return LUNGE_MS;
  }

  find(side, id) {
    if (id === "hero") return this.elements[`${side}Hero`];
    return this.elements[`${side}Board`].querySelector(
      `[data-instance-id="${CSS.escape(id)}"]`,
    );
  }

  // Shows the card the opponent plays before it takes effect.
  reveal(card) {
    if (!card) return null;
    const holder = document.createElement("div");
    holder.className = "fx-reveal";
    const node = this.cards.render(card, "reveal");
    node.removeAttribute("tabindex");
    holder.append(node);
    this.layer.append(holder);
    return node;
  }

  announceTurn(side) {
    this.banner(this.i18n.t(side === "enemy" ? "battle.enemyTurn" : "battle.yourTurn"), side);
  }

  announceEncounter(encounter) {
    if (encounter) this.banner(this.i18n.stage(encounter).mechanicTitle, "encounter");
  }

  banner(text, tone) {
    this.layer.querySelectorAll(".fx-banner").forEach((node) => node.remove());
    const node = document.createElement("div");
    node.className = "fx-banner";
    node.dataset.tone = tone;
    const label = document.createElement("strong");
    label.textContent = text;
    node.append(label);
    this.show(node, BANNER_MS);
  }

  show(node, duration) {
    this.layer.append(node);
    setTimeout(() => node.remove(), duration);
  }

  // Lifts a zone above its neighbours while one of its cards crosses them.
  raise(zone, duration = GLIDE_MS) {
    const frame = zone.closest(".board-frame, .hand-dock, .hero-panel");
    if (!frame) return;
    frame.classList.add("is-acting");
    clearTimeout(frame.actingTimer);
    frame.actingTimer = setTimeout(
      () => frame.classList.remove("is-acting"),
      duration + 60,
    );
  }
}
