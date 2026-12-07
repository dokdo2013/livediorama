/**
 * Ports of LA & Long Beach harbour bridges. Values and sources: docs/fidelity/port-of-los-angeles.md.
 */
import type { CableStayedSpec } from "../renderer/diorama/cable-stayed";
import {
  VINCENT_THOMAS_BRIDGE,
  VINCENT_THOMAS_TOWER_MODEL,
  type SuspensionBridgeConfig,
} from "../renderer/diorama/suspension";
import type { BridgeSpanConfig } from "../types/diorama";

/** Exported into public/models by tools/models/la_bridges.py (split at the deck: -lower / -upper). */
export const LB_GATEWAY_TOWER_MODEL = "landmark-lb-gateway-tower";

/**
 * Long Beach International Gateway (Gerald Desmond Bridge replacement, opened 5 October 2020).
 * Published: main span 1,000 ft (304.8 m), main and back spans together 2,000 ft (so 500 ft =
 * 152.4 m back spans), towers 515 ft (157 m), clearance 205 ft (62.5 m). Deck surface, deck
 * half width, column spacing, stay count and anchorage band are photo estimates.
 */
export const LB_GATEWAY: CableStayedSpec = {
  spansM: [152.4, 304.8, 152.4],
  pylonHeightM: 157,
  deckHeightM: 66,
  deckHalfWidthM: 20,
  cablesPerSide: 20,
  anchorBandM: [100, 152],
  shaftAnchorHalfWidthM: 26,
  // Crisp white stays as in the photos; at night the stays stay dim (white LED wash on the towers only).
  stayStyle: { day: "rgba(252, 252, 250, 0.95)", night: "rgba(190, 205, 228, 0.32)", widthM: 0.75, minPx: 1 },
  nightGlow: false,
  pylonShape: { footingTopM: 5, legBaseHalfSpreadM: 26, joinM: 157, joinHalfSpreadM: 26, crossbeamM: [57, 63], twin: true },
};

/**
 * Ends: the short sides of OSM way 1433959973 (man_made=bridge, "Long Beach International
 * Gateway"), 610.9 m apart against the published 609.6 m. Towers: 152.4 m in from each end.
 */
export const LB_GATEWAY_SPAN: BridgeSpanConfig = {
  approachSW: [-118.2242485, 33.7636775],
  p1: [-118.222746, 33.7642566],
  p2: [-118.2197544, 33.7654098],
  approachNE: [-118.218252, 33.765989],
  cableStayed: LB_GATEWAY,
  pylonModel: LB_GATEWAY_TOWER_MODEL,
};

/**
 * Vincent Thomas Bridge towers: centres of OSM ways 1011852500 (west, San Pedro) and 1011852499
 * (east, Terminal Island), both bridge:support with height=111; 454 m apart against the published
 * 457 m main span.
 */
export const VINCENT_THOMAS: SuspensionBridgeConfig = {
  towers: [
    [-118.2738018, 33.7498472],
    [-118.2689784, 33.7491024],
  ],
  spec: VINCENT_THOMAS_BRIDGE,
  towerModel: VINCENT_THOMAS_TOWER_MODEL,
};
