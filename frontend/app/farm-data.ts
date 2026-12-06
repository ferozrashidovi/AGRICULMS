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

export function cropTotal(quantity: string, price: string) {
  const cents = (value: string) => {
    const number = /^(\d{0,10})(?:\.(\d{0,2}))?$/.exec(value);
    return number ? BigInt((number[1] || "0") + (number[2] ?? "").padEnd(2, "0")) : BigInt(0);
  };
  const total = (cents(quantity) * cents(price)).toString().padStart(5, "0");
  return total.slice(0, -4) + "." + total.slice(-4);
}

export function localTotal(value: string, language: Language) {
  const [whole, fraction = ""] = value.split(".");
  const cents = BigInt(whole + fraction.padEnd(2, "0").slice(0, 2)) + BigInt(Number(fraction[2] ?? 0) >= 5 ? 1 : 0);
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const currencyUnits = new Intl.NumberFormat(locale).format(cents / BigInt(100));
  const remainder = cents % BigInt(100);
  return remainder === BigInt(0) ? currencyUnits : currencyUnits + "." + new Intl.NumberFormat(locale, {
    minimumIntegerDigits: 2, useGrouping: false,
  }).format(remainder);
}

export type Page<T> = { data: T[]; last_page: number };
type Result<T> = { data: T; error?: never } | { data?: never; error: unknown };

export function usePublicResource<T>(path: string | null) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ path: string; attempt: number; value: Result<T> }>();

  useEffect(() => {
    if (path === null) return;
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
  return { data: current?.data, error: current?.error, loading: path !== null && !current, retry: () => setAttempt((value) => value + 1) };
}
