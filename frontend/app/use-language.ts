"use client";

import { useSyncExternalStore } from "react";

const key = "agriculms-language";
const languageChanged = "agriculms-language-change";
type Language = "bn" | "en";

function subscribe(listener: () => void) {
  window.addEventListener("storage", listener);
  window.addEventListener(languageChanged, listener);
  return () => {
    window.removeEventListener("storage", listener);
    window.removeEventListener(languageChanged, listener);
  };
}

function read(): Language { return localStorage.getItem(key) === "en" ? "en" : "bn"; }
function initial(): Language { return "bn"; }
function write(language: Language) {
  localStorage.setItem(key, language);
  window.dispatchEvent(new Event(languageChanged));
}

export function useLanguage() {
  return [useSyncExternalStore(subscribe, read, initial), write] as const;
}
