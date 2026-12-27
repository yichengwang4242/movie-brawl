// What the info bar shows about the match itself: the stage rule in a boss
// battle, and the opening text in practice. Pointing at a card replaces either
// one until the next match or, in a boss battle, the next update.
export class MatchInspector {
  constructor(elements, i18n) {
    this.elements = elements;
    this.i18n = i18n;
    this.gameId = null;
    this.roundLine = [...elements.inspectorMovie.childNodes];
  }

  render(game, attacker) {
    if (game.encounter) {
      if (!attacker) this.showEncounter(game.encounter);
    } else if (game.gameId !== this.gameId) {
      this.showOpening();
    }
    this.gameId = game.gameId;
  }

  showOpening() {
    const { inspector, inspectorMovie, inspectorStats } = this.elements;
    inspector.className = "sidebar-panel inspector-panel";
    inspectorMovie.replaceChildren(...this.roundLine);
    inspectorStats.hidden = true;
    for (const node of inspector.querySelectorAll("[data-i18n]")) {
      node.textContent = this.i18n.t(node.dataset.i18n);
    }
  }

  showEncounter(encounter) {
    const translated = this.i18n.stage(encounter);
    const elements = this.elements;
    elements.inspector.className =
      "sidebar-panel inspector-panel palette-crimson";
    elements.inspectorMotif.textContent =
      this.i18n.locale === "en"
        ? translated.bossName.slice(0, 1).toUpperCase()
        : encounter.bossName.slice(0, 1);
    elements.inspectorStar.textContent = this.i18n.t("battle.encounter", {
      movie: this.i18n.movie(encounter.movie),
    });
    elements.inspectorTitle.textContent = translated.mechanicTitle;
    elements.inspectorMovie.textContent = this.i18n.t("battle.stageBoss", {
      order: encounter.order,
      boss: translated.bossName,
    });
    elements.inspectorText.textContent = translated.mechanicText;
    elements.inspectorStats.hidden = true;
  }
}
