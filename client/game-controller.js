import { queryElements } from "./elements.js";
import { GameApiClient } from "./game-api-client.js";
import { CardRenderer } from "./card-renderer.js";
import { BattleView } from "./battle-view.js";
import { CollectionView } from "./collection-view.js";
import { AdventureView } from "./adventure-view.js";
import { OutcomeView } from "./outcome-view.js";
import { FeedbackView } from "./feedback-view.js";
import { PlayabilityFeedback } from "./playability-feedback.js";
import { MotionSettings } from "./motion-settings.js";
import { PracticeSettings } from "./practice-settings.js";
import { AttackSelection } from "./attack-selection.js";
import { BattleDirector } from "./battle-director.js";
import { MatchSession } from "./match-session.js";
import { StageMotion } from "./stage-motion.js";
import { ViewSwitcher } from "./view-switcher.js";

export class GameController {
  constructor(cardPool, i18n) {
    this.elements = queryElements();
    this.i18n = i18n;
    this.i18n.applyDocument();
    this.i18n.bindSelect(this.elements.languageSelect);
    this.switcher = new ViewSwitcher(this.elements);
    this.api = new GameApiClient();
    this.session = new MatchSession();
    this.selection = new AttackSelection();
    this.practice = new PracticeSettings(this.elements.aiDifficulty, () => {
      if (this.game && !this.currentStageId) this.startGame(null);
    });
    this.feedback = new FeedbackView(this.elements, this.i18n);
    this.playability = new PlayabilityFeedback(this.i18n);
    this.cardRenderer = new CardRenderer(this.elements, this.i18n);
    this.collectionView = new CollectionView(
      this.elements,
      this.cardRenderer,
      cardPool,
      this.i18n,
    );
    this.adventureView = new AdventureView(
      this.elements,
      {
        startStage: (stageId) => this.startGame(stageId),
        startPractice: () => this.startGame(null),
      },
      this.i18n,
    );
    this.battleView = new BattleView(
      this.elements,
      this.cardRenderer,
      this.createBattleCallbacks(),
      this.i18n,
    );
    this.director = new BattleDirector({
      motion: new StageMotion(
        this.elements,
        this.cardRenderer,
        this.i18n,
        new MotionSettings(this.elements.motionSelect),
      ),
      show: (frame, last) => this.showFrame(frame, last),
    });
    this.outcomeView = new OutcomeView(
      this.elements,
      this.cardRenderer,
      {
        rematch: () => this.restartCurrentGame(),
        claimReward: (stageId, cardId) => this.claimReward(stageId, cardId),
      },
      this.i18n,
    );
    this.game = null;
    this.adventureState = null;
    this.currentStageId = null;
    this.busy = false;
    this.busyKey = "";
    this.bindShellEvents();
    this.i18n.onChange(() => this.handleLocaleChange());
  }

  async start() {
    this.collectionView.render();
    try {
      await this.loadAdventures();
      this.feedback.setConnection(true);
      const openMatch = await this.session.restore(this.api);
      if (openMatch) {
        this.enterMatch(openMatch);
        this.feedback.showToast(this.i18n.t("toast.matchResumed"));
      }
    } catch (error) {
      this.feedback.setConnection(false);
      this.feedback.showToast(this.i18n.error(error), "error");
    } finally {
      this.feedback.hideBootScreen();
    }
  }

  createBattleCallbacks() {
    return {
      playCard: (card) => this.playCard(card),
      selectAttacker: (card) => this.selectAttacker(card),
      selectHero: () => this.selectHero(),
      attackTarget: (target) => this.attackTarget(target),
    };
  }

  async loadAdventures() {
    this.adventureState = await this.api.getAdventures();
    this.collectionView.setOwnedCards(
      this.adventureState.profile.ownedCardIds,
    );
    this.adventureView.render(this.adventureState);
    if (this.adventureState.pendingReward) {
      this.outcomeView.showPendingReward(this.adventureState.pendingReward);
    }
  }

  restartCurrentGame() {
    return this.startGame(this.currentStageId);
  }

  async startGame(stageId) {
    this.setBusy(true, "busy.creating");
    this.elements.gameOver.hidden = true;
    try {
      const game = stageId
        ? await this.api.createAdventureGame(stageId)
        : await this.api.createGame(this.practice.difficulty);
      this.feedback.setConnection(true);
      this.enterMatch(game);
    } catch (error) {
      this.feedback.setConnection(error.code !== "REQUEST_FAILED");
      this.feedback.showToast(this.i18n.error(error), "error");
    } finally {
      this.setBusy(false);
    }
  }

