"use client";

import Link from "next/link";
import { ChevronRight, Wheat } from "lucide-react";
import { localNumber, usePublicResource, type Language, type Page } from "./farm-data";
import { catalogLabel, crops, DemoBadge, placeLabel, units, upazilaLabel } from "./public-catalog";

export type PublicCrop = {
  id: number; crop: string; crop_key: string | null; district: string; upazila: string;
  quantity: string; unit: string; price: string; available_on: string; is_demo: boolean;
  variety?: string; description?: string; photo?: string; total?: string;
  display_name?: string;
};

export function cropName(crop: PublicCrop, language: Language) {
  return catalogLabel(crops, crop.crop_key ?? crop.crop, language);
}

export function cropLocation(crop: PublicCrop, language: Language) {
  return [upazilaLabel(crop.upazila, language, crop.is_demo), placeLabel(crop.district, language)].join(", ");
}

export function CropCards({ items, language }: { items: PublicCrop[]; language: Language }) {
  return <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((crop) => <li key={crop.id} className="min-w-0">
    <Link className="service-tile h-full break-words" href={`/crops?listing=${crop.id}`}>
      <div className="tile-top"><Wheat size={22} aria-hidden="true" /><ChevronRight size={18} aria-hidden="true" /></div>
      <h3>{cropName(crop, language)}</h3><p>{cropLocation(crop, language)}</p>
      {crop.display_name && <p>{crop.display_name}</p>}
      <p>{localNumber(crop.quantity, language)} {catalogLabel(units, crop.unit, language)} · ৳{localNumber(crop.price, language)} / {catalogLabel(units, crop.unit, language)}</p>
      {crop.is_demo && <DemoBadge language={language} />}
      <span className="card-link">{language === "bn" ? "বিস্তারিত দেখুন" : "View details"}</span>
    </Link>
  </li>)}</ul>;
}

export function RecentCrops({ language }: { language: Language }) {
  const { data } = usePublicResource<Page<PublicCrop>>("/public/crops?limit=3&sort=recent");
  if (!data?.data.length) return null;
  return <section className="wrap farm-section" aria-labelledby="recent-crops-title">
    <div className="farm-section-heading">
      <h2 id="recent-crops-title">{language === "bn" ? "বিক্রির জন্য সাম্প্রতিক ফসল" : "Recent crops for sale"}</h2>
      <Link className="card-link" href="/crops">{language === "bn" ? "সব ফসল দেখুন" : "Browse all crops"}</Link>
    </div>
    <CropCards items={data.data} language={language} />
  </section>;
}
