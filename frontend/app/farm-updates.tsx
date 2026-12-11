"use client";

import { CloudSun, Tags } from "lucide-react";
import { useState } from "react";
import { areaLabel, areas, localDate, localNumber, selectedArea, usePublicResource, type Area, type Language, type Page } from "./farm-data";
import { CatalogPagination, CropOptions, DemoBadge, catalogCrop, catalogLabel, crops, placeLabel, units, type CropKey } from "./public-catalog";

type WeatherResult = {
  area: Area; source: string; retrieved_at: string; stale: boolean;
  current: Record<string, number>; units: Record<string, string>;
};
type Price = { id: number; crop_key: string; product: string; market: string; area: Area | null; unit: string; price: string; observed_on: string; source: string; is_demo: boolean };

const weatherConditions: [number[], string, string][] = [
  [[0], "আকাশ পরিষ্কার", "Clear sky"], [[1], "আকাশ বেশির ভাগ পরিষ্কার", "Mostly clear"], [[2], "আংশিক মেঘলা", "Partly cloudy"], [[3], "মেঘলা", "Overcast"],
  [[45, 48], "কুয়াশা", "Fog"], [[51, 53, 55, 56, 57], "গুঁড়ি গুঁড়ি বৃষ্টি", "Drizzle"],
  [[61, 63, 65, 66, 67, 80, 81, 82], "বৃষ্টি", "Rain"],
  [[71, 73, 75, 77, 85, 86], "তুষারপাত", "Snow"], [[95, 96, 99], "বজ্রঝড়", "Thunderstorm"],
];

export function AreaPicker({ area, language, onChange }: { area: Area; language: Language; onChange: (area: Area) => void }) {
  return <label className="grid gap-1 text-sm font-bold">
    {language === "bn" ? "এলাকা বাছুন" : "Choose an area"}
    <select className="account-input" value={area} onChange={(event) => onChange(selectedArea(event.target.value))}>
      {Object.entries(areas).map(([key, names]) => <option key={key} value={key}>{names[language === "bn" ? 0 : 1]}</option>)}
    </select>
  </label>;
}

export function LoadError({ children, language, retry }: { children: string; language: Language; retry: () => void }) {
  return <div role="alert" className="feed-error">
    <p>{children}</p>
    <button className="secondary" type="button" onClick={retry}>{language === "bn" ? "আবার চেষ্টা করুন" : "Try again"}</button>
  </div>;
}

export function WeatherPanel({ area, language, compact = false }: { area: Area; language: Language; compact?: boolean }) {
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const { data, error, loading, retry } = usePublicResource<WeatherResult>(`/weather?area=${area}`);
  const result = data?.area === area ? data : undefined;
  const condition = result && weatherConditions.find(([codes]) => codes.includes(result.current.weather_code));
  const metrics = [
    ["relative_humidity_2m", t("আর্দ্রতা", "Humidity")],
    ["precipitation", t("বৃষ্টিপাত", "Precipitation")],
    ["wind_speed_10m", t("বাতাসের গতি", "Wind speed")],
  ];

  return <section className="feed-panel feed-illustrated" data-scene="weather" aria-label={t("এলাকার আবহাওয়া", "Local weather")}>
    <div className="feed-heading"><CloudSun size={22} aria-hidden="true" /><h3>{t("এলাকার আবহাওয়া", "Local weather")}</h3></div>
    <p className="feed-location">{areaLabel(area, language)}</p>
    {loading && <p role="status">{t("আবহাওয়া লোড হচ্ছে…", "Loading weather…")}</p>}
    {(error != null || (data && !result)) && <LoadError language={language} retry={retry}>{t("আবহাওয়ার তথ্য পাওয়া যায়নি।", "Weather data is unavailable.")}</LoadError>}
    {result && <div className="grid gap-2">
      <div className="weather-reading"><strong>{localNumber(result.current.temperature_2m, language)}{result.units.temperature_2m ?? "°C"}</strong>
        <span>{condition ? t(condition[1], condition[2]) : t("অবস্থা জানা যায়নি", "Condition unavailable")}</span></div>
      {!compact && <dl className="weather-metrics">{metrics.filter(([key]) => Number.isFinite(result.current[key])).map(([key, label]) =>
        <div key={key}><dt>{label}</dt><dd>{localNumber(result.current[key], language)} {result.units[key]}</dd></div>)}</dl>}
      {result.stale && <p className="status-pill" data-tone="pending">{t("সর্বশেষ পাওয়া তথ্য", "Last available observation")}</p>}
      <dl className="feed-meta">
        <div><dt>{t("উৎস", "Source")}</dt><dd>{result.source}</dd></div>
        <div><dt>{t("সংগ্রহের সময়", "Retrieved")}</dt><dd><time dateTime={result.retrieved_at}>{localDate(result.retrieved_at, language, true)}</time> (Asia/Dhaka)</dd></div>
      </dl>
    </div>}
    {!compact && !error && <button className="secondary justify-self-start" type="button" onClick={retry} disabled={loading}>{t("আবহাওয়া দেখুন", "Get weather")}</button>}
  </section>;
}