  enterMatch(game) {
    this.game = game;
    this.currentStageId = game.adventure?.stageId || null;
    this.selection.clear();
    this.session.track(game);
    this.battleView.setStageArt(this.adventureView.artFor(this.currentStageId));
    this.switcher.enable("battle");
    this.switcher.show("battle");
    this.render();
  }

  async claimReward(stageId, cardId) {
    this.setBusy(true, "busy.reward");
    try {
      const result = await this.api.claimReward(stageId, cardId);
      this.adventureState = result;
      this.collectionView.setOwnedCards(result.profile.ownedCardIds);
      this.adventureView.render(result);
      this.elements.gameOver.hidden = true;
      this.switcher.show("adventure");
      this.feedback.showToast(
        this.i18n.t("toast.rewardAdded", {
          card: this.i18n.card(result.card).role,
        }),
      );
    } catch (error) {
      this.feedback.showToast(this.i18n.error(error), "error");
    } finally {
      this.setBusy(false);
    }
  }

  async dispatch(action) {
    if (!this.game || this.busy || this.game.phase !== "playing") return;
    const busyKey =
      action.type === "END_TURN" ? "busy.enemy" : "busy.action";
    this.setBusy(true, busyKey);
    try {
      const { steps, ...game } = await this.api.performAction(
        this.game.gameId,
        action,
      );
      this.feedback.setConnection(true);
      this.session.track(game);
      this.selection.clear();
      await this.director.play(steps, game);
      this.outcomeView.render(this.game);
    } catch (error) {
      this.feedback.setConnection(error.code !== "REQUEST_FAILED");
      this.feedback.showToast(this.i18n.error(error), "error");
    } finally {
      this.setBusy(false);
    }
  }

  // A redraw replaces every card, which would cut off movement on the stage,
  // so nothing is redrawn unless the visible state changes.
  setBusy(busy, key = "") {
    if (this.busy === busy) return;
    this.busy = busy;
    this.busyKey = key;
    this.feedback.setBusy(busy);
    if (this.game && key !== "busy.action") this.renderBattle();
  }

  // The last frame hands control back in the same redraw.
  showFrame(frame, last) {
    this.game = frame;
    if (last) {
      this.busy = false;
      this.feedback.setBusy(false);
    }
    this.renderBattle();
  }

  selectAttacker(card) {
    if (this.busy || this.game.activeSide !== "player" || !card.canAttack) return;
    if (this.selection.toggle(card.instanceId)) this.cardRenderer.inspect(card);
    this.renderBattle();
  }

  selectHero() {
    if (this.busy || !this.game.player.heroCanAttack) return;
    if (this.selection.toggle("hero")) {
      this.cardRenderer.inspect(this.game.player.weapon);
    }
    this.renderBattle();
  }

  attackTarget(target) {
    const action = this.selection.action(this.game, target);
    if (action) this.dispatch(action);
  }

  playCard(card) {
    if (!card.playable) {
      this.feedback.showToast(
        this.playability.reason(card, this.game),
        "warning",
      );
      return;
    }
    this.dispatch({ type: "PLAY_CARD", cardId: card.instanceId });
  }

  render() {
    if (!this.game) return;
    this.renderBattle();
    this.outcomeView.render(this.game);
  }

  renderBattle() {
    this.battleView.render(this.game, {
      selectedAttackerId: this.selection.attackerId,
      busy: this.busy,
      busyLabel: this.busyKey ? this.i18n.t(this.busyKey) : "",
      canSkip: this.director.canSkip,
    });
  }

  bindShellEvents() {
    this.elements.endTurn.addEventListener("click", () =>
      this.dispatch({ type: "END_TURN" }),
    );
    this.elements.skipButton.addEventListener("click", () =>
      this.director.skip(),
    );
    this.elements.restart.addEventListener("click", () =>
      this.restartCurrentGame(),
    );
    this.elements.enemyHero.addEventListener("click", () => {
      if (this.elements.enemyHero.classList.contains("targetable")) {
        this.attackTarget("hero");
      }
    });
    this.elements.playerHero.addEventListener("click", () => this.selectHero());
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      this.director.skip();
      if (this.selection.attackerId) {
        this.selection.clear();
        this.renderBattle();
      }
    });
  }

  handleLocaleChange() {
    this.collectionView.setupFilters();
    this.collectionView.render();
    if (this.adventureState) {
      this.adventureView.render(this.adventureState);
    }
    if (this.game) {
      this.render();
    } else if (this.adventureState?.pendingReward) {
      this.outcomeView.showPendingReward(this.adventureState.pendingReward);
    }
    this.feedback.setConnection(this.feedback.online);
  }
}
