"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronRight, Wheat } from "lucide-react";
import { localNumber, usePublicResource, type Language, type Page } from "./farm-data";
import { catalogLabel, crops, DemoBadge, placeLabel, units, upazilaLabel } from "./public-catalog";

export type PublicCrop = {
  id: number; crop: string; crop_key: string | null; district: string; upazila: string;
  quantity: string; unit: string; price: string; available_on: string; is_demo: boolean;
  variety?: string; description?: string; photo?: string; total?: string;
  display_name?: string;
};

export function cropName(crop: Pick<PublicCrop, "crop" | "crop_key">, language: Language) {
  return catalogLabel(crops, crop.crop_key ?? crop.crop, language);
}

export function cropLocation(crop: PublicCrop, language: Language) {
  return [upazilaLabel(crop.upazila, language, crop.is_demo), placeLabel(crop.district, language)].join(", ");
}

const photoCredits = {
  "aman-paddy": ["Paddy_field_bd.jpg", "Plague", "4.0"],
  onion: ["Red_onion_bulb.jpg", "Epolk", "4.0"],
  garlic: ["Garlic_Bulbs.jpg", "JJ Harrison", "3.0"],
} as const;
const cropIllustrations = new Set(["wheat", "barley", "potato", "red-lentils"]);

export function CropPhoto({ crop, language, credits = false }: { crop: Pick<PublicCrop, "crop" | "crop_key" | "photo">; language: Language; credits?: boolean }) {
  const [failed, setFailed] = useState(false);
  const key = crop.crop_key as keyof typeof photoCredits;
  const uploaded = !!crop.photo && !failed;
  const sample = !uploaded && Object.hasOwn(photoCredits, key) ? photoCredits[key] : undefined;
  const specific = !!crop.crop_key && cropIllustrations.has(crop.crop_key);
  const source = uploaded ? crop.photo : sample ? `/crop-${key}.webp` : `/illustrations/${specific ? crop.crop_key : "crops"}.webp`;
  return <figure>
    {/* eslint-disable-next-line @next/next/no-img-element -- The public static export serves optimized local assets and existing inline uploads. */}
    <img className="catalog-photo crop-photo" src={source} alt={uploaded || sample || specific ? cropName(crop, language) : ""}
      loading="lazy" decoding="async" onError={uploaded ? () => setFailed(true) : undefined} />
    {!uploaded && !sample && <figcaption className="photo-caption">{language === "bn" ? "প্রতিনিধিত্বমূলক AI ছবি" : "Representative AI illustration"}</figcaption>}
    {sample && <figcaption className="text-xs">{language === "bn" ? "প্রতিনিধিত্বমূলক ছবি" : "Representative photo"} · {sample[1]}
      {credits && <> · <a href={`https://commons.wikimedia.org/wiki/File:${sample[0]}`}>{language === "bn" ? "উৎস" : "Source"}</a> · <a href={`https://creativecommons.org/licenses/by-sa/${sample[2]}/`}>CC BY-SA {sample[2]}</a> · {language === "bn" ? "আকার বদলে WebP করা হয়েছে" : "Resized and converted to WebP"}</>}</figcaption>}
  </figure>;
}

export function CropCards({ items, language }: { items: PublicCrop[]; language: Language }) {
  return <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">{items.map((crop) => <li key={crop.id} className="min-w-0">
    <Link className="service-tile h-full break-words" href={`/crops?listing=${crop.id}`}>
      <CropPhoto crop={crop} language={language} />
      <div className="tile-top"><Wheat size={22} aria-hidden="true" /><ChevronRight size={18} aria-hidden="true" /></div>
      <h3>{cropName(crop, language)}</h3><p>{cropLocation(crop, language)}</p>
      {crop.display_name && <p>{crop.display_name}</p>}
      <strong className="catalog-price">৳{localNumber(crop.price, language)} / {catalogLabel(units, crop.unit, language)}</strong>
      <p>{language === "bn" ? "পরিমাণ" : "Quantity"} · {localNumber(crop.quantity, language)} {catalogLabel(units, crop.unit, language)}</p>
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
