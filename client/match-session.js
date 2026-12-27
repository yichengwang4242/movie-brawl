// Remembers which match is open, so a page refresh returns to it. The match
// itself lives on the server; only its ID is stored here.
const STORAGE_KEY = "movie-brawl-open-match";

export class MatchSession {
  constructor(storage = MatchSession.browserStorage()) {
    this.storage = storage;
  }

  static browserStorage() {
    try {
      return typeof window !== "undefined" ? window.localStorage : null;
    } catch {
      return null;
    }
  }

  // Storage can be unavailable in private windows; the match then simply does
  // not survive a refresh.
  attempt(operation) {
    try {
      return operation(this.storage) ?? null;
    } catch {
      return null;
    }
  }

  get gameId() {
    return this.attempt((storage) => storage?.getItem(STORAGE_KEY));
  }

  track(game) {
    if (game.phase === "playing") {
      this.attempt((storage) => storage?.setItem(STORAGE_KEY, game.gameId));
    } else {
      this.forget();
    }
  }

  forget() {
    this.attempt((storage) => storage?.removeItem(STORAGE_KEY));
  }

  // The open match, or null when there is none left to return to.
  async restore(api) {
    const { gameId } = this;
    if (!gameId) return null;
    try {
      const game = await api.getGame(gameId);
      this.track(game);
      return game.phase === "playing" ? game : null;
    } catch (error) {
      if (error.code !== "GAME_NOT_FOUND") throw error;
      this.forget();
      return null;
    }
  }
}
