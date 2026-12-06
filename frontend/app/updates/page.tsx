"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { selectedArea, type Area } from "../farm-data";
import { AreaPicker, MarketPrices, WeatherPanel } from "../farm-updates";
import { useLanguage } from "../use-language";

function AreaUpdates({ initialArea }: { initialArea: Area }) {
  const [language, setLanguage] = useLanguage();
  const [area, setArea] = useState(initialArea);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;

  return <main className="wrap min-h-screen py-8" lang={language}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link href="/" className="brand">AGRICULMS</Link>
      <select className="account-input" aria-label={t("ভাষা", "Language")} value={language} onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "bn")}>
        <option value="bn">বাংলা</option><option value="en">English</option>
      </select>
    </div>
    <h1 className="!text-4xl">{t("আবহাওয়া ও বাজারদর", "Weather and market prices")}</h1>
    <div className="mb-5 flex"><AreaPicker area={area} language={language} onChange={setArea} /></div>
    <div className="farm-information-grid">
      <WeatherPanel key={`weather-${area}`} area={area} language={language} />
      <MarketPrices key={`prices-${area}`} area={area} language={language} />
    </div>
  </main>;
}

function LinkedAreaUpdates() {
  const area = selectedArea(useSearchParams().get("area"));
  return <AreaUpdates key={area} initialArea={area} />;
}

export default function Updates() {
  return <Suspense fallback={<UpdatesLoading />}><LinkedAreaUpdates /></Suspense>;
}

function UpdatesLoading() {
  const [language] = useLanguage();
  return <p className="wrap py-8" role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;
}
