import { useRef, useState } from "react";
import { playFiveSecondCountdown } from "../../utils/huntAudio";
import { buildSweetScentSequence, type SweetScentInputKey } from "./sweetScentSequence";

const PARTY_SLOT_STORAGE_KEY = "emerald-iv-scanner-rng-sweet-scent-party-slot";
const MAX_ATTEMPTS = 300;
const MAX_TARGET_SECONDS = 25;
const DEFAULT_TARGET_SECONDS = 10;
const ATTEMPTS_PER_STEP = 10;
const STEP_SECONDS = 1;
const RESET_COUNTDOWN_MS = 5_000;
const ENCOUNTER_TIMEOUT_MS = 20_000;
const TITLE_ADVANCE_INTERVAL_MS = 1_250;

export interface RngSweepStatus {
  attempt: number;
  targetSeconds: number;
  message: string;
}

interface UseRngSweepOptions {
  isScanning: () => boolean;
  isOverworldReady: () => boolean;
  getEncounterVersion: () => number;
  getLatestWild: () => { shiny: boolean; speciesName: string } | null;
  sendKey: (key: SweetScentInputKey | "soft_reset") => Promise<void>;
  appendLog: (kind: "reset" | "timer" | "input" | "encounter", message: string, detail?: string) => void;
}

function loadPartySlot() {
  const saved = Number(localStorage.getItem(PARTY_SLOT_STORAGE_KEY));
  return Number.isInteger(saved) && saved >= 1 && saved <= 6 ? saved : 2;
}

function sleep(milliseconds: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, milliseconds));
}

export function useRngSweep({
  isScanning,
  isOverworldReady,
  getEncounterVersion,
  getLatestWild,
  sendKey,
  appendLog,
}: UseRngSweepOptions) {
  const [partySlot, setPartySlotState] = useState(loadPartySlot);
  const [running, setRunning] = useState(false);
  const [status, setStatus] = useState<RngSweepStatus>({ attempt: 0, targetSeconds: DEFAULT_TARGET_SECONDS, message: "Ready" });
  const runningRef = useRef(false);

  function setPartySlot(slot: number) {
    const next = Math.min(6, Math.max(1, Math.round(slot)));
    setPartySlotState(next);
    localStorage.setItem(PARTY_SLOT_STORAGE_KEY, String(next));
  }

  async function waitFor(predicate: () => boolean, timeoutMs: number) {
    const deadline = Date.now() + timeoutMs;
    while (runningRef.current && Date.now() < deadline) {
      if (predicate()) return true;
      await sleep(50);
    }
    return false;
  }

  async function sendSequence() {
    for (const key of buildSweetScentSequence(partySlot)) {
      if (!runningRef.current) return false;
      if (key === "down" || key === "right") {
        appendLog("input", `Sending ${key.toUpperCase()} menu input`, "VBA arrow key navigation");
      }
      await sendKey(key);
      await sleep(90);
    }
    return true;
  }

  async function start() {
    if (runningRef.current) return;
    if (!isScanning()) {
      setStatus((current) => ({ ...current, message: "Start the scanner before starting the sweep." }));
      return;
    }

    runningRef.current = true;
    setRunning(true);
    appendLog("timer", "Automated Sweet Scent sweep started", `Oddish party slot ${partySlot}; maximum ${MAX_ATTEMPTS} attempts`);

    try {
      for (let attempt = 1; attempt <= MAX_ATTEMPTS && runningRef.current; attempt += 1) {
        const targetSeconds = Math.min(MAX_TARGET_SECONDS, DEFAULT_TARGET_SECONDS + Math.floor((attempt - 1) / ATTEMPTS_PER_STEP) * STEP_SECONDS);
        setStatus({ attempt, targetSeconds, message: "Preparing reset" });
        appendLog("timer", `Sweep attempt ${attempt}/${MAX_ATTEMPTS}`, `Target Sweet Scent timing: ${targetSeconds}.000 seconds`);
        if (import.meta.env.DEV) playFiveSecondCountdown();
        await sleep(RESET_COUNTDOWN_MS);
        if (!runningRef.current) break;

        const resetAt = performance.now();
        await sendKey("soft_reset");
        appendLog("reset", "Automated reset sent", `Attempt ${attempt}; Sweet Scent target ${targetSeconds}.000 seconds`);
        setStatus({ attempt, targetSeconds, message: "Waiting 5 seconds before first title-screen A/Z input" });
        await sleep(5_000);
        if (!runningRef.current) break;
        setStatus({ attempt, targetSeconds, message: "Advancing Emerald boot screens (A 1/5)" });
        for (let press = 1; press <= 5; press += 1) {
          if (!runningRef.current) break;
          if (press > 1) await sleep(TITLE_ADVANCE_INTERVAL_MS);
          await sendKey("a");
          appendLog("input", `Post-reset A input ${press}/5 sent`, press === 1 ? "Initial black/copyright screen" : "Advancing boot/title/save screens toward overworld");
          setStatus({ attempt, targetSeconds, message: `Advancing Emerald boot screens (A ${press}/5)` });
        }
        if (!runningRef.current) break;
        const overworldReady = await waitFor(isOverworldReady, 15_000);
        if (!overworldReady) throw new Error("Emerald did not return to the overworld after reset.");

        setStatus({ attempt, targetSeconds, message: "Opening Oddish → Sweet Scent" });
        const encounterVersion = getEncounterVersion();
        if (!(await sendSequence())) break;

        const targetAt = resetAt + targetSeconds * 1000;
        while (runningRef.current && performance.now() < targetAt) await sleep(Math.min(25, Math.max(1, targetAt - performance.now())));
        if (!runningRef.current) break;
        if (performance.now() > targetAt + 200) {
          appendLog("input", "Sweet Scent target missed", "Menu navigation took longer than the configured target");
        } else {
          setStatus({ attempt, targetSeconds, message: "Pressing Sweet Scent" });
          await sendKey("a");
          appendLog("input", "Automated Sweet Scent input sent", `Target ${targetSeconds}.000 seconds`);
        }

        const encounterReady = await waitFor(() => getEncounterVersion() > encounterVersion, ENCOUNTER_TIMEOUT_MS);
        if (!encounterReady) {
          appendLog("encounter", "No encounter detected", `Attempt ${attempt} will reset`);
          continue;
        }
        const pokemon = getLatestWild();
        if (pokemon?.shiny) {
          setStatus({ attempt, targetSeconds, message: `Shiny found: ${pokemon.speciesName}` });
          appendLog("encounter", "Automated sweep stopped on shiny", pokemon.speciesName);
          break;
        }
        setStatus({ attempt, targetSeconds, message: `Failed: ${pokemon?.speciesName ?? "unknown encounter"}` });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setStatus((current) => ({ ...current, message: `Stopped: ${message}` }));
      appendLog("input", "Automated Sweet Scent sweep stopped", message);
    } finally {
      runningRef.current = false;
      setRunning(false);
    }
  }

  function stop() {
    runningRef.current = false;
    setRunning(false);
    setStatus((current) => ({ ...current, message: "Stopped by user" }));
    appendLog("timer", "Automated Sweet Scent sweep stopped");
  }

  return { partySlot, setPartySlot, running, status, start, stop, maxAttempts: MAX_ATTEMPTS, maxTargetSeconds: MAX_TARGET_SECONDS };
}
