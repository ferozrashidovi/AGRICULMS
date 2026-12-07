"use client";

import { Leaf, MessageCircle, ShoppingBasket, Sprout, Wheat, ChevronRight } from "lucide-react";
import { useState } from "react";
import { AccountLinks } from "./account-links";
import { RecentCrops } from "./crop-listings";
import { type Area } from "./farm-data";
import { AreaPicker, MarketPrices, WeatherPanel } from "./farm-updates";
import Link from "next/link";
import { ResponsiveNav } from "./responsive-nav";
import { useLanguage } from "./use-language";
import { cropListingLink, type CropKey } from "./public-catalog";

const services = [
  {
    id: "advice",
    label: "কৃষি পরামর্শ চান",
    Icon: MessageCircle,
    summary: "কৃষি কর্মকর্তাকে প্রশ্ন করুন",
    href: "/account?section=advisories&create=1",
  },
  {
    id: "supplies",
    label: "কৃষি উপকরণ দেখুন",
    Icon: ShoppingBasket,
    summary: "পণ্য খুঁজুন ও অর্ডার দিন",
    href: "/inputs",
  },
  {
    id: "sell",
    label: "বিক্রির জন্য ফসল তালিকাভুক্ত করুন",
    Icon: Sprout,
    summary: "এলাকা, পরিমাণ ও প্রত্যাশিত দাম দিন",
    href: cropListingLink,
  },
  {
    id: "crops",
    label: "ফসলের বাজার দেখুন",
    Icon: Wheat,
    summary: "বিক্রির জন্য খোলা তালিকা খুঁজুন",
    href: "/crops",
  },
];

const english = [
  { label: "Request agricultural advice", summary: "Ask an agricultural officer" },
  { label: "Browse farm inputs", summary: "Find and order supplies" },
  { label: "List a crop for sale", summary: "Add the location, quantity and asking price" },
  { label: "Browse the crop market", summary: "Find crops currently listed for sale" },
];

export default function Home() {
  const [language, setLanguage] = useLanguage();
  const [area, setArea] = useState<Area>("narayanganj");
  const [crop, setCrop] = useState<CropKey | "">("");
  const updates = "/updates?" + new URLSearchParams(crop ? { area, crop } : { area });
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const items = services.map((service, index) => language === "bn" ? service : { ...service, ...english[index] });
  return (
    <div lang={language}>
      <a className="skip" href="#main">{t("মূল অংশে যান", "Skip to content")}</a>
      <header id="top" className="site-header">
        <div className="wrap header-inner">
          <a className="brand" href="#top" aria-label="AGRICULMS হোম">
            <span className="brand-icon"><Sprout size={23} aria-hidden="true" /></span>
            <span lang="en">AGRICULMS</span>
          </a>
          <ResponsiveNav label={t("প্রধান মেনু", "Main navigation")} menu={t("মেনু", "Menu")} close={t("মেনু বন্ধ করুন", "Close menu")}>
            <Link href={updates}>{t("আবহাওয়া ও বাজারদর", "Weather and market prices")}</Link>
            <a href="#services">{t("কৃষি সেবা", "Farm services")}</a>
            <Link href="/crops">{t("ফসলের বাজার", "Crop market")}</Link>
            <a href="#machinery">{t("কৃষিযন্ত্র বাজার", "Machinery Market")}</a>
            <Link href="/account?section=center">{t("প্রশাসন কেন্দ্র", "Admin Center")}</Link>
            <AccountLinks />
          </ResponsiveNav>
          <div className="language-label">
            <select className="account-input" aria-label={t("ভাষা", "Language")} value={language} onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "bn")}>
              <option value="bn">বাংলা</option><option value="en">English</option>
            </select>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1}>
        <section className="hero">
          <div className="wrap hero-inner">
            <p className="eyebrow"><Leaf size={18} aria-hidden="true" /> {t("বাংলাদেশের কৃষকের জন্য", "For farmers in Bangladesh")}</p>
            <h1>{t("কৃষির তথ্য ও বাজার", "Farming information")}<br className="hidden sm:block" /> {t("এক জায়গায়", "and markets in one place")}</h1>
            <div className="mt-6 flex flex-wrap gap-3">
              <a className="primary !mt-0" href="#farm-information">{t("এলাকার তথ্য দেখুন", "See local updates")}</a>
              <a className="secondary" href="#services">{t("কৃষি সেবা দেখুন", "Explore farm services")}</a>
            </div>
          </div>
        </section>
        <section id="farm-information" className="wrap farm-section" aria-labelledby="farm-information-title">
          <div className="farm-section-heading">
            <h2 id="farm-information-title">{t("আপনার এলাকার কৃষি তথ্য", "Farming information for your area")}</h2>
            <AreaPicker area={area} language={language} onChange={setArea} />
          </div>
          <div className="farm-information-grid">
            <WeatherPanel key={`weather-${area}`} area={area} language={language} compact />
            <MarketPrices key={`prices-${area}`} area={area} crop={crop} onCropChange={setCrop} language={language} compact />
          </div>
          <Link className="card-link inline-flex" href={updates}>{t("সব বাজারদর দেখুন", "See all market prices")}</Link>
        </section>
        <section id="services" className="wrap farm-section" aria-labelledby="services-title">
          <h2 id="services-title">{t("কৃষকের জন্য সেবা", "Services for farmers")}</h2>
          <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {items.map(({ id, label, Icon, summary, href }) => (
              <Link className="service-tile" href={href} key={id} aria-label={label}>
                <div className="tile-top"><span className="service-icon" data-kind={id}><Icon size={24} aria-hidden="true" /></span><ChevronRight size={20} aria-hidden="true" /></div>
                <h3>{label}</h3><p>{summary}</p>
              </Link>
            ))}
          </div>
        </section>
        <section id="machinery" className="wrap farm-section" aria-labelledby="machinery-title">
          <div className="workspace-banner">
            <span className="service-icon" data-kind="supplies"><ShoppingBasket size={24} aria-hidden="true" /></span>
            <h2 id="machinery-title">{t("কৃষিযন্ত্র বাজার", "Machinery Market")}</h2>
            <div className="quick-actions">
              <Link className="primary !mt-0" href="/inputs?category=machinery">{t("যন্ত্রপাতি দেখুন", "Browse machinery")}</Link>
              <Link className="secondary" href="/account?section=products&create=1&intent=machinery">{t("যন্ত্রপাতির বিজ্ঞাপন দিন", "Advertise machinery")}</Link>
            </div>
          </div>
        </section>
        <RecentCrops language={language} />
      </main>
      <footer className="site-footer">
        <div className="wrap footer-inner">
          <div><strong lang="en">AGRICULMS</strong><p>{t("ড্যাফোডিল ইন্টারন্যাশনাল ইউনিভার্সিটির চূড়ান্ত সেমিস্টারের প্রকল্প", "Final-semester project at Daffodil International University")}</p></div>
          <a href="#top">{t("ওপরে যান", "Back to top")}</a>
        </div>
      </footer>
    </div>
  );
}
