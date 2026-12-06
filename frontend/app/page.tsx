"use client";

import { CloudSun, Leaf, MessageCircle, ShoppingBasket, Sprout, Wheat, ChevronRight } from "lucide-react";
import { AccountLinks } from "./account-links";
import Link from "next/link";
import { ResponsiveNav } from "./responsive-nav";
import { useLanguage } from "./use-language";

const services = [
  {
    id: "advice",
    label: "কৃষি পরামর্শ",
    Icon: MessageCircle,
    summary: "কৃষি কর্মকর্তাকে প্রশ্ন করুন",
    href: "/account?section=advisories&create=1",
  },
  {
    id: "updates",
    label: "আবহাওয়া ও বাজারদর",
    Icon: CloudSun,
    summary: "এলাকার হালনাগাদ তথ্য দেখুন",
    href: "/updates",
  },
  {
    id: "supplies",
    label: "কৃষি উপকরণ",
    Icon: ShoppingBasket,
    summary: "পণ্য খুঁজুন ও অর্ডার দিন",
    href: "/account?section=products",
  },
  {
    id: "crops",
    label: "ফসলের বাজার",
    Icon: Wheat,
    summary: "ফসলের তালিকা দিন বা খুঁজুন",
    href: "/account?section=listings",
  },
];

const english = [
  { label: "Agricultural advice", summary: "Ask an agricultural officer" },
  { label: "Weather and market prices", summary: "Check local conditions and prices" },
  { label: "Farm inputs", summary: "Find and order supplies" },
  { label: "Crop market", summary: "List a crop or find a seller" },
];

export default function Home() {
  const [language, setLanguage] = useLanguage();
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
            {items.map(({ id, label, href }) => <Link key={id} href={href}>{label}</Link>)}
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
              <Link className="primary !mt-0" href="/account?section=advisories&create=1">{t("পরামর্শ চান", "Request advice")}</Link>
              <a className="secondary" href="#services">{t("সেবাগুলো দেখুন", "Explore services")}</a>
            </div>
          </div>
        </section>
        <section id="services" className="wrap services" aria-labelledby="services-title">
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
