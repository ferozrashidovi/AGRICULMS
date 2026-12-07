"use client";

import Link from "next/link";
import { useState } from "react";
import { areaLabel, localNumber, usePublicResource, type Area, type Language, type Page } from "./farm-data";
import { CatalogPagination, catalogLabel, crops, DemoBadge, units } from "./public-catalog";

type Quote = { crop_group: string; crop: string; variety: string; unit: string; mean: string; low: string; high: string; listing_count: number; is_demo: boolean };

export function AskingPrices({ area, crop, language, compact = false }: { area: Area; crop: string; language: Language; compact?: boolean }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, retry } = usePublicResource<Page<Quote>>("/public/asking-prices?" + new URLSearchParams({ district: area, crop, page: String(page) }));
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const money = (value: string) => "৳" + localNumber(value, language, 2);
  return <section id="asking-prices" className="dashboard-card my-4" aria-labelledby="asking-price-label">
    <h2 id="asking-price-label">{t("বিক্রেতাদের গড় চাওয়া দাম", "Sellers’ average asking prices")}</h2>
    <p>{areaLabel(area, language)} · {t("চলতি বিক্রির তালিকা থেকে", "From active crop listings")}</p>
    {loading && <p role="status">{t("লোড হচ্ছে…", "Loading…")}</p>}
    {error != null && <button className="secondary" onClick={retry}>{t("দাম লোড হয়নি। আবার চেষ্টা করুন", "Prices unavailable. Retry")}</button>}
    {data?.data.length === 0 && <p>{t("এই এলাকার গড় দেখানোর জন্য তালিকা পাওয়া যায়নি।", "No listings are available to calculate an average for this area.")}</p>}
    {data && <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.slice(0, compact ? 3 : 12).map((quote) => {
        const group = new URLSearchParams({ district: area, crop_group: quote.crop_group, variety: quote.variety, unit: quote.unit, demo: quote.is_demo ? "1" : "0" });
        return <li className="service-tile break-words" key={group.toString()}>
          <h3>{Object.hasOwn(crops, quote.crop_group) ? catalogLabel(crops, quote.crop_group, language) : quote.crop}{quote.variety && " · " + quote.variety}</h3>
          {quote.is_demo && <DemoBadge language={language} />}
          <p className="font-bold">{money(quote.mean)} / {catalogLabel(units, quote.unit, language)}</p>
          <p>{quote.listing_count === 1 ? t("১টি তালিকার চাওয়া দাম", "Asking price from one listing")
            : t(localNumber(quote.listing_count, language) + "টি তালিকা থেকে", `From ${quote.listing_count} listings`)}</p>
          <p>{t("সর্বনিম্ন", "Low")} {money(quote.low)} · {t("সর্বোচ্চ", "High")} {money(quote.high)}</p>
          <Link className="card-link" href={`/crops?${group}`}>{t("তালিকাগুলো দেখুন", "See these listings")}</Link>
        </li>;
      })}
    </ul>}
    {!compact && data && <CatalogPagination page={page} last={data.last_page} onChange={setPage} language={language} />}
  </section>;
}
