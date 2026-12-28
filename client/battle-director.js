// Plays the steps of one resolved action in order, so an opponent's turn reads
// as a sequence of moves instead of a single jump. The server has already
// decided everything: skipping, or a failed effect, only ends the show early
// and always lands on the final state.
export const PACE = Object.freeze({
  banner: 700,
  encounter: 850,
  reveal: 850,
  settle: 560,
  finale: 900,
});

const timerWait = (duration) => {
  let finish;
  const done = new Promise((resolve) => {
    const timer = setTimeout(resolve, duration);
    finish = () => {
      clearTimeout(timer);
      resolve();
    };
  });
  return { done, finish };
};

export class BattleDirector {
  // `show(frame, last)` draws a state; `motion` runs the effects around it.
  constructor({ motion, show, startWait = timerWait }) {
    this.motion = motion;
    this.show = show;
    this.startWait = startWait;
    this.playing = false;
    this.skipping = false;
    this.canSkip = false;
    this.pending = null;
  }

  async play(steps, final) {
    this.playing = true;
    this.skipping = false;
    let landed = false;
    try {
      for (const [index, step] of steps.entries()) {
        if (this.skipping) break;
        const last = index === steps.length - 1;
        // Not from the first step: a double-click on End Turn must not skip.
        this.canSkip = index > 0 && !last;
        const frame = last
          ? final
          : { ...final, ...step.state, version: `${final.version}.${index}` };
        await this.perform(step, frame, last);
        landed = last;
      }
    } catch (error) {
      console.error(error);
    } finally {
      this.playing = false;
      this.canSkip = false;
      if (!landed) {
        this.motion.clear();
        this.show(final, true);
      }
    }
    if (final.phase === "gameOver" && landed) await this.wait(PACE.finale);
  }

  async perform(step, frame, last) {
    const enemy = step.side === "enemy";
    if (step.type === "turn") this.motion.announceTurn(step.side);
    if (step.type === "encounter") {
      this.motion.announceEncounter(frame.encounter);
      await this.wait(PACE.banner / 2);
    }
    if (step.type === "attack") await this.wait(this.motion.lunge(step));

    const revealed =
      step.type === "play" && enemy ? this.motion.reveal(step.card) : null;
    if (revealed) await this.wait(PACE.reveal);

    const before = this.motion.capture(revealed);
    this.show(frame, last);
    this.motion.settle(before, step);
    if (last) return;
    await this.wait(
      { turn: PACE.banner, encounter: PACE.encounter }[step.type] || PACE.settle,
    );
  }

  async wait(duration) {
    if (this.skipping || !duration) return;
    this.pending = this.startWait(duration);
    await this.pending.done;
    this.pending = null;
  }

  skip() {
    if (!this.canSkip) return;
    this.skipping = true;
    this.pending?.finish();
  }
}
