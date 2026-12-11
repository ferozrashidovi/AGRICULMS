"use client";

import { useState } from "react";
import { Package, Tractor } from "lucide-react";
import type { Language } from "./farm-data";

const credits = {
  "power-tiller": ["Balaram Mahalder", "Cultivation_with_power_tiller_in_the_village_of_Bangladesh2.jpg", "by-sa/3.0"],
  "maize-sheller": ["Asp", "Égraineuse_à_maïs.jpg", "publicdomain/zero/1.0"],
} as const;

export function ProductPicture({ product, language, details = false }: {
  product: { name: string; name_bn?: string; category: string; photo?: string; is_demo: boolean; media_key?: string };
  language: Language; details?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const key = product.media_key as keyof typeof credits;
  const sample = !product.photo && product.is_demo && Object.hasOwn(credits, key) ? credits[key] : undefined;
  const source = product.photo || (sample ? `/product-${key}.webp` : undefined);
  if (!source || failed) {
    const Icon = product.category === "machinery" ? Tractor : Package;
    return <div className="catalog-placeholder" aria-hidden="true"><Icon size={32} /></div>;
  }
  const license = sample?.[2].startsWith("publicdomain") ? "https://creativecommons.org/" + sample[2] + "/" : "https://creativecommons.org/licenses/" + sample?.[2] + "/";
  return <figure>
    {/* eslint-disable-next-line @next/next/no-img-element -- Static export uses optimized local assets and existing inline uploads. */}
    <img className="catalog-photo !object-contain" src={source} alt={(language === "bn" && product.name_bn) || product.name} loading="lazy" decoding="async" onError={() => setFailed(true)} />
    {sample && <figcaption className="text-xs">{language === "bn" ? "প্রতিনিধিত্বমূলক ছবি" : "Representative photo"} · {sample[0]}
      {details && <> · <a href={`https://commons.wikimedia.org/wiki/File:${sample[1]}`}>{language === "bn" ? "উৎস" : "Source"}</a> · <a href={license}>{sample[2].startsWith("publicdomain") ? "CC0 1.0" : "CC BY-SA 3.0"}</a>
        {" · "}{language === "bn" ? "আকার বদলে WebP করা হয়েছে" : "Resized and converted to WebP"}</>}</figcaption>}
  </figure>;
}
