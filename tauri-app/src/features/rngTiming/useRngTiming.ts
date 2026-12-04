import { useEffect, useRef, useState } from "react";
import { playFiveSecondCountdown } from "../../utils/huntAudio";
import type { DevRngLogEntry, ManualHuntFailureReason, ManualHuntTiming, ScannedPokemon } from "../../types";

export const MANUAL_TIMING_STORAGE_KEY = "emerald-iv-scanner-manual-wild-timing";
export const MIN_SWEET_SCENT_COUNTDOWN_MS = 10_000;

export const EMPTY_MANUAL_TIMING: ManualHuntTiming = {
  active: false,
  phase: "ready",
  startedAt: null,
  countdownEndsAt: null,
  resetCountdownMs: 5000,
  sweetScentCountdownMs: MIN_SWEET_SCENT_COUNTDOWN_MS,
  elapsedMs: 0,
  attempts: 0,
  failures: [],
  shinyFound: false,
};

function loadManualTiming(): ManualHuntTiming {
  try {
    const saved = localStorage.getItem(MANUAL_TIMING_STORAGE_KEY);
    if (!saved) return EMPTY_MANUAL_TIMING;
    const parsed = JSON.parse(saved) as Partial<ManualHuntTiming>;
    return {
      ...EMPTY_MANUAL_TIMING,
      ...parsed,
      phase: parsed.phase ?? (parsed.active ? "reset-countdown" : "ready"),
      countdownEndsAt: parsed.countdownEndsAt ?? null,
      resetCountdownMs: parsed.resetCountdownMs ?? 5000,
      sweetScentCountdownMs: Math.max(MIN_SWEET_SCENT_COUNTDOWN_MS, parsed.sweetScentCountdownMs ?? MIN_SWEET_SCENT_COUNTDOWN_MS),
    };
  } catch {
    return EMPTY_MANUAL_TIMING;
  }
}

export function useRngTiming(
  appendLog: (kind: DevRngLogEntry["kind"], message: string, detail?: string) => void,
) {
  const [manualTiming, setManualTiming] = useState<ManualHuntTiming>(loadManualTiming);
  const manualTimingRef = useRef(manualTiming);

  useEffect(() => {
    manualTimingRef.current = manualTiming;
    localStorage.setItem(MANUAL_TIMING_STORAGE_KEY, JSON.stringify(manualTiming));
  }, [manualTiming]);

  function getElapsed(timing: ManualHuntTiming, now = Date.now()) {
    return timing.elapsedMs + (timing.startedAt ? Math.max(0, now - timing.startedAt) : 0);
  }

  function startManualTiming() {
    appendLog("timer", "Reset countdown started", "Reset the emulator when the countdown reaches zero");
    if (import.meta.env.DEV) playFiveSecondCountdown();
    const resetCountdownMs = manualTiming.resetCountdownMs;
    setManualTiming((current) => ({
      ...current,
      active: true,
      phase: "reset-countdown",
      startedAt: Date.now(),
      countdownEndsAt: Date.now() + current.resetCountdownMs,
      elapsedMs: 0,
      shinyFound: false,
    }));
    window.setTimeout(() => {
      if (manualTimingRef.current.phase !== "reset-countdown") return;
      const sweetScentCountdownMs = manualTimingRef.current.sweetScentCountdownMs;
      appendLog("reset", "Reset countdown reached zero", "Reset now; Sweet Scent target countdown started");
      setManualTiming((current) => ({
        ...current,
        active: true,
        phase: "sweet-scent-countdown",
        countdownEndsAt: Date.now() + sweetScentCountdownMs,
      }));
      if (import.meta.env.DEV) {
        window.setTimeout(() => {
          if (manualTimingRef.current.phase === "sweet-scent-countdown") playFiveSecondCountdown();
        }, Math.max(0, sweetScentCountdownMs - 5000));
      }
      window.setTimeout(() => {
        if (manualTimingRef.current.phase !== "sweet-scent-countdown") return;
        appendLog("input", "Sweet Scent zero reached", "Sweet Scent input window is active; waiting for encounter");
        const nextTiming: ManualHuntTiming = {
          ...manualTimingRef.current,
          active: false,
          phase: "waiting-encounter",
          countdownEndsAt: null,
        };
        manualTimingRef.current = nextTiming;
        setManualTiming(nextTiming);
      }, sweetScentCountdownMs);
    }, resetCountdownMs);
  }

  function markSweetScentPressed() {
    appendLog("input", "Sweet Scent pressed", "Waiting for encounter result");
    setManualTiming((current) => ({ ...current, active: false, phase: "waiting-encounter", countdownEndsAt: null }));
  }

  function stopManualTiming() {
    appendLog("timer", "Manual timer stopped");
    setManualTiming((current) => ({
      ...current,
      active: false,
      phase: "ready",
      startedAt: null,
      countdownEndsAt: null,
      elapsedMs: getElapsed(current),
    }));
  }

  function recordManualFailure(reason: ManualHuntFailureReason, pokemon: ScannedPokemon | null = null) {
    appendLog(
      reason === "non-shiny" ? "encounter" : "input",
      `Failed attempt: ${reason.replace("-", " ")}`,
      pokemon ? `${pokemon.speciesName} · SV ${pokemon.shinyValue}` : "Manual entry",
    );
    setManualTiming((current) => {
      const now = Date.now();
      return {
        ...current,
        active: false,
        phase: "ready",
        startedAt: null,
        countdownEndsAt: null,
        elapsedMs: getElapsed(current, now),
        attempts: current.attempts + 1,
        failures: [...current.failures, { reason, durationMs: getElapsed(current, now), shinyValue: pokemon?.shinyValue ?? null, timestamp: now }],
        shinyFound: false,
      };
    });
  }

  function finishManualTimingOnShiny() {
    appendLog("encounter", "Shiny found — timer stopped", "Manual timing session completed");
    setManualTiming((current) => ({
      ...current,
      active: false,
      phase: "shiny-found",
      startedAt: null,
      countdownEndsAt: null,
      elapsedMs: getElapsed(current),
      shinyFound: true,
    }));
  }

  function resetManualTiming() {
    appendLog("timer", "Manual timing session cleared");
    setManualTiming(EMPTY_MANUAL_TIMING);
  }

  function updateSweetScentCountdown(milliseconds: number) {
    setManualTiming((current) => ({
      ...current,
      sweetScentCountdownMs: Math.max(MIN_SWEET_SCENT_COUNTDOWN_MS, Math.round(milliseconds)),
    }));
  }

  return {
    manualTiming,
    manualTimingRef,
    startManualTiming,
    markSweetScentPressed,
    stopManualTiming,
    recordManualFailure,
    finishManualTimingOnShiny,
    resetManualTiming,
    updateSweetScentCountdown,
  };
}
