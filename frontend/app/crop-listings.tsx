"use client";

import Link from "next/link";
import { ChevronRight, Wheat } from "lucide-react";
import { localNumber, usePublicResource, type Language, type Page } from "./farm-data";

export type PublicCrop = {
  id: number; crop: string; district: string; upazila: string; quantity: string; unit: string;
  price: string; available_on: string;
};

export function CropCards({ items, language }: { items: PublicCrop[]; language: Language }) {
  return <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">{items.map((crop) => <li key={crop.id}>
    <Link className="service-tile h-full" href={`/crops?listing=${crop.id}`}>
      <div className="tile-top"><Wheat size={22} aria-hidden="true" /><ChevronRight size={18} aria-hidden="true" /></div>
      <h3>{crop.crop}</h3><p>{crop.upazila}, {crop.district}</p>
      <p>{localNumber(crop.quantity, language)} {crop.unit}</p>
      <span className="card-link">{language === "bn" ? "বিস্তারিত দেখুন" : "View details"}</span>
    </Link>
  </li>)}</ul>;
}

export function RecentCrops({ language }: { language: Language }) {
  const { data } = usePublicResource<Page<PublicCrop>>("/public/crops");
  if (!data?.data.length) return null;
  return <section className="wrap farm-section" aria-labelledby="recent-crops-title">
    <div className="farm-section-heading">
      <h2 id="recent-crops-title">{language === "bn" ? "বিক্রির জন্য সাম্প্রতিক ফসল" : "Recent crops for sale"}</h2>
      <Link className="card-link" href="/crops">{language === "bn" ? "সব ফসল দেখুন" : "Browse all crops"}</Link>
    </div>
    <CropCards items={data.data.slice(0, 4)} language={language} />
  </section>;
}