export function Weather({ language }: { language: Language }) {
  const [area, setArea] = useState<Area>("narayanganj");
  return <div className="grid justify-items-start gap-3">
    <AreaPicker area={area} language={language} onChange={setArea} />
    <div className="w-full"><WeatherPanel key={area} area={area} language={language} /></div>
  </div>;
}

function Quote({ quote, language }: { quote: Price; language: Language }) {
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const market = placeLabel(quote.market, language);
  const district = quote.area && areaLabel(quote.area, language);
  return <>
    <div className="price-heading"><h4 className="font-bold">{catalogLabel(crops, catalogCrop(quote.crop_key) || quote.product, language)}</h4>
      <strong>৳{localNumber(quote.price, language, 2)} / {catalogLabel(units, quote.unit, language)}</strong></div>
    <p>{market}{district && district !== market && ` · ${district}`}</p>
    {quote.is_demo && <DemoBadge language={language} />}
    <dl className="feed-meta">
      <div><dt>{t("উৎস", "Source")}</dt><dd>{quote.source}</dd></div>
      <div><dt>{t("তথ্যের তারিখ", "Observed on")}</dt><dd><time dateTime={quote.observed_on}>{localDate(quote.observed_on, language)}</time></dd></div>
    </dl>
  </>;
}

export function PublishedReference({ area, crop, unit, language }: { area?: Area; crop: string; unit: string; language: Language }) {
  const path = area && crop && Object.hasOwn(units, unit) ? "/prices?" + new URLSearchParams({ area, crop, unit, limit: "1" }) : null;
  const { data, error, loading, retry } = usePublicResource<Page<Price>>(path);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const quote = data?.data[0];
  return <section className="feed-panel" aria-label={t("এলাকার প্রকাশিত বাজারদর", "Published local market price")}>
    <h4 className="font-bold">{t("এলাকার প্রকাশিত বাজারদর", "Published local market price")}</h4>
    {loading && <p role="status">{t("বাজারদর লোড হচ্ছে…", "Loading market prices…")}</p>}
    {error != null && <LoadError language={language} retry={retry}>{t("বাজারদর লোড করা যায়নি।", "Could not load market prices.")}</LoadError>}
    {quote && <Quote quote={quote} language={language} />}
    {!loading && !error && !quote && <p>{t("এই ফসল ও এককের প্রকাশিত বাজারদর পাওয়া যায়নি।", "No published market price is available for this crop and unit.")}</p>}
  </section>;
}

export function MarketPrices({ area, crop, onCropChange, language, compact = false }: {
  area: Area; crop: CropKey | ""; onCropChange: (crop: CropKey | "") => void; language: Language; compact?: boolean;
}) {
  const [page, setPage] = useState(1);
  const filters = new URLSearchParams({ area, page: String(page) });
  if (crop) filters.set("crop", crop);
  if (compact) { filters.set("limit", "4"); filters.set("distinct", "1"); }
  const { data, error, loading, retry } = usePublicResource<Page<Price>>(`/prices?${filters}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <section className="feed-panel feed-illustrated" data-scene="market" aria-label={t("প্রকাশিত বাজারদর", "Published market prices")}>
    <div className="feed-heading"><Tags size={22} aria-hidden="true" /><h3>{t("সর্বশেষ প্রকাশিত বাজারদর", "Latest published market prices")}</h3></div>
    <p className="feed-location">{areaLabel(area, language)}</p>
    <label className="grid gap-1 text-sm font-bold">{t("ফসল বাছাই করুন", "Select a crop")}
      <select className="account-input" value={crop} onChange={(event) => { setPage(1); onCropChange(catalogCrop(event.target.value)); }}><CropOptions language={language} /></select>
    </label>
    {loading && <p role="status">{t("বাজারদর লোড হচ্ছে…", "Loading market prices…")}</p>}
    {error != null && <LoadError language={language} retry={retry}>{t("বাজারদর লোড করা যায়নি।", "Could not load market prices.")}</LoadError>}
    {data?.data.length === 0 && <p>{crop ? t("এই এলাকার এই ফসলের বাজারদর এখনো প্রকাশিত হয়নি।", "No market prices have been published for this crop in this area.") : t("এই এলাকার বাজারদর এখনো প্রকাশিত হয়নি", "Market prices for this area have not been published yet")}</p>}
    {data && data.data.length > 0 && <ul className="feed-list">{data.data.map((quote) => <li key={quote.id}><Quote quote={quote} language={language} /></li>)}</ul>}
    {!compact && data && <CatalogPagination page={page} last={data.last_page} onChange={setPage} language={language} />}
  </section>;
}
