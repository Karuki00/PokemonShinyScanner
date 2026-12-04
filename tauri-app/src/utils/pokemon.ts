import type { ScannedPokemon } from "../types";

const normalPokemonSprites = import.meta.glob("../assets/pokemon/*.png", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;
const shinyPokemonSprites = import.meta.glob("../assets/pokemon/shiny/*.png", {
  eager: true,
  import: "default",
  query: "?url",
}) as Record<string, string>;

const TYPE_COLORS: Record<string, string> = {
  normal: "#B9AE91", fire: "#BD795F", water: "#7299BD", electric: "#B9A34F",
  grass: "#789C78", ice: "#79AFAE", fighting: "#B87569", poison: "#9A7AA5",
  ground: "#B49A6B", flying: "#8C9CC1", psychic: "#B77C9B", bug: "#91A05C",
  rock: "#A69770", ghost: "#8275A5", dragon: "#8274B9", dark: "#81766F",
  steel: "#8799A7", fairy: "#BD91A9",
};

export function getSpriteUrl(pokemon: ScannedPokemon) {
  if (!pokemon.nationalDex) return "";
  const spriteSet = pokemon.shiny ? shinyPokemonSprites : normalPokemonSprites;
  return spriteSet[`../assets/pokemon${pokemon.shiny ? "/shiny" : ""}/${pokemon.nationalDex}.png`] ?? "";
}

export function getPokemonColor(pokemon: ScannedPokemon) {
  return TYPE_COLORS[pokemon.primaryType?.toLowerCase() ?? "grass"] ?? TYPE_COLORS.grass;
}

export function getTotalIv(pokemon: ScannedPokemon) {
  return Object.values(pokemon.ivs).reduce((total, value) => total + value, 0);
}

export function formatPid(pid: number) {
  return pid.toString(16).toUpperCase().padStart(8, "0");
}
