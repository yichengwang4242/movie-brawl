// Decides whether the battle plays with full movement. By default it follows
// the system's reduced-motion setting; the player can override it for this
// game only. The result is set on <html> for the style sheets.
const STORAGE_KEY = "movie-brawl-motion";
const CHOICES = new Set(["system", "full", "reduced"]);

export class MotionSettings {
  constructor(select, { root, query, storage } = MotionSettings.browser()) {
    this.root = root;
    this.query = query;
    this.storage = storage;
    this.choice = this.read();
    query.addEventListener("change", () => this.apply());
    if (select) {
      select.value = this.choice;
      select.addEventListener("change", () => this.choose(select.value));
    }
    this.apply();
  }

  static browser() {
    let storage = null;
    try {
      storage = window.localStorage;
    } catch {
      // Storage can be blocked; the choice then lasts for this visit.
    }
    return {
      root: document.documentElement,
      query: window.matchMedia("(prefers-reduced-motion: reduce)"),
      storage,
    };
  }

  get reduced() {
    return this.choice === "system"
      ? this.query.matches
      : this.choice === "reduced";
  }

  read() {
    try {
      const saved = this.storage?.getItem(STORAGE_KEY);
      return CHOICES.has(saved) ? saved : "system";
    } catch {
      return "system";
    }
  }

  choose(choice) {
    if (!CHOICES.has(choice)) return;
    this.choice = choice;
    try {
      this.storage?.setItem(STORAGE_KEY, choice);
    } catch {
      // See browser().
    }
    this.apply();
  }

  apply() {
    this.root.dataset.motion = this.reduced ? "reduced" : "full";
  }
}
