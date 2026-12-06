import { createIconElement, shipCategoryIcon, type IconName } from "./icons";
import { createButton, createIconButton } from "./primitives";
import type { ShipCategory } from "../types/diorama";

export interface ModalShellProps {
  title: string;
  closeLabel: string;
  body: HTMLElement;
  onClose?: () => void;
}

export function createModalShell(props: ModalShellProps): HTMLDivElement {
  const scrim = document.createElement("div");
  scrim.className = "ld-modal-scrim";
  scrim.setAttribute("role", "dialog");
  scrim.setAttribute("aria-modal", "true");
  scrim.setAttribute("aria-label", props.title);

  const dialog = document.createElement("div");
  dialog.className = "ld-modal-dialog";

  const header = document.createElement("div");
  header.className = "ld-modal-dialog__header";

  const heading = document.createElement("h2");
  heading.className = "ld-title";
  heading.textContent = props.title;
  header.appendChild(heading);

  header.appendChild(
    createIconButton({
      icon: "close",
      ariaLabel: props.closeLabel,
      variant: "ghost",
      onClick: props.onClose,
    })
  );
  dialog.appendChild(header);

  const bodyWrap = document.createElement("div");
  bodyWrap.className = "ld-modal-dialog__body";
  bodyWrap.appendChild(props.body);
  dialog.appendChild(bodyWrap);

  scrim.appendChild(dialog);
  scrim.addEventListener("click", (e) => {
    if (e.target === scrim) props.onClose?.();
  });

  return scrim;
}

export interface CollectionVesselTile {
  id: string;
  name: string;
  category: ShipCategory;
  categoryLabel: string;
  flag: string;
  lengthM: number;
  maxSog: number;
  /** Optional override icon for non-maritime domains (aviation, rail, bus). */
  icon?: IconName;
  /** Optional formatted telemetry summary for non-maritime domains. */
  metaText?: string;
}

export interface CollectionModalProps {
  title: string;
  subtitle: string;
  emptyText: string;
  closeLabel: string;
  activeFilter: string;
  filters: ReadonlyArray<{ value: string; label: string }>;
  vessels: readonly CollectionVesselTile[];
  onFilterChange?: (filter: string) => void;
  onSelectVessel?: (vesselId: string) => void;
  onClose?: () => void;
}

export function createCollectionModal(props: CollectionModalProps): HTMLDivElement {
  const body = document.createElement("div");
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.gap = "12px";

  const sub = document.createElement("div");
  sub.className = "ld-body-sm";
  sub.textContent = props.subtitle;
  body.appendChild(sub);

  const filterRow = document.createElement("div");
  filterRow.className = "ld-filter-row";
  for (const f of props.filters) {
    filterRow.appendChild(
      createButton({
        label: f.label,
        size: "sm",
        variant: f.value === props.activeFilter ? "solid" : "subtle",
        active: f.value === props.activeFilter,
        onClick: () => props.onFilterChange?.(f.value),
      })
    );
  }
  body.appendChild(filterRow);

  if (props.vessels.length === 0) {
    const empty = document.createElement("div");
    empty.className = "ld-about-note";
    empty.textContent = props.emptyText;
    body.appendChild(empty);
  } else {
    const grid = document.createElement("div");
    grid.className = "ld-collection-grid";
    for (const v of props.vessels) {
      const tile = document.createElement("button");
      tile.type = "button";
      tile.className = "ld-vessel-tile";

      const top = document.createElement("div");
      top.className = "ld-vessel-tile__top";
      const nameSpan = document.createElement("span");
      nameSpan.textContent = v.name;
      top.appendChild(nameSpan);
      top.appendChild(createIconElement(v.icon ?? shipCategoryIcon(v.category), { size: "sm" }));
      tile.appendChild(top);

      const meta = document.createElement("div");
      meta.className = "ld-vessel-tile__meta";
      if (v.metaText) {
        meta.textContent = v.metaText;
      } else {
        const sizeStr = v.lengthM > 0 ? `${Math.round(v.lengthM)}m` : "--";
        const sogStr = v.maxSog > 0 ? `${v.maxSog.toFixed(1)}kt` : "0.0kt";
        meta.textContent = `${v.categoryLabel} · ${v.flag || "--"} · ${sizeStr} · ${sogStr}`;
      }
      tile.appendChild(meta);

      tile.addEventListener("click", () => props.onSelectVessel?.(v.id));
      grid.appendChild(tile);
    }
    body.appendChild(grid);
  }

  return createModalShell({
    title: props.title,
    closeLabel: props.closeLabel,
    body,
    onClose: props.onClose,
  });
}

export interface AboutModalProps {
  title: string;
  closeLabel: string;
  intro: string;
  dataTitle: string;
  credits: readonly string[];
  vtsNote: string;
  nextSceneNote: string;
  githubLabel: string;
  githubUrl: string;
  storybookLabel: string;
  storybookUrl: string;
  onClose?: () => void;
}

export function createAboutModal(props: AboutModalProps): HTMLDivElement {
  const body = document.createElement("div");
  body.style.display = "flex";
  body.style.flexDirection = "column";
  body.style.gap = "12px";

  const intro = document.createElement("p");
  intro.style.margin = "0";
  intro.textContent = props.intro;
  body.appendChild(intro);

  const h3 = document.createElement("h3");
  h3.className = "ld-title";
  h3.textContent = props.dataTitle;
  body.appendChild(h3);

  const ul = document.createElement("ul");
  ul.className = "ld-about-list";
  for (const item of props.credits) {
    const li = document.createElement("li");
    li.textContent = item;
    ul.appendChild(li);
  }
  body.appendChild(ul);

  const note = document.createElement("div");
  note.className = "ld-about-note";
  note.textContent = props.vtsNote;
  body.appendChild(note);

  const next = document.createElement("div");
  next.className = "ld-body-sm";
  next.textContent = props.nextSceneNote;
  body.appendChild(next);

  const links = document.createElement("div");
  links.className = "ld-about-links";

  const makeLink = (label: string, href: string, solid: boolean) => {
    const a = document.createElement("a");
    a.className = solid ? "ld-btn ld-btn--solid ld-link-btn" : "ld-btn ld-btn--subtle ld-link-btn";
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    const span = document.createElement("span");
    span.textContent = label;
    a.appendChild(span);
    a.appendChild(createIconElement("external-link", { size: "sm" }));
    return a;
  };

  links.appendChild(makeLink(props.githubLabel, props.githubUrl, true));
  links.appendChild(makeLink(props.storybookLabel, props.storybookUrl, false));
  body.appendChild(links);

  return createModalShell({
    title: props.title,
    closeLabel: props.closeLabel,
    body,
    onClose: props.onClose,
  });
}
