import { useState, type CSSProperties } from "react";
import type { ScannedPokemon } from "../types";
import { getPokemonColor, getSpriteUrl, getTotalIv } from "../utils/pokemon";
import "./PokemonDisplay.css";

export function PokemonSprite({ pokemon, className = "" }: { pokemon: ScannedPokemon; className?: string }) {
  const [failed, setFailed] = useState(false);
  const url = getSpriteUrl(pokemon);
  if (!url || failed) return <div className={`sprite-placeholder ${className}`}><span>?</span></div>;
  return <img className={className} src={url} alt={pokemon.speciesName} onError={() => setFailed(true)} />;
}

export function PokemonCard({ pokemon, slot, selected, onClick }: {
  pokemon: ScannedPokemon; slot: number; selected: boolean; onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`party-card ${selected ? "selected" : ""}`}
      style={{ "--pokemon-color": getPokemonColor(pokemon) } as CSSProperties}
      onClick={onClick}
      aria-pressed={selected}
    >
      <span className="party-card-slot">SLOT {String(slot).padStart(2, "0")}</span>
      <PokemonSprite pokemon={pokemon} className="party-card-sprite" />
      <div className="party-card-info">
        <div className="party-card-name-row"><strong>{pokemon.speciesName}</strong>{pokemon.shiny && <span className="shiny-mark">✦</span>}</div>
        <span className="party-card-meta">#{pokemon.nationalDex || "?"} · {pokemon.natureName}</span>
        <div className="party-card-footer"><span>IV TOTAL</span><strong>{getTotalIv(pokemon)}/186</strong></div>
      </div>
    </button>
  );
}

export function EmptyPartyCard({ slot }: { slot: number }) {
  return <div className="party-card empty-party-card"><span className="party-card-slot">SLOT {String(slot).padStart(2, "0")}</span><div className="empty-party-art">＋</div><div className="party-card-info"><strong>Empty Slot</strong><span className="party-card-meta">No Pokémon detected</span></div></div>;
}
