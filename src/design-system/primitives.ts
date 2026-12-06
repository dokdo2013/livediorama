import { createIconElement, type IconName, type IconSize } from "./icons";

export type ButtonVariant = "default" | "solid" | "subtle" | "ghost";
export type StatusBadgeVariant = "live" | "replay" | "offline" | "stale";

export interface ButtonProps {
  label: string;
  icon?: IconName;
  trailingIcon?: IconName;
  variant?: ButtonVariant;
  size?: "sm" | "md";
  active?: boolean;
  disabled?: boolean;
  count?: number;
  title?: string;
  onClick?: () => void;
}

export function createButton(props: ButtonProps): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = [
    "ld-btn",
    props.variant && props.variant !== "default" ? `ld-btn--${props.variant}` : "",
    props.size === "sm" ? "ld-btn--sm" : "",
    props.active ? "is-active" : "",
  ]
    .filter(Boolean)
    .join(" ");

  if (props.disabled) btn.disabled = true;
  if (props.title) btn.title = props.title;

  if (props.icon) {
    btn.appendChild(createIconElement(props.icon, { size: "sm" }));
  }

  const text = document.createElement("span");
  text.textContent = props.label;
  btn.appendChild(text);

  if (typeof props.count === "number") {
    const chip = document.createElement("span");
    chip.className = "ld-count-chip";
    chip.textContent = String(props.count);
    btn.appendChild(chip);
  }

  if (props.trailingIcon) {
    btn.appendChild(createIconElement(props.trailingIcon, { size: "sm" }));
  }

  if (props.onClick) {
    btn.addEventListener("click", props.onClick);
  }

  return btn;
}

export interface IconButtonProps {
  icon: IconName;
  ariaLabel: string;
  title?: string;
  variant?: "default" | "ghost" | "solid";
  iconSize?: IconSize;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}

export function createIconButton(props: IconButtonProps): HTMLButtonElement {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = [
    "ld-icon-btn",
    props.variant && props.variant !== "default" ? `ld-icon-btn--${props.variant}` : "",
    props.active ? "is-active" : "",
  ]
    .filter(Boolean)
    .join(" ");
  btn.setAttribute("aria-label", props.ariaLabel);
  if (props.active !== undefined) {
    btn.setAttribute("aria-pressed", String(props.active));
  }
  btn.title = props.title ?? props.ariaLabel;
  if (props.disabled) btn.disabled = true;
  btn.appendChild(createIconElement(props.icon, { size: props.iconSize ?? "sm" }));
  if (props.onClick) btn.addEventListener("click", props.onClick);
  return btn;
}

export interface SegmentedItem<T extends string = string> {
  value: T;
  label?: string;
  icon?: IconName;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
}

export interface SegmentedControlProps<T extends string = string> {
  items: readonly SegmentedItem<T>[];
  value: T;
  ariaLabel: string;
  fullWidth?: boolean;
  onChange?: (value: T) => void;
}

export function createSegmentedControl<T extends string>(
  props: SegmentedControlProps<T>
): HTMLDivElement {
  const group = document.createElement("div");
  group.className = props.fullWidth ? "ld-segmented ld-segmented--full" : "ld-segmented";
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", props.ariaLabel);

  for (const item of props.items) {
    const btn = document.createElement("button");
    btn.type = "button";
    const isActive = item.value === props.value;
    btn.className = isActive ? "ld-segmented__item is-active" : "ld-segmented__item";
    btn.dataset.value = item.value;
    btn.setAttribute("aria-pressed", String(isActive));
    if (item.ariaLabel) btn.setAttribute("aria-label", item.ariaLabel);
    if (item.title) btn.title = item.title;
    if (item.disabled) btn.disabled = true;

    if (item.icon) {
      btn.appendChild(createIconElement(item.icon, { size: "sm" }));
    }
    if (item.label) {
      const span = document.createElement("span");
      span.textContent = item.label;
      btn.appendChild(span);
    }

    btn.addEventListener("click", () => {
      if (item.disabled) return;
      props.onChange?.(item.value);
    });
    group.appendChild(btn);
  }

  return group;
}

