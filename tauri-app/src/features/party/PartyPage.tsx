import type { CSSProperties } from "react";
import type { PartyUpdate, ScannedPokemon } from "../../types";
import { EmptyPartyCard, PokemonCard, PokemonSprite } from "../../components/PokemonDisplay";
import { PageHeading } from "../../components/ui/PageHeading";
import { getPokemonColor, getTotalIv } from "../../utils/pokemon";

export function PartyPage({
  regionName,
  gameName,
  emulatorConnected,
  emulatorName,
  party,
  selectedSlot,
  onSelectSlot,
  onOpenDetails,
}: {
  regionName: string;
  gameName: string;
  emulatorConnected: boolean;
  emulatorName: string;
  party: PartyUpdate;
  selectedSlot: number;
  onSelectSlot: (slot: number) => void;
  onOpenDetails: (pokemon: ScannedPokemon) => void;
}) {
  const selectedPokemon =
    party.pokemon.find((pokemon) => pokemon.partySlot === selectedSlot + 1) ??
    (selectedSlot === 0 ? party.pokemon[0] : null) ??
    null;

  const renderPartySlot = (index: number) => {
    const pokemon = party.pokemon.find((candidate) => candidate.partySlot === index + 1);
    return pokemon ? (
      <PokemonCard
        key={`${pokemon.pid}-${index}`}
        pokemon={pokemon}
        slot={index + 1}
        selected={selectedPokemon?.partySlot === pokemon.partySlot}
        onClick={() => onSelectSlot(index)}
      />
    ) : (
      <EmptyPartyCard key={`empty-${index}`} slot={index + 1} />
    );
  };

  return (
    <div className="page-content pcbox-screen party-page">
      <PageHeading
        eyebrow={`${regionName} REGION · YOUR TEAM`}
        title={selectedPokemon?.speciesName ?? "Pokémon Party"}
        description={selectedPokemon ? `${selectedPokemon.natureName} Nature · Select a team member to inspect its record.` : "Select a team member to inspect its record."}
        symbol="◈"
        meta={<span className="party-count">{party.partyCount} / 6 MEMBERS</span>}
      />

      <div className="party-stage">
        <div className="party-side party-side-left" aria-label="Party slots one through three">
          {[0, 1, 2].map(renderPartySlot)}
        </div>

        <section
          className="party-focus-panel"
          aria-label={selectedPokemon ? `Selected Pokémon: ${selectedPokemon.speciesName}` : "Selected Pokémon"}
        >
          {selectedPokemon ? (
            <>
              <div
                className="party-focus-art"
                style={{ "--pokemon-color": getPokemonColor(selectedPokemon) } as CSSProperties}
              >
                <span className="party-focus-dex">
                  NATIONAL DEX
                  <strong>#{String(selectedPokemon.nationalDex).padStart(3, "0")}</strong>
                </span>
                <PokemonSprite pokemon={selectedPokemon} className="party-focus-sprite" />
                {selectedPokemon.shiny && <span className="party-focus-shiny">✦ SHINY</span>}
              </div>
              <div className="party-focus-copy">
                <span className="eyebrow">SLOT {String(selectedPokemon.partySlot).padStart(2, "0")} · SELECTED PARTNER</span>
                <div className="party-focus-badges">
                  <span>{selectedPokemon.natureName} Nature</span>
                  <span className={selectedPokemon.checksumValid ? "verified" : "unverified"}>
                    {selectedPokemon.checksumValid ? "DATA VERIFIED" : "INVALID DATA"}
                  </span>
                </div>
                <div className="party-focus-facts">
                  <div><span>ABILITY</span><strong>{selectedPokemon.abilityName}</strong></div>
                  <div><span>IV TOTAL</span><strong>{getTotalIv(selectedPokemon)} / 186</strong></div>
                </div>
                <button
                  type="button"
                  className="primary-button party-details-action"
                  onClick={() => onOpenDetails(selectedPokemon)}
                >
                  Open full summary <span aria-hidden="true">↗</span>
                </button>
              </div>
            </>
          ) : (
            <div className="party-focus-empty">
              <span className="party-focus-empty-mark">＋</span>
              <strong>{party.connected ? "Your party is empty" : emulatorConnected ? "Waiting for party data" : "Waiting for emulator"}</strong>
              <span>{party.connected ? "No Pokémon are registered in the party." : `Open ${gameName} in ${emulatorName} and start the scanner.`}</span>
            </div>
          )}
        </section>

        <div className="party-side party-side-right" aria-label="Party slots four through six">
          {[3, 4, 5].map(renderPartySlot)}
        </div>
      </div>

      <div className="party-live-status">
        <span className={`status-dot ${party.connected ? "connected" : ""}`} />
        {party.connected
          ? `${party.partyCount} Pokémon decoded from emulator memory · read-only scan`
          : "Waiting for emulator memory"}
      </div>
    </div>
  );
}
