/** A click or tap on the room. */
export interface Click {
  /** Where it landed on the focused view's own screen, in texture coordinates. */
  uv?: { x: number; y: number };
  /** Whether it ended a drag. */
  dragged: boolean;
}

/** What there is to show around a view. */
export interface Surroundings {
  /** Whether the text panel should make way. */
  hidePanel: boolean;
  game: boolean;
  keyboard: boolean;
  /** Where the page stops being visible, if something is over its bottom. */
  covered?: number;
}

/**
 * How one view, such as a monitor or the window, answers the visitor while the
 * camera is on it. Each has only what it needs.
 */
export interface Controls {
  /** The pointer over this view, if it is one that is dragged around. */
  cursor?: "grab";
  /** Whether clicking the room must leave the keyboard where it is. */
  holdsFocus?: boolean;
  /** The camera has turned to this view. */
  enter?(): void;
  /** The camera is turning to another. */
  leave?(): void;
  /** Takes the keyboard on arrival, if it wants it in place of the menu. */
  claimFocus?(): boolean;
  /** A key pressed with no modifier, other than Escape. */
  key?(e: KeyboardEvent): void;
  /** Escape. Returns whether it was used up here. */
  escape?(): boolean;
  dragStart?(): void;
  /** The pointer's movement since the last call, while held down. */
  drag?(dx: number, dy: number): void;
  wheel?(deltaY: number): void;
  /** Returns whether the click was used. An unused one may change the view. */
  click?(click: Click): boolean;
  surroundings?(): Surroundings;
  openKeyboard?(): void;
  /** Adds to the text panel, once it holds this view's section. */
  fill?(): void;
  /** The tab being shown, for views that have tabs. */
  tab?(): number;
  select?(tab: number): void;
  /** Scrolls the screen to one of the current tab's entries. */
  reveal?(entry: number): void;
}