export interface StatusBadgeProps {
  variant: StatusBadgeVariant;
  label: string;
}

export function createStatusBadge(props: StatusBadgeProps): HTMLSpanElement {
  const badge = document.createElement("span");
  badge.className = `ld-badge ld-badge--${props.variant}`;

  const dot = document.createElement("span");
  dot.className = "ld-badge__dot";
  dot.setAttribute("aria-hidden", "true");
  badge.appendChild(dot);

  const text = document.createElement("span");
  text.textContent = props.label;
  badge.appendChild(text);

  return badge;
}

export interface StatItemProps {
  label: string;
  value: string | number;
}

export function createStatItem(props: StatItemProps): HTMLDivElement {
  const el = document.createElement("div");
  el.className = "ld-stat";

  const val = document.createElement("div");
  val.className = "ld-stat__value";
  val.textContent = String(props.value);
  el.appendChild(val);

  const lbl = document.createElement("div");
  lbl.className = "ld-stat__label";
  lbl.textContent = props.label;
  el.appendChild(lbl);

  return el;
}

export interface DataRowProps {
  term: string;
  value: string;
  icon?: IconName;
  mono?: boolean;
}

export function createDataRow(props: DataRowProps): HTMLDivElement {
  const row = document.createElement("div");
  row.className = "ld-data-row";

  const term = document.createElement("div");
  term.className = "ld-data-row__term";
  if (props.icon) {
    term.appendChild(createIconElement(props.icon, { size: 13 }));
  }
  const termText = document.createElement("span");
  termText.textContent = props.term;
  term.appendChild(termText);
  row.appendChild(term);

  const val = document.createElement("div");
  val.className = props.mono ? "ld-data-row__val ld-mono" : "ld-data-row__val";
  val.textContent = props.value;
  val.title = props.value;
  row.appendChild(val);

  return row;
}

export interface ScrubberProps {
  progress: number; // 0..1
  ariaLabel: string;
  ticks?: number;
  onInput?: (progress: number) => void;
}

export interface ScrubberHandle {
  el: HTMLDivElement;
  input: HTMLInputElement;
  setProgress: (progress: number) => void;
}

export function createScrubber(props: ScrubberProps): ScrubberHandle {
  const root = document.createElement("div");
  root.className = "ld-scrubber";

  const input = document.createElement("input");
  input.type = "range";
  input.className = "ld-scrubber__input";
  input.min = "0";
  input.max = "1000";
  input.step = "1";
  input.setAttribute("aria-label", props.ariaLabel);

  const track = document.createElement("div");
  track.className = "ld-scrubber__track";

  const fill = document.createElement("div");
  fill.className = "ld-scrubber__fill";
  track.appendChild(fill);

  const thumb = document.createElement("div");
  thumb.className = "ld-scrubber__thumb";
  track.appendChild(thumb);

  const ticks = document.createElement("div");
  ticks.className = "ld-scrubber__ticks";
  const tickCount = props.ticks ?? 7;
  for (let i = 0; i < tickCount; i++) {
    const t = document.createElement("span");
    t.className = "ld-scrubber__tick";
    ticks.appendChild(t);
  }

  root.appendChild(input);
  root.appendChild(track);
  root.appendChild(ticks);

  const setProgress = (p: number) => {
    const clamped = Math.max(0, Math.min(1, p));
    const pct = clamped * 100;
    if (document.activeElement !== input) {
      input.value = String(Math.round(clamped * 1000));
    }
    fill.style.width = `${pct}%`;
    thumb.style.left = `${pct}%`;
  };

  setProgress(props.progress);

  input.addEventListener("input", () => {
    const next = Number(input.value) / 1000;
    fill.style.width = `${next * 100}%`;
    thumb.style.left = `${next * 100}%`;
    props.onInput?.(next);
  });

  return { el: root, input, setProgress };
}

export function createPanel(elevated = false, extraClass = ""): HTMLDivElement {
  const div = document.createElement("div");
  div.className = ["ld-panel", elevated ? "ld-panel--elev2" : "", extraClass]
    .filter(Boolean)
    .join(" ");
  return div;
}
