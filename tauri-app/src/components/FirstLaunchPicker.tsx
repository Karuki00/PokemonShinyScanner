import type { GameId, RegionId } from "../types";
import "./FirstLaunchPicker.css";

type Region = { id: RegionId; name: string; subtitle: string; games: GameId[] };
type Game = { id: GameId; name: string; available: boolean };

export function FirstLaunchPicker({ selectedGame, regions, games, onSelect }: {
  selectedGame: GameId;
  regions: Region[];
  games: Game[];
  onSelect: (game: GameId) => void;
}) {
  return (
    <div className="first-launch-backdrop">
      <section className="first-launch-picker" aria-labelledby="scanner-choice-title">
        <span className="eyebrow">POKÉMON SHINY SCANNER</span>
        <h2 id="scanner-choice-title">Choose your region</h2>
        <p className="first-launch-intro">Select the game family you want to scan. More generations will join the scanner as their emulator memory profiles are added.</p>
        <div className="region-choice-grid">
          {regions.map((region) => (
            <article className="region-choice" key={region.id}>
              <div className={`region-emblem region-emblem-${region.id}`}>{region.id === "hoenn" ? "H" : "K"}</div>
              <div><span className="region-kicker">GEN III · {region.id.toUpperCase()}</span><h3>{region.name}</h3><p>{region.subtitle}</p></div>
              <div className="region-game-list">
                {region.games.map((gameId) => {
                  const game = games.find((candidate) => candidate.id === gameId)!;
                  return <button className={`region-game-button ${selectedGame === game.id ? "selected" : ""}`} disabled={!game.available} key={game.id} onClick={() => onSelect(game.id)}><span>{game.name.replace("Pokémon ", "")}</span>{!game.available && <small>COMING SOON</small>}</button>;
                })}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
