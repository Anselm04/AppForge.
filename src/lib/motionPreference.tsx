import { useCallback, useEffect, useSyncExternalStore } from "react";

/**
 * Reduce-motion preference.
 *
 * A module-level store rather than a React context: the switch lives in one
 * place (the hero controls) while the emblem, the scenery drift and the trail
 * glint all need to read it. A context would require wrapping the whole app in
 * a provider, which means editing App.tsx for a purely decorative concern.
 *
 * The OS preference is the default; an explicit choice always wins and is
 * remembered across visits.
 */
const STORAGE_KEY = "appforge.reduceMotion";

let current = false;
let initialised = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function applyToDocument(value: boolean) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.reduceMotion = value ? "true" : "false";
}

function readStored(): boolean | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "true") return true;
    if (raw === "false") return false;
  } catch {
    /* private mode or quota — fall through to the OS preference */
  }
  return null;
}

function init() {
  if (initialised || typeof window === "undefined") return;
  initialised = true;
  const stored = readStored();
  const prefers =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  current = stored ?? prefers;
  applyToDocument(current);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return current;
}

function getServerSnapshot() {
  return false;
}

/** Sets the preference everywhere and remembers it. */
export function setReduceMotion(next: boolean) {
  current = next;
  initialised = true;
  applyToDocument(next);
  try {
    window.localStorage.setItem(STORAGE_KEY, next ? "true" : "false");
  } catch {
    /* private mode or quota — the choice still applies for this visit */
  }
  emit();
}

export function useMotionPreference() {
  const reduceMotion = useSyncExternalStore(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  useEffect(() => {
    init();
  }, []);

  const set = useCallback((next: boolean) => {
    setReduceMotion(next);
  }, []);

  return { reduceMotion, setReduceMotion: set };
}
