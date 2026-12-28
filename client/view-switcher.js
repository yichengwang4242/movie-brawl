// Switches between the adventure, battle, and collection views. The current
// view is also set on <body>, because the battle view locks the page to one
// screen while the other two scroll.
export class ViewSwitcher {
  constructor(elements) {
    this.tabs = [...elements.tabs];
    this.views = [...elements.views];
    for (const tab of this.tabs) {
      tab.addEventListener("click", () => this.show(tab.dataset.view));
    }
  }

  enable(view) {
    this.tabs.find((tab) => tab.dataset.view === view).disabled = false;
  }

  show(view) {
    document.body.dataset.view = view;
    this.tabs.forEach((tab) =>
      tab.classList.toggle("active", tab.dataset.view === view),
    );
    this.views.forEach((element) =>
      element.classList.toggle("active", element.id === `${view}-view`),
    );
    window.scrollTo(0, 0);
  }
}
