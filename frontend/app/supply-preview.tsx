"use client";

import Link from "next/link";
import { Package, Tractor } from "lucide-react";
import { localNumber, usePublicResource, type Language, type Page } from "./farm-data";
import { catalogLabel, DemoBadge, placeLabel, units } from "./public-catalog";

type Supply = { id: number; name: string; name_bn?: string; category: string; stock: number; price: string; unit: string; area?: string; is_demo: boolean };

export function SupplyPreview({ language }: { language: Language }) {
  const machinery = usePublicResource<Page<Supply>>("/public/inputs?category=machinery");
  const fertilizer = usePublicResource<Page<Supply>>("/public/inputs?category=fertilizer");
  const seeds = usePublicResource<Page<Supply>>("/public/inputs?category=seeds");
  const tools = usePublicResource<Page<Supply>>("/public/inputs?category=tools");
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const items = [...(machinery.data?.data ?? []).slice(0, 5), ...(fertilizer.data?.data ?? []).slice(0, 1),
    ...(seeds.data?.data ?? []).slice(0, 1), ...(tools.data?.data ?? []).slice(0, 1)];
  return <>
    <Link className="card-link" href="/inputs">{t("সার, বীজ ও সরঞ্জামসহ সব পণ্য", "All products including fertiliser, seeds and tools")}</Link>
    <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => {
        const Icon = item.category === "machinery" ? Tractor : Package;
        const unit = catalogLabel(units, item.unit, language);
        return <li key={item.id} className="service-tile break-words">
          <Icon className="text-green-800" size={24} aria-hidden="true" />
          <h3>{(language === "bn" && item.name_bn) || item.name}</h3>
          {item.is_demo && <DemoBadge language={language} listing />}
          <p>৳{localNumber(item.price, language)} / {unit}{item.area && " · " + placeLabel(item.area, language)}</p>
          <p>{t("মজুত", "Stock")} · {localNumber(item.stock, language)} {unit}</p>
          <Link className="card-link" href={`/inputs?product=${item.id}`}>{t("বিস্তারিত দেখুন", "View details")}</Link>
        </li>;
      })}
    </ul>
  </>;
}
