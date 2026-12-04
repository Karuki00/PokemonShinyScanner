import { useEffect, useState, type CSSProperties } from "react";
import type { EvStat, EvValues, HuntMode, HuntSession, ManualHuntFailureReason, ManualHuntTiming, PartyUpdate, PcStorageUpdate, PokemonEvs, ScannedPokemon, StarterTarget } from "../types";
import { PokemonCard, PokemonSprite } from "../components/PokemonDisplay";
import { PageHeading } from "../components/ui/PageHeading";
import { formatPid, getPokemonColor, getTotalIv } from "../utils/pokemon";
import { EV_STATS, IV_STATS, type EvRouteSet } from "./scannerPageConstants";

export function PcStoragePage({
  storage,
  selectedBox,
  onSelectBox,
  onSelectPokemon,
}: {
  storage: PcStorageUpdate;
  selectedBox: number;
  onSelectBox: (box: number) => void;
  onSelectPokemon: (pokemon: ScannedPokemon) => void;
}) {
  const activeBox = storage.boxes.find((box) => box.index === selectedBox);

  return (
    <div className="page-content pcbox-screen pc-storage-page">
      <PageHeading
        eyebrow="READ-ONLY EMULATOR MEMORY"
        title="Pokémon PC Storage"
        description="Browse the Pokémon stored in your game. This view reads live save memory and never changes it."
        symbol="▦"
        meta={<span className="party-count">{storage.available ? `${storage.totalPokemon} STORED` : "LIVE SCAN"}</span>}
      />

      {!storage.connected || !storage.available ? (
        <div className="empty-state pc-storage-empty">
          <div className="empty-icon">PC</div>
          <h3>{storage.connected ? "PC storage not available" : "Waiting for emulator scan"}</h3>
          <p>{storage.message}</p>
        </div>
      ) : (
        <>
          {activeBox && (
            <section className="pc-storage-box" aria-label={`Box ${activeBox.index + 1}`}>
              <div className="pc-storage-slots">
                {activeBox.slots.map((pokemon, index) => pokemon ? (
                  <button
                    type="button"
                    className={`pc-storage-slot occupied${pokemon.shiny ? " shiny" : ""}`}
                    key={index}
                    onClick={() => onSelectPokemon(pokemon)}
                    aria-label={`${pokemon.shiny ? "Shiny " : ""}${pokemon.speciesName}, box ${activeBox.index + 1}, slot ${index + 1}, shiny value ${pokemon.shinyValue}`}
                  >
                    <span className="pc-slot-index">{String(index + 1).padStart(2, "0")}</span>
                    <PokemonSprite pokemon={pokemon} className="pc-storage-sprite" />
                    {pokemon.shiny && <span className="pc-storage-shiny">SHINY</span>}
                    <strong>{pokemon.speciesName}</strong>
                    <small>SV {pokemon.shinyValue}</small>
                  </button>
                ) : activeBox.invalidSlots.includes(index + 1) ? (
                  <div className="pc-storage-slot invalid" key={index} aria-label={`Unverified Pokemon data in slot ${index + 1}`}>
                    <span className="pc-slot-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="pc-invalid-mark" aria-hidden="true">!</span>
                    <small>Unverified</small>
                  </div>
                ) : (
                  <div className="pc-storage-slot empty" key={index} aria-label={`Empty slot ${index + 1}`}>
                    <span className="pc-slot-index">{String(index + 1).padStart(2, "0")}</span>
                    <span className="pc-empty-ball" aria-hidden="true">+</span>
                    <small>Empty</small>
                  </div>
                ))}
              </div>
            </section>
          )}

          {activeBox && (
            <nav className="pc-box-pager" aria-label="PC box pagination">
              <button
                type="button"
                className="pc-box-page-button"
                disabled={selectedBox <= 0}
                onClick={() => onSelectBox(Math.max(0, selectedBox - 1))}
                aria-label="Previous box"
              >
                <span aria-hidden="true">&lt;</span>
                <small>PREVIOUS</small>
              </button>
              <div className="pc-box-page-current" aria-live="polite">
                <small>PC BOX</small>
                <div><strong>{String(activeBox.index + 1).padStart(2, "0")}</strong><span>/ 14</span></div>
                <em>{activeBox.occupiedCount} / 30 STORED{storage.currentBox === activeBox.index ? " | GAME SELECTED" : ""}</em>
              </div>
              <button
                type="button"
                className="pc-box-page-button"
                disabled={selectedBox >= storage.boxes.length - 1}
                onClick={() => onSelectBox(Math.min(storage.boxes.length - 1, selectedBox + 1))}
                aria-label="Next box"
              >
                <small>NEXT</small>
                <span aria-hidden="true">&gt;</span>
              </button>
            </nav>
          )}
        </>
      )}
    </div>
  );
}
export function PokemonDetails({
  pokemon,
  hideArt = false,
  huntCounter,
  huntCounterLabel,
  onReset,
  onIncrement,
  counterAutomatically,
  lowestShinyValue,
  highestIV,
  evTarget,
  onEvTargetChange,
  evRoutes,
}: {
  pokemon: ScannedPokemon;
  hideArt?: boolean;
  huntCounter?: number;
  huntCounterLabel?: string;
  onReset?: () => void;
  onIncrement?: () => void;
  counterAutomatically?: boolean;
  lowestShinyValue?: number | null;
  highestIV?: number | null;
  evTarget?: EvValues;
  onEvTargetChange?: (stat: EvStat, value: number) => void;
  evRoutes?: EvRouteSet;
}) {
  const totalIv = getTotalIv(pokemon);
  const color = getPokemonColor(pokemon);
  const [activeTab, setActiveTab] = useState<
    "overview" | "ivs" | "stats" | "training" | "hunt" | "trainer"
  >("overview");

  const tabs = [
    { id: "overview" as const, label: "Summary", icon: "◉" },
    { id: "ivs" as const, label: "IVs", icon: "◆" },
    { id: "stats" as const, label: "Battle stats", icon: "▥" },
    ...(evTarget && onEvTargetChange ? [{ id: "training" as const, label: "Training", icon: "⬡" }] : []),
    ...(huntCounter !== undefined ? [{ id: "hunt" as const, label: "Hunt", icon: "⌖" }] : []),
    { id: "trainer" as const, label: "Trainer data", icon: "▤" },
  ];

  return (
    <section
      className={`pokemon-detail-panel summary-panel ${hideArt ? "details-only" : ""}`}
      style={{ "--pokemon-color": color } as CSSProperties}
    >
      <div className="summary-layout">
        <div className="summary-content">
          <div className="summary-tab-bar" role="tablist" aria-label="Pokémon information">
            {tabs.map((tab) => (
              <button
                type="button"
                key={tab.id}
                role="tab"
                aria-selected={activeTab === tab.id}
                className={activeTab === tab.id ? "selected" : ""}
                onClick={() => setActiveTab(tab.id)}
              >
                <span aria-hidden="true">{tab.icon}</span>
                {tab.label}
              </button>
            ))}
          </div>

          <div className="summary-tab-panel" role="tabpanel">
            {activeTab === "overview" && (
              <div className="summary-identity">
                <div className="summary-title-row">
                  <span className="eyebrow">POKÉMON SUMMARY</span>
                  {onReset && (
                    <button type="button" className="reset-hunt-button" onClick={onReset}>
                      ↻ Reset Counter
                    </button>
                  )}
                </div>
                <h2>{pokemon.speciesName}</h2>

                <div className="summary-badges">
                  <span className="summary-badge">{pokemon.natureName} Nature</span>
                  <span className={`badge ${pokemon.checksumValid ? "valid" : "invalid"}`}>
                    {pokemon.checksumValid ? "DATA VERIFIED" : "INVALID DATA"}
                  </span>
                </div>

                <div className="summary-info-grid">
                  <div><span>ABILITY</span><strong>{pokemon.abilityName}</strong></div>
                  <div>
                    <span>SHINY VALUE</span>
                    <strong className={pokemon.shiny ? "shiny-text" : ""}>
                      {pokemon.shiny ? "SHINY" : "Not shiny"}
                    </strong>
                    <small>SV {pokemon.shinyValue.toLocaleString()} / 65,536</small>
                    {lowestShinyValue !== undefined && (
                      <small className="summary-lowest-sv">
                        LOWEST SV {lowestShinyValue === null ? "—" : lowestShinyValue.toLocaleString()}
                      </small>
                    )}
                  </div>
                  <div><span>PERSONALITY</span><strong>{formatPid(pokemon.pid)}</strong></div>
                  <div>
                    <span>IV TOTAL</span>
                    <strong>{totalIv} / 186</strong>
                    {highestIV !== undefined && (
                      <small className="summary-highest-iv">
                        HIGHEST IV {highestIV === null ? "—" : `${highestIV} / 186`}
                      </small>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "ivs" && (
              <div className="summary-stat-columns">
                <div className="summary-iv-section">
                  <div className="summary-section-title">
                    <div><span className="eyebrow">INDIVIDUAL VALUES</span><h3>Stat Potential</h3></div>
                    <strong>{totalIv} / 186</strong>
                  </div>
                  <div className="summary-iv-grid">
                    {IV_STATS.map(({ key, label }) => {
                      const value = pokemon.ivs[key];
                      return (
                        <div className="summary-iv-card" key={key}>
                          <div className="summary-iv-header">
                            <span>{label}</span>
                            <strong>{value}<small>/31</small></strong>
                          </div>
                          <div className="summary-iv-track">
                            <div className="summary-iv-fill" style={{ width: `${(value / 31) * 100}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "stats" && (
              <div className="summary-stat-columns">
                <div className="summary-iv-section">
                  <div className="summary-section-title">
                    <div>
                      <span className="eyebrow">BATTLE STATS</span>
                      <h3>Actual stats{pokemon.level !== null ? ` · Level ${pokemon.level}` : ""}</h3>
                    </div>
                    <span className="summary-badge">{pokemon.stats ? "READ FROM MEMORY" : "WAITING"}</span>
                  </div>
                  <div className="summary-iv-grid">
                    {[
                      ["HP", pokemon.stats?.hp ?? "—"],
                      ["ATK", pokemon.stats?.attack ?? "—"],
                      ["DEF", pokemon.stats?.defense ?? "—"],
                      ["SP. ATK", pokemon.stats?.specialAttack ?? "—"],
                      ["SP. DEF", pokemon.stats?.specialDefense ?? "—"],
                      ["SPEED", pokemon.stats?.speed ?? "—"],
                    ].map(([label, value]) => (
                      <div className="summary-iv-card" key={label}>
                        <div className="summary-iv-header"><span>{label}</span><strong>{value}</strong></div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "training" && evTarget && onEvTargetChange && (
              <EvTrainingSummary
                evs={pokemon.evs}
                target={evTarget}
                onTargetChange={onEvTargetChange}
                routes={evRoutes}
              />
            )}

            {activeTab === "hunt" && huntCounter !== undefined && (
              <div className="summary-hunt-panel">
                <span className="eyebrow">CURRENT HUNT</span>
                <div className="summary-hunt-count">
                  <strong>{huntCounter.toLocaleString()}</strong>
                  <span>{huntCounterLabel ?? "ENCOUNTERS"}</span>
                </div>
                <div className="summary-hunt-metrics">
                  {lowestShinyValue !== undefined && (
                    <div><span>LOWEST SV</span><strong>{lowestShinyValue === null ? "—" : lowestShinyValue.toLocaleString()}</strong></div>
                  )}
                  {highestIV !== undefined && (
                    <div><span>HIGHEST IV</span><strong>{highestIV === null ? "—" : `${highestIV} / 186`}</strong></div>
                  )}
                  <div><span>SHINY</span><strong>{pokemon.shiny ? "FOUND" : "NOT FOUND"}</strong></div>
                </div>
                {onIncrement && !counterAutomatically && (
                  <button type="button" className="secondary-button" onClick={onIncrement}>
                    +1 Manual Count
                  </button>
                )}
              </div>
            )}

            {activeTab === "trainer" && (
              <div className="summary-trainer-panel">
                <span className="eyebrow">TRAINER &amp; POKÉMON DATA</span>
                <div className="details-grid">
                  <div><span>Trainer ID</span><strong>{pokemon.trainerId}</strong></div>
                  <div><span>Secret ID</span><strong>{pokemon.secretId}</strong></div>
                  <div><span>Nature ID</span><strong>{pokemon.natureId}</strong></div>
                  <div><span>Ability Number</span><strong>{pokemon.abilityNumber}</strong></div>
                  <div><span>Original Trainer ID</span><strong>{formatPid(pokemon.otid)}</strong></div>
                  <div><span>Personality Value</span><strong>{formatPid(pokemon.pid)}</strong></div>
                </div>
              </div>
            )}
          </div>
        </div>

        {!hideArt && (
          <div className="summary-art">
            <div className="summary-dex">
              NATIONAL DEX
              <strong>#{String(pokemon.nationalDex).padStart(3, "0")}</strong>
            </div>
            <PokemonSprite pokemon={pokemon} className="summary-sprite" />
            {huntCounter !== undefined && (
              <div className="hunt-counter-chip summary-counter-chip">
                <span>{huntCounterLabel}</span>
                <strong>{huntCounter.toLocaleString()}</strong>
              </div>
            )}
            {pokemon.shiny && <span className="summary-shiny">✦ SHINY</span>}
          </div>
        )}
      </div>
    </section>
  );
}


function totalEvs(values: EvValues) {
  return EV_STATS.reduce((sum, { id }) => sum + values[id], 0);
}

export function EvTrainingSummary({
  evs,
  target,
  onTargetChange,
  routes,
}: {
  evs: PokemonEvs;
  target: EvValues;
  onTargetChange: (stat: EvStat, value: number) => void;
  routes?: EvRouteSet;
}) {
  const [selectedTrainingStat, setSelectedTrainingStat] = useState<EvStat>("hp");
  const activeTrainingStat = EV_STATS.find(({ id }) => id === selectedTrainingStat) ?? EV_STATS[0];
  const total = totalEvs(evs);
  const targetTotal = totalEvs(target);
  const progress = targetTotal === 0
    ? 0
    : Math.min(100, Math.round(
      (EV_STATS.reduce((sum, { id }) => sum + Math.min(evs[id], target[id]), 0) / targetTotal) * 100,
    ));
  const remaining = EV_STATS.reduce(
    (sum, { id }) => sum + Math.max(0, target[id] - evs[id]),
    0,
  );

  return (
    <div className="summary-ev-section">
      <div className="summary-section-title">
        <div>
          <span className="eyebrow">EFFORT VALUES</span>
          <h3>EV Training</h3>
        </div>
        <strong>{total}/510 <small className="ev-available-points">{Math.max(0, 510 - total)} available</small></strong>
      </div>

      <div className="ev-progress-summary">
        <div>
          <span>SPREAD GOAL</span>
          <strong>{targetTotal}/510 EVs planned</strong>
        </div>
        <div>
          <span>LEFT TO GOAL</span>
          <strong>{remaining} EVs</strong>
        </div>
        <div className="ev-progress-track">
          <div className="ev-progress-fill" style={{ width: `${progress}%` }} />
        </div>
        <small>{progress}% of planned spread reached · Gained EVs are read from emulator memory.</small>
      </div>

      <div className="ev-stat-list">
        {EV_STATS.map(({ id, label }) => (
          <div className={`ev-stat-row ev-stat-${id}${selectedTrainingStat === id ? " selected" : ""}`} data-stat={id} key={id}>
            <button
              type="button"
              className="ev-stat-name"
              aria-label={`View ${label} training options`}
              aria-pressed={selectedTrainingStat === id}
              onClick={() => setSelectedTrainingStat(id)}
            >
              <span className="ev-stat-hex" aria-hidden="true">⬡</span>
              <span><strong>{label}</strong><small>{selectedTrainingStat === id ? "Routes shown below" : "View training options"}</small></span>
              <span className="ev-stat-chevron" aria-hidden="true">›</span>
            </button>
            <label>
              <span>GAINED</span>
              <output aria-label={`${label} EVs gained`}>{evs[id]}</output>
            </label>
            <label>
              <span>GOAL</span>
              <input
                aria-label={`${label} EV goal`}
                type="number"
                min={0}
                max={255}
                value={target[id]}
                onChange={(event) => onTargetChange(id, Number(event.target.value))}
              />
              <small className="ev-to-go">{Math.max(0, target[id] - evs[id])} to goal</small>
            </label>
            <div className="ev-stat-meter" aria-label={`${label}: ${evs[id]} of 255 EVs`}>
              <span style={{ width: `${Math.min(100, (evs[id] / 255) * 100)}%` }} />
            </div>
          </div>
        ))}
      </div>

      {routes && (
        <section className={`ev-training-guide ev-stat-${selectedTrainingStat}`} aria-live="polite">
          <div className="ev-training-guide-heading">
            <span>TRAIN WITH</span>
            <div>
              <h4>{activeTrainingStat.label} training options</h4>
              <p>Defeat these Pokémon to earn {activeTrainingStat.label} EVs.</p>
            </div>
          </div>
          <div className="ev-training-route-list">
            {routes[selectedTrainingStat].map(({ pokemon, yield: evYield, route }) => (
              <div className="ev-training-route" key={`${pokemon}-${route}`}>
                <strong>{pokemon}</strong>
                <span>+{evYield} {activeTrainingStat.label} EV{evYield === 1 ? "" : "s"}</span>
                <small>{route}</small>
              </div>
            ))}
          </div>
        </section>
      )}
      <small className="ev-limit-note">Generation III-V limits: 255 EVs per stat and 510 EVs total. Target spreads are saved on this device.</small>
    </div>
  );
}

export function EvTrainingPage({
  party,
  selectedPokemon,
  target,
  onSelectPokemon,
  onEvTargetChange,
  evRoutes,
  gameLabel,
}: {
  party: PartyUpdate;
  selectedPokemon: ScannedPokemon | null;
  target: EvValues | null;
  onSelectPokemon: (pokemon: ScannedPokemon) => void;
  onEvTargetChange: (pokemon: ScannedPokemon, stat: EvStat, value: number) => void;
  evRoutes: EvRouteSet;
  gameLabel: string;
}) {
  return (
    <div className="page-content ev-training-page">
      <PageHeading
        eyebrow={`${gameLabel} · COMPETITIVE PREPARATION`}
        title="EV Training"
        description="EV totals are read from emulator memory. Set target spreads for your party members here."
        symbol="⬡"
        meta={<span className="party-count">{party.partyCount} / 6 MEMBERS</span>}
      />

      {!party.pokemon.length ? (
        <div className="empty-state">
          <div className="empty-icon">✦</div>
          <h3>No party Pokémon detected</h3>
          <p>Start the scanner to read the EV totals stored in your party.</p>
        </div>
      ) : (
        <>
          <div className="ev-party-picker">
            {party.pokemon.map((pokemon) => (
              <PokemonCard
                key={`${pokemon.pid}-${pokemon.partySlot}`}
                pokemon={pokemon}
                slot={pokemon.partySlot}
                selected={selectedPokemon?.partySlot === pokemon.partySlot}
                onClick={() => onSelectPokemon(pokemon)}
              />
            ))}
          </div>

          {selectedPokemon && target && (
            <div className="ev-training-workspace">
              <EvTrainingSummary
                evs={selectedPokemon.evs}
                target={target}
                onTargetChange={(stat, value) => onEvTargetChange(selectedPokemon, stat, value)}
                routes={evRoutes}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function HuntPage({
  mode,
  session,
  partySlotOne,
  latestWild,
  onIncrement,
  onRequestReset,
  onPressDiagnosticA,
  diagnosticStatus,
  onStartAutomaticHunt,
  onStopAutomaticHunt,
  automaticHuntRunning,
  wildHuntStatus,
  onStartAutomaticWildHunt,
  onStopAutomaticWildHunt,
  automaticWildHuntRunning,
  battleUiDiagnosticEnabled,
  battleUiDiagnosticSampleCount,
  onToggleBattleUiDiagnostic,
  starterTarget,
  onStarterTargetChange,
  scanning,
  automaticHuntSupported,
  counterAutomatically,
  lowestShinyValue,
  manualTiming,
  onStartManualTiming,
  onMarkSweetScentPressed,
  onSweetScentCountdownChange,
  onStopManualTiming,
  onRecordManualFailure,
  onResetManualTiming,
  devRngSweep,
}: {
  mode: HuntMode;
  session: HuntSession | null;
  partySlotOne: ScannedPokemon | null;
  latestWild: ScannedPokemon | null;
  onIncrement: () => void;
  onRequestReset: () => void;
  onPressDiagnosticA: () => void;
  diagnosticStatus: string;
  onStartAutomaticHunt: () => void;
  onStopAutomaticHunt: () => void;
  automaticHuntRunning: boolean;
  wildHuntStatus: string;
  onStartAutomaticWildHunt: () => void;
  onStopAutomaticWildHunt: () => void;
  automaticWildHuntRunning: boolean;
  battleUiDiagnosticEnabled: boolean;
  battleUiDiagnosticSampleCount: number;
  onToggleBattleUiDiagnostic: () => void;
  starterTarget: StarterTarget;
  onStarterTargetChange: (target: StarterTarget) => void;
  scanning: boolean;
  automaticHuntSupported: boolean;
  counterAutomatically: boolean;
  lowestShinyValue: number | null;
  manualTiming: ManualHuntTiming;
  onStartManualTiming: () => void;
  onMarkSweetScentPressed: () => void;
  onSweetScentCountdownChange: (milliseconds: number) => void;
  onStopManualTiming: () => void;
  onRecordManualFailure: (reason: ManualHuntFailureReason) => void;
  onResetManualTiming: () => void;
  devRngSweep: {
    partySlot: number;
    setPartySlot: (slot: number) => void;
    running: boolean;
    status: { attempt: number; targetSeconds: number; message: string };
    start: () => void;
    stop: () => void;
    maxAttempts: number;
    maxTargetSeconds: number;
  };
}) {
  const isStarter = mode === "starter";
  const title = isStarter ? "Starter Hunting" : "Wild Encounter Hunting";
  const description = isStarter
    ? automaticHuntSupported
      ? "Soft resets are counted automatically while the scanner is running."
      : "Track starter encounters manually for this game profile."
    : automaticHuntSupported
      ? "New wild encounters are counted automatically while the scanner is running."
      : "Track wild encounters manually for this game profile.";

  const [failureReason, setFailureReason] = useState<ManualHuntFailureReason>("human-error");
  const [timerNow, setTimerNow] = useState(0);
  const attempts = session?.attempts ?? 0;
  const latestPokemon = isStarter ? partySlotOne : latestWild;
  const countdownRemainingMs = manualTiming.countdownEndsAt && timerNow
    ? Math.max(0, manualTiming.countdownEndsAt - timerNow)
    : 0;
  const formatTimer = (duration: number) => `${String(Math.floor(duration / 1000)).padStart(2, "0")}.${String(Math.floor(duration % 1000)).padStart(3, "0")}`;

  useEffect(() => {
    if (!manualTiming.active) return;
    const timer = window.setInterval(() => setTimerNow(Date.now()), 50);
    return () => window.clearInterval(timer);
  }, [manualTiming.active]);

  return (
    <div className={`page-content hunt-page ${isStarter ? "starter-hunt-page" : "wild-hunt-page"}`}>
      <PageHeading
        eyebrow="SHINY HUNTING · TRAINER JOURNAL"
        title={title}
        description={description}
        symbol={isStarter ? "✦" : "⌖"}
        meta={
          <span className="hunt-status active">
            <span />
            {scanning ? "SCANNER CONNECTED" : "SCANNER STOPPED"}
          </span>
        }
      />

      {isStarter && automaticHuntSupported && (
        <details className="hunt-control-drawer" open={automaticHuntRunning}>
          <summary>
            <span aria-hidden="true">✦</span>
            <span><strong>Starter hunt controls</strong><small>{automaticHuntRunning ? "Automatic hunt running" : "Target and input options"}</small></span>
            <b aria-hidden="true">＋</b>
          </summary>
          <section className="starter-input-diagnostic">
            <div>
              <span className="eyebrow">INPUT DIAGNOSTIC</span>
              <p>Watch Emerald's game state, retry A until the chooser is active, then verify the selected starter before confirming.</p>
              <small>{automaticHuntSupported ? "Checks Emerald's input memory after each press. Uses VBA's arrow keys and A binding." : "Automatic starter hunting is only implemented for Pokémon Emerald."}</small>
            </div>
            <label className="starter-target-control">
              <span>Starter target</span>
              <select value={starterTarget} onChange={(event) => onStarterTargetChange(event.target.value as StarterTarget)} disabled={automaticHuntRunning || !automaticHuntSupported}>
                <option value="treecko">Treecko</option>
                <option value="mudkip">Mudkip</option>
                <option value="torchic">Torchic</option>
              </select>
            </label>
            <button
              className="secondary-button"
              onClick={onPressDiagnosticA}
              disabled={!scanning || !automaticHuntSupported}
            >
              Send one A (test)
            </button>
            {!automaticHuntRunning ? (
              <button
                className="primary-button"
                onClick={onStartAutomaticHunt}
                disabled={!scanning || !automaticHuntSupported}
              >
                Start automatic hunt
              </button>
            ) : (
              <button className="reset-button" onClick={onStopAutomaticHunt}>
                Stop automatic hunt
              </button>
            )}
            <strong className="starter-input-status">{diagnosticStatus}</strong>
          </section>
        </details>
      )}

      {!isStarter && automaticHuntSupported && (
        <details className="hunt-control-drawer wild-auto-hunt" open={automaticWildHuntRunning || battleUiDiagnosticEnabled}>
          <summary>
            <span aria-hidden="true">⌖</span>
            <span><strong>Automatic wild hunt</strong><small>{automaticWildHuntRunning ? "Hunt running" : "Automation and diagnostics"}</small></span>
            <b aria-hidden="true">＋</b>
          </summary>
          <section className="starter-input-diagnostic">
            <div>
              <span className="eyebrow">AUTO WILD SHINY / PERFECT IV HUNT</span>
              <p>Stand in grass and start the hunt. It turns in place, chooses Run on non-shiny/non-perfect-IV encounters, and stops when a shiny or perfect-IV Pokémon appears.</p>
            </div>
            {!automaticWildHuntRunning ? (
              <button className="primary-button" onClick={onStartAutomaticWildHunt}>
                Start automatic wild hunt
              </button>
            ) : (
              <button className="reset-button" onClick={onStopAutomaticWildHunt}>
                Stop wild hunt
              </button>
            )}
            <strong className="starter-input-status">{wildHuntStatus}</strong>
            {import.meta.env.DEV && <div className="battle-ui-diagnostic-controls">
              <div>
                <span className="eyebrow">BATTLE UI DIAGNOSTICS</span>
                <small>Captures only when candidate memory signals change. State labels are provisional; no emulator input is sent.</small>
              </div>
              <button className="secondary-button" onClick={onToggleBattleUiDiagnostic} disabled={!scanning}>
                {battleUiDiagnosticEnabled ? "Stop capture" : "Start capture"}
              </button>
              <small>{battleUiDiagnosticSampleCount} state changes captured in memory for development.</small>
            </div>}
          </section>
        </details>
      )}

      {false && import.meta.env.DEV && !isStarter && (
        <section className="manual-timing-panel">
          <div>
            <span className="eyebrow">SWEET SCENT TIMER</span>
            <h3>Two-stage RNG timing</h3>
            <p>Start the reset countdown, reset the emulator at zero, then follow the target Sweet Scent countdown and press Sweet Scent at its zero cue.</p>
          </div>
          <div className="manual-timing-display">
            <strong>{manualTiming.phase === "reset-countdown" || manualTiming.phase === "sweet-scent-countdown" ? formatTimer(countdownRemainingMs) : manualTiming.phase === "waiting-encounter" ? "WAIT" : "00.000"}</strong>
            <span>{manualTiming.shinyFound ? "SHINY FOUND" : manualTiming.phase === "reset-countdown" ? countdownRemainingMs > 0 ? "RESET AT ZERO" : "RESET NOW" : manualTiming.phase === "sweet-scent-countdown" ? countdownRemainingMs > 0 ? "SWEET SCENT AT ZERO" : "PRESS SWEET SCENT" : manualTiming.phase === "waiting-encounter" ? "WAITING FOR ENCOUNTER" : "READY TO START"}</span>
          </div>
          <div className="manual-timing-actions">
            {manualTiming.phase === "ready" || manualTiming.phase === "shiny-found" ? <button className="primary-button" onClick={onStartManualTiming}>Start 5-second reset countdown</button> : null}
            {manualTiming.phase === "sweet-scent-countdown" ? <button className="primary-button" onClick={onMarkSweetScentPressed} disabled={countdownRemainingMs > 0}>I pressed Sweet Scent</button> : null}
            {manualTiming.active ? <button className="reset-button" onClick={onStopManualTiming}>Stop timing</button> : null}
            <button className="secondary-button" onClick={onResetManualTiming}>Reset timing session</button>
          </div>
          <label className="sweet-scent-delay-control">
            <span>Sweet Scent countdown (seconds)</span>
            <input
              type="number"
              min="10"
              max="3600"
              step="0.1"
              value={(manualTiming.sweetScentCountdownMs / 1000).toFixed(1)}
              disabled={manualTiming.active}
              onChange={(event) => onSweetScentCountdownChange(Math.max(100, Number(event.target.value) * 1000))}
            />
            <small>This is a calibration placeholder until the target-frame calculator is connected.</small>
          </label>
          {!manualTiming.shinyFound && (
            <div className="manual-failure-controls">
              <label>
                <span>Failed attempt reason</span>
                <select value={failureReason} onChange={(event) => setFailureReason(event.target.value as ManualHuntFailureReason)}>
                  <option value="non-shiny">Non-shiny encounter</option>
                  <option value="late-input">Late input</option>
                  <option value="human-error">Human error</option>
                  <option value="other">Other</option>
                </select>
              </label>
              <button className="secondary-button" onClick={() => onRecordManualFailure(failureReason)}>Record failure / prepare next reset</button>
            </div>
          )}
          <small className="manual-timing-summary">Attempts: {manualTiming.attempts} · Failed records: {manualTiming.failures.length}</small>
          {manualTiming.failures.length > 0 && (
            <ol className="manual-failure-log">
              {manualTiming.failures.map((failure, index) => (
                <li key={`${failure.timestamp}-${index}`}>
                  <span>{failure.reason.replace("-", " ")}</span>
                  <strong>{formatTimer(failure.durationMs)}</strong>
                  {failure.shinyValue !== null && <small>SV {failure.shinyValue}</small>}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {false && import.meta.env.DEV && !isStarter && (
        <section className="manual-timing-panel rng-sweep-panel">
          <div>
            <span className="eyebrow">DEVELOPMENT AUTOMATION</span>
            <h3>Sweet Scent sweep</h3>
            <p>Runs up to {devRngSweep.maxAttempts} reset attempts. The target begins at 10 seconds, increases by one second every 10 attempts, and stops at {devRngSweep.maxTargetSeconds} seconds.</p>
          </div>
          <div className="rng-sweep-controls">
            <label className="sweet-scent-delay-control">
              <span>Oddish party slot</span>
              <select value={devRngSweep.partySlot} onChange={(event) => devRngSweep.setPartySlot(Number(event.target.value))} disabled={devRngSweep.running}>
                {[1, 2, 3, 4, 5, 6].map((slot) => <option key={slot} value={slot}>Slot {slot}</option>)}
              </select>
              <small>Sequence: Enter → Down → A → party slot {devRngSweep.partySlot} → A → Down → A at zero.</small>
            </label>
            {!devRngSweep.running ? (
              <button className="primary-button" onClick={() => void devRngSweep.start()} disabled={!scanning || !automaticHuntSupported}>Start 300-attempt sweep</button>
            ) : (
              <button className="reset-button" onClick={devRngSweep.stop}>Stop sweep</button>
            )}
          </div>
          <strong className="starter-input-status">Attempt {devRngSweep.status.attempt || "—"}/{devRngSweep.maxAttempts} · target {devRngSweep.status.targetSeconds}.000s · {devRngSweep.status.message}</strong>
        </section>
      )}

      <section className="hunt-summary-card">
        {latestPokemon ? (
          <PokemonDetails
            pokemon={latestPokemon}
            huntCounter={attempts}
            huntCounterLabel={isStarter ? "RESETS" : "ENCOUNTERS"}
            onReset={onRequestReset}
            onIncrement={isStarter && !counterAutomatically ? onIncrement : undefined}
            counterAutomatically={counterAutomatically}
            lowestShinyValue={isStarter ? undefined : lowestShinyValue}
            highestIV={isStarter ? undefined : (session?.highestIV ?? null)}
          />
        ) : (
          <div className="hunt-empty-summary">
            <span className="eyebrow">{isStarter ? "STARTER HUNT" : "WILD ENCOUNTER"}</span>
            <h3>{isStarter ? "Waiting for your starter" : "Waiting for a wild Pokémon"}</h3>
            <p>
              {isStarter
                ? "Party slot 01 will appear here when a Pokémon is detected."
                : "Start the scanner and encounter a wild Pokémon in the selected game."}
            </p>
            <span className="hunt-empty-symbol" aria-hidden="true">{isStarter ? "✦" : "⌖"}</span>
          </div>
        )}
      </section>
    </div>
  );
}