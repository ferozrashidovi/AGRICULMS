"use client";

import { useEffect, useState } from "react";
import { api } from "./workspace-api";

export type Language = "bn" | "en";
export const areas = {
  dhaka: ["ঢাকা", "Dhaka"], narayanganj: ["নারায়ণগঞ্জ", "Narayanganj"], bogura: ["বগুড়া", "Bogura"],
  rajshahi: ["রাজশাহী", "Rajshahi"], rangpur: ["রংপুর", "Rangpur"], khulna: ["খুলনা", "Khulna"],
  barishal: ["বরিশাল", "Barishal"], sylhet: ["সিলেট", "Sylhet"], chattogram: ["চট্টগ্রাম", "Chattogram"],
  mymensingh: ["ময়মনসিংহ", "Mymensingh"],
} as const;

export type Area = keyof typeof areas;
export function areaLabel(area: Area, language: Language) { return areas[area][language === "bn" ? 0 : 1]; }

export function selectedArea(value: string | null): Area {
  return value && Object.hasOwn(areas, value) ? value as Area : "narayanganj";
}

export function localDate(value: string, language: Language, includeTime = false) {
  return new Intl.DateTimeFormat(language === "bn" ? "bn-BD" : "en-GB", {
    timeZone: "Asia/Dhaka", dateStyle: "medium", ...(includeTime ? { timeStyle: "short" } : {}),
  }).format(new Date(value));
}

export function localNumber(value: string | number, language: Language, fraction = 0) {
  return new Intl.NumberFormat(language === "bn" ? "bn-BD" : "en-GB", {
    minimumFractionDigits: fraction, maximumFractionDigits: Math.max(2, fraction),
  }).format(Number(value));
}

export type Page<T> = { data: T[]; last_page: number };
type Result<T> = { data: T; error?: never } | { data?: never; error: unknown };

export function usePublicResource<T>(path: string) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; value: Result<T> }>();

  useEffect(() => {
    const controller = new AbortController();
    api<T>(path, "GET", undefined, undefined, { credentials: "omit", signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setResult({ path, attempt, value: { data } });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) setResult({ path, attempt, value: { error } });
      });
    return () => controller.abort();
  }, [path, attempt]);

  const current = result?.path === path && result.attempt === attempt ? result.value : undefined;
  return { data: current?.data, error: current?.error, loading: !current, retry: () => setAttempt((value) => value + 1) };
}
