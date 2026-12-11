"use client";

import Link from "next/link";
import { CloudSun, Package, Sprout, Tractor, Wheat } from "lucide-react";
import { ResponsiveNav } from "./responsive-nav";
import { useLanguage } from "./use-language";
import { areaLabel, areas, type Area, type Language } from "./farm-data";

export const crops = {
  "aman-paddy": ["আমন ধান", "Aman paddy"], wheat: ["গম", "Wheat"], barley: ["যব", "Barley"],
  onion: ["পেঁয়াজ", "Onion"], garlic: ["রসুন", "Garlic"], potato: ["আলু", "Potato"], "red-lentils": ["মসুর ডাল", "Red lentils"],
} as const;
export const units = {
  kg: ["কেজি", "kg"], tonne: ["টন", "tonne"], piece: ["পিস", "piece"], unit: ["একক", "unit"],
} as const;
export const categories = {
  machinery: ["কৃষিযন্ত্র", "Machinery"], tools: ["সরঞ্জাম", "Tools"], seeds: ["বীজ", "Seeds"],
  fertilizer: ["সার", "Fertilizer"], other: ["অন্যান্য", "Other"],
} as const;
export const conditions = { new: ["নতুন", "New"], used: ["ব্যবহৃত", "Used"] } as const;
export type CropKey = keyof typeof crops;
export const cropListingLink = "/guest?mode=crop";
export const productListingLink = "/account?section=products&create=1";

export function translatePair(pair: readonly [string, string], language: Language) {
  return pair[language === "bn" ? 0 : 1];
}

export function catalogLabel(labels: Record<string, readonly [string, string]>, value: string, language: Language) {
  const key = Object.hasOwn(labels, value) ? value : Object.keys(labels).find((entry) =>
    entry === value.toLowerCase() || labels[entry].some((name) => name.toLowerCase() === value.toLowerCase()));
  return key ? translatePair(labels[key], language) : value;
}

export function catalogCrop(value: string | null): CropKey | "" {
  return value && Object.hasOwn(crops, value) ? value as CropKey : "";
}

export function placeKey(value: string): Area | undefined {
  return (Object.keys(areas) as Area[]).find((key) => key === value.toLowerCase().trim() ||
    areas[key].some((name) => name.toLowerCase() === value.toLowerCase().trim()));
}

const sampleUpazilas: Record<string, string> = {
  Sonargaon: "সোনারগাঁ", Dumuria: "ডুমুরিয়া", Raozan: "রাউজান", Mithapukur: "মিঠাপুকুর", Shibganj: "শিবগঞ্জ", Paba: "পবা",
};

export function placeLabel(value: string, language: Language) {
  const key = placeKey(value);
  return key ? areaLabel(key, language) : value;
}

export function upazilaLabel(value: string, language: Language, demo: boolean) {
  return demo && language === "bn" ? sampleUpazilas[value] ?? value : value;
}

export function DemoBadge({ language, listing = false }: { language: Language; listing?: boolean }) {
  const labels = listing ? ["ডেমো বিজ্ঞাপন", "Demo listing"] : ["ডেমো তথ্য", "Demo data"];
  return <span className="status-pill" data-tone="pending">{labels[Number(language === "en")]}</span>;
}

export function CropOptions({ language, all = true }: { language: Language; all?: boolean }) {
  return <>{all && <option value="">{language === "bn" ? "সব ফসল" : "All crops"}</option>}
    {Object.entries(crops).map(([key, names]) => <option key={key} value={key}>{translatePair(names, language)}</option>)}
  </>;
}

export function CatalogHeader({ language, setLanguage }: { language: Language; setLanguage: ReturnType<typeof useLanguage>[1] }) {
  return <div className="flex flex-wrap items-center justify-between gap-3">
    <Link className="brand" href="/">AGRICULMS</Link>
    <select className="account-input" aria-label={language === "bn" ? "ভাষা" : "Language"} value={language}
      onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "bn")}>
      <option value="bn">বাংলা</option><option value="en">English</option>
    </select>
  </div>;
}

export function CatalogueNavigation({ language }: { language: Language }) {
  const links = [
    ["/updates", "আবহাওয়া ও বাজারদর", "Weather & market prices", CloudSun],
    ["/#services", "কৃষকের সেবা", "Farmer services", Sprout],
    ["/crops", "ফসলের বাজার", "Crop market", Wheat],
    ["/inputs", "কৃষি উপকরণ", "Farm inputs", Package],
    ["/inputs?category=machinery", "কৃষিযন্ত্র বাজার", "Machinery market", Tractor],
  ] as const;
  return <aside className="catalogue-sidebar">
    <ResponsiveNav label={language === "bn" ? "ক্যাটালগ মেনু" : "Catalogue navigation"} menu={language === "bn" ? "বাজারের মেনু" : "Market menu"} close={language === "bn" ? "মেনু বন্ধ করুন" : "Close menu"}>
      {links.map(([href, bn, en, Icon]) => <Link key={href} className="flex items-center gap-2" href={href}><Icon size={17} className="shrink-0" aria-hidden="true" />{language === "bn" ? bn : en}</Link>)}
    </ResponsiveNav>
  </aside>;
}

export function CatalogPagination({ page, last, onChange, language }: {
  page: number; last: number; onChange: (page: number) => void; language: Language;
}) {
  if (last <= 1) return null;
  return <div className="mt-4 flex flex-wrap gap-2">
    <button className="secondary" disabled={page <= 1} onClick={() => onChange(page - 1)}>{language === "bn" ? "আগের পাতা" : "Previous"}</button>
    <button className="secondary" disabled={page >= last} onClick={() => onChange(page + 1)}>{language === "bn" ? "পরের পাতা" : "Next"}</button>
  </div>;
}
