"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { selectedArea, type Area } from "../farm-data";
import { AreaPicker, MarketPrices, WeatherPanel } from "../farm-updates";
import { useLanguage } from "../use-language";
import { catalogCrop, type CropKey } from "../public-catalog";
import { AskingPrices } from "../asking-prices";

function AreaUpdates({ initialArea, initialCrop }: { initialArea: Area; initialCrop: CropKey | "" }) {
  const [language, setLanguage] = useLanguage();
  const [area, setArea] = useState(initialArea);
  const [crop, setCrop] = useState<CropKey | "">(initialCrop);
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
      <MarketPrices key={`prices-${area}`} area={area} crop={crop} onCropChange={setCrop} language={language} />
    </div>
    <AskingPrices key={area + crop} area={area} crop={crop} language={language} />
  </main>;
}

function LinkedAreaUpdates() {
  const params = useSearchParams();
  const area = selectedArea(params.get("area"));
  const crop = catalogCrop(params.get("crop"));
  return <AreaUpdates key={area + crop} initialArea={area} initialCrop={crop} />;
}

export default function Updates() {
  return <Suspense fallback={<UpdatesLoading />}><LinkedAreaUpdates /></Suspense>;
}

function UpdatesLoading() {
  const [language] = useLanguage();
  return <p className="wrap py-8" role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;
}
