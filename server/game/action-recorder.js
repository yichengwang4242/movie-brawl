"use strict";

// Splits one resolved request into the visible steps that led to it, so the
// client can replay an opponent's turn action by action. Each step names what
// happened, lists the damage and departures it caused, and carries the public
// state right after it. The authoritative result is still the final state.
class ActionRecorder {
  constructor(snapshot) {
    this.snapshot = snapshot;
    this.steps = [];
    this.current = null;
  }

  reset() {
    this.steps = [];
    this.current = null;
  }

  // Work started inside a step belongs to that step. A step that throws, or an
  // optional one that `changed` reports as uneventful, is not recorded.
  step(type, detail, run, changed = () => true) {
    if (this.current) {
      run();
      return;
    }
    const step = { type, ...detail, events: [] };
    this.current = step;
    try {
      run();
    } finally {
      this.current = null;
    }
    if (changed()) this.steps.push({ ...step, state: this.snapshot() });
  }

  emit(type, detail) {
    this.current?.events.push({ type, ...detail });
  }
}

module.exports = { ActionRecorder };
