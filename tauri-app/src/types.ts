export interface PokemonIvs {
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  specialAttack: number;
  specialDefense: number;
}

export type PokemonEvs = PokemonIvs;

export interface PokemonStats {
  hp: number;
  attack: number;
  defense: number;
  speed: number;
  specialAttack: number;
  specialDefense: number;
}

export interface ScannedPokemon {
  partySlot: number;
  pid: number;
  otid: number;
  trainerId: number;
  secretId: number;
  species: number;
  speciesName: string;
  nationalDex: number;
  natureId: number;
  natureName: string;
  shinyValue: number;
  shiny: boolean;
  abilityNumber: number;
  abilityName: string;
  checksumValid: boolean;
  ivs: PokemonIvs;
  evs: PokemonEvs;
  level: number | null;
  stats: PokemonStats | null;
  primaryType?: string;
}

export interface PartyUpdate { connected: boolean; partyCount: number; pokemon: ScannedPokemon[] }
export interface PcBoxSnapshot { index: number; occupiedCount: number; invalidSlots: number[]; slots: (ScannedPokemon | null)[] }
export interface PcStorageUpdate {
  connected: boolean;
  supported: boolean;
  available: boolean;
  currentBox: number | null;
  totalPokemon: number;
  boxes: PcBoxSnapshot[];
  message: string;
}

export interface GameStateUpdate {
  connected: boolean;
  state: string;
  detail: string;
  partyCount: number;
  battleTypeFlags: number;
  emeraldCallback2: number;
  starterSelectionReady: boolean;
  starterConfirmationReady: boolean;
  emeraldStarterSelection: number | null;
  battleActionMenuReady: boolean;
  battleActionMenuCursor: number | null;
  wildAppearedTextReady: boolean;
  wildEscapedTextReady: boolean;
  battleTextReady: boolean;
  emeraldInBattle: boolean | null;
  emeraldPokeballCount: number | null;
  emeraldBagMenuReady: boolean;
  emeraldBagPocket: number | null;
  emeraldBagCursor: number | null;
  emeraldNicknamePromptReady: boolean;
  emeraldNicknamePromptCursor: number | null;
  emeraldDexRegistrationReady: boolean;
  emeraldCatchConfirmed: boolean;
  emeraldOverworldReady: boolean;
  emeraldBattleOutcome: number | null;
  emeraldBattleCommunication: number[] | null;
  emeraldBattleTextStringId: number | null;
  emeraldCaughtSpecies: number | null;
  emeraldWildSpecies: number | null;
  emeraldDexTaskId: number | null;
  emeraldDexTaskFunction: number | null;
  emeraldDexTaskActive: boolean | null;
  emeraldDexPageInputReady: boolean;
  emeraldNamingScreenActive: boolean;
}

export interface BattleUiDiagnosticSample {
  timestampUnixMs: number; gameProfile: string; addressBasis: string;
  ewramProcessBase: string | null; iwramProcessBase: string | null;
  battleTypeFlagsAddress: string | null; battleTypeFlags: number | null;
  activeBattlerAddress: string | null; activeBattler: number | null;
  controllerFunctionAddress: string | null; controllerFunction: number | null;
  battlerControllerFunctions: number[]; controllerExecFlagsAddress: string | null;
  controllerExecFlags: number | null; actionCursorAddress: string | null;
  actionCursor: number | null; currentMenuCandidate: boolean; candidateState: string;
  emeraldInBattleAddress: string | null; emeraldInBattle: boolean | null;
  battleBufferCommandAddress: string | null; battleBufferCommand: number | null;
  battleBufferStringId: number | null; battlerBufferCommands: number[];
  battlerBufferStringIds: number[]; wildAppearedTextCandidate: boolean;
  wildEscapedTextCandidate: boolean; emeraldCallback2: number | null;
  opponentSpecies: number | null; opponentPid: number | null; opponentShiny: boolean | null;
  romFingerprintVerified: boolean;
}

export interface MelonDSMemoryReport {
  pid: number; executable: string; attachmentStatus: string;
  totalCommittedRegions: number; totalReadableRegions: number; totalReadableMemory: number;
  candidateDsRamMappings: string; mappingValidation: string;
}

export type Page = "dashboard" | "party" | "pc-storage" | "pokemon-details" | "ev-training" | "starter" | "wild" | "settings";
export type HuntMode = "starter" | "wild";
export type StarterTarget = "treecko" | "mudkip" | "torchic";
export type EvStat = keyof PokemonIvs;
export type EvValues = Record<EvStat, number>;
export interface PokemonEvTrack { target: EvValues }
export type EvTrackStorage = Record<string, PokemonEvTrack>;
export interface HuntSession {
  attempts: number;
  lowestShinyValue: number | null;
  highestIV?: number | null;
  highestIVFrozen?: boolean;
}
export interface HuntStorage { starter: HuntSession | null; wild: HuntSession | null }
export type ManualHuntFailureReason = "non-shiny" | "late-input" | "human-error" | "other";
export type ManualHuntPhase = "ready" | "reset-countdown" | "sweet-scent-countdown" | "waiting-encounter" | "shiny-found";
export interface ManualHuntFailure {
  reason: ManualHuntFailureReason;
  durationMs: number;
  shinyValue: number | null;
  timestamp: number;
}
export interface ManualHuntTiming {
  active: boolean;
  phase: ManualHuntPhase;
  startedAt: number | null;
  countdownEndsAt: number | null;
  resetCountdownMs: number;
  sweetScentCountdownMs: number;
  elapsedMs: number;
  attempts: number;
  failures: ManualHuntFailure[];
  shinyFound: boolean;
}
export type DevRngLogKind = "reset" | "encounter" | "timer" | "input" | "system";
export interface DevRngLogEntry {
  id: number;
  timestamp: number;
  kind: DevRngLogKind;
  message: string;
  detail?: string;
}
export type GameId = "emerald" | "ruby" | "sapphire" | "firered" | "leafgreen" | "black2";
export type RegionId = "hoenn" | "kanto" | "unova";

export interface GameCapabilities {
  partyScanner: boolean;
  pcStorage: boolean;
  evTraining: boolean;
  starterHunt: boolean;
  wildHunt: boolean;
  automaticStarterHunt: boolean;
  automaticWildHunt: boolean;
}
