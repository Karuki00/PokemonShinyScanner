export type SweetScentInputKey = "start" | "down" | "right" | "a";

/**
 * Builds the fixed Emerald menu path shown in the Sweet Scent workflow:
 * Start -> Pokémon -> selected party slot -> Sweet Scent.
 *
 * Party slots are one-based because that is how the scanner reports them.
 */
export function buildSweetScentSequence(partySlot: number): SweetScentInputKey[] {
  const slot = Math.min(6, Math.max(1, Math.round(partySlot)));
  return [
    "start",
    "down",
    "a",
    ...Array.from({ length: Math.floor((slot - 1) / 2) }, () => "down" as const),
    ...Array.from({ length: (slot - 1) % 2 }, () => "right" as const),
    "a",
    "down",
    "a",
  ];
}

export function describeSweetScentSequence(partySlot: number): string {
  return buildSweetScentSequence(partySlot).join(" → ");
}
