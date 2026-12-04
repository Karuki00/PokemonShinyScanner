import type { EvStat, GameId, PokemonIvs } from "../types";

export const EV_STATS: { id: EvStat; label: string }[] = [
  { id: "hp", label: "HP" },
  { id: "attack", label: "Attack" },
  { id: "defense", label: "Defense" },
  { id: "specialAttack", label: "Sp. Attack" },
  { id: "specialDefense", label: "Sp. Defense" },
  { id: "speed", label: "Speed" },
];

export interface EvTrainingRoute {
  pokemon: string;
  yield: number;
  route: string;
}

export type EvRouteSet = Record<EvStat, EvTrainingRoute[]>;

const GEN3_HOENN: EvRouteSet = {
  hp: [{ pokemon: "Marill", yield: 2, route: "Route 117 / 114" }, { pokemon: "Azurill", yield: 1, route: "Route 102" }, { pokemon: "Wailmer", yield: 2, route: "Route 124 fishing" }],
  attack: [{ pokemon: "Poochyena", yield: 1, route: "Routes 101–104" }, { pokemon: "Mightyena", yield: 2, route: "Route 121" }, { pokemon: "Shuppet", yield: 2, route: "Mt. Pyre" }],
  defense: [{ pokemon: "Geodude", yield: 1, route: "Granite Cave" }, { pokemon: "Aron", yield: 1, route: "Granite Cave" }, { pokemon: "Graveler", yield: 2, route: "Victory Road" }],
  specialAttack: [{ pokemon: "Ralts", yield: 1, route: "Route 102" }, { pokemon: "Numel", yield: 1, route: "Fiery Path" }, { pokemon: "Roselia", yield: 2, route: "Route 117" }],
  specialDefense: [{ pokemon: "Tentacool", yield: 1, route: "Hoenn surfing routes" }, { pokemon: "Tentacruel", yield: 2, route: "Hoenn deep-water routes" }, { pokemon: "Dustox", yield: 3, route: "Petalburg Woods" }],
  speed: [{ pokemon: "Wingull", yield: 1, route: "Routes 103–124 surfing" }, { pokemon: "Zigzagoon", yield: 1, route: "Routes 101–104" }, { pokemon: "Zubat", yield: 1, route: "Granite Cave" }],
};

const GEN3_KANTO: EvRouteSet = {
  hp: [{ pokemon: "Slowpoke", yield: 1, route: "Safari Zone fishing" }, { pokemon: "Marill", yield: 2, route: "Safari Zone" }, { pokemon: "Lapras", yield: 2, route: "Silph Co. gift" }],
  attack: [{ pokemon: "Mankey", yield: 1, route: "Routes 3–4" }, { pokemon: "Primeape", yield: 2, route: "Route 23" }, { pokemon: "Machop", yield: 1, route: "Rock Tunnel" }],
  defense: [{ pokemon: "Geodude", yield: 1, route: "Mt. Moon / Rock Tunnel" }, { pokemon: "Graveler", yield: 2, route: "Victory Road" }, { pokemon: "Onix", yield: 1, route: "Rock Tunnel" }],
  specialAttack: [{ pokemon: "Oddish", yield: 1, route: "Routes 5–7 (LeafGreen)" }, { pokemon: "Gastly", yield: 1, route: "Pokémon Tower" }, { pokemon: "Weepinbell", yield: 2, route: "Routes 12–15 (LeafGreen)" }],
  specialDefense: [{ pokemon: "Tentacool", yield: 1, route: "Kanto surfing routes" }, { pokemon: "Tentacruel", yield: 2, route: "Kanto deep-water routes" }, { pokemon: "Psyduck", yield: 1, route: "Safari Zone (FireRed)" }],
  speed: [{ pokemon: "Pidgey", yield: 1, route: "Routes 1–2" }, { pokemon: "Rattata", yield: 1, route: "Routes 1–4" }, { pokemon: "Zubat", yield: 1, route: "Rock Tunnel" }],
};

const GEN5_UNOVA: EvRouteSet = {
  hp: [{ pokemon: "Marill", yield: 2, route: "Route 6 surfing" }, { pokemon: "Palpitoad", yield: 2, route: "Route 6 surfing" }, { pokemon: "Alomomola", yield: 2, route: "Route 4 fishing" }],
  attack: [{ pokemon: "Patrat", yield: 1, route: "Route 19 / 20" }, { pokemon: "Drilbur", yield: 1, route: "Relic Passage dust clouds" }, { pokemon: "Gurdurr", yield: 2, route: "Relic Passage" }],
  defense: [{ pokemon: "Roggenrola", yield: 1, route: "Relic Passage" }, { pokemon: "Boldore", yield: 2, route: "Clay Tunnel" }, { pokemon: "Durant", yield: 2, route: "Victory Road" }],
  specialAttack: [{ pokemon: "Magnemite", yield: 1, route: "Virbank Complex" }, { pokemon: "Koffing", yield: 1, route: "Virbank Complex" }, { pokemon: "Litwick", yield: 1, route: "Celestial Tower" }],
  specialDefense: [{ pokemon: "Frillish", yield: 1, route: "Route 4 surfing" }, { pokemon: "Tentacruel", yield: 2, route: "Route 4 surfing" }, { pokemon: "Mantyke", yield: 1, route: "Route 14 surfing" }],
  speed: [{ pokemon: "Basculin", yield: 2, route: "Route 4 surfing" }, { pokemon: "Zebstrika", yield: 2, route: "Route 7" }, { pokemon: "Skitty", yield: 1, route: "Route 5 hidden grass" }],
};

export const EV_TRAINING_ROUTES: Record<GameId, EvRouteSet> = {
  emerald: GEN3_HOENN,
  ruby: GEN3_HOENN,
  sapphire: GEN3_HOENN,
  firered: GEN3_KANTO,
  leafgreen: GEN3_KANTO,
  black2: GEN5_UNOVA,
};

export const IV_STATS: { key: keyof PokemonIvs; label: string }[] = [
  { key: "hp", label: "HP" },
  { key: "attack", label: "Attack" },
  { key: "defense", label: "Defense" },
  { key: "specialAttack", label: "Sp. Attack" },
  { key: "specialDefense", label: "Sp. Defense" },
  { key: "speed", label: "Speed" },
];
