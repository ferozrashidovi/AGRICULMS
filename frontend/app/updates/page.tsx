"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "../workspace-api";
import { Weather } from "../account/dashboard";
import { useLanguage } from "../use-language";

type Quote = { id: number; product: string; market: string; unit: string; price: string; observed_on: string; source: string; is_demo: boolean };
type Quotes = { data: Quote[]; last_page: number };

export default function Updates() {
  const [language, setLanguage] = useLanguage();
  const [quotes, setQuotes] = useState<Quotes>();
  const [page, setPage] = useState(1);
  const [failed, setFailed] = useState(false);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const locale = language === "bn" ? "bn-BD" : "en-GB";
  const money = new Intl.NumberFormat(locale, {minimumFractionDigits:2, maximumFractionDigits:2});
  const day = new Intl.DateTimeFormat(locale, {dateStyle:"medium",timeZone:"Asia/Dhaka"});

  useEffect(() => {
    let active = true;
    api<Quotes>("/prices?page=" + page).then((value) => { if (active) setQuotes(value); })
      .catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [page]);

  function paginate(value: number) {
    setQuotes(undefined); setFailed(false); setPage(value);
  }
  return <main className="wrap min-h-screen py-8" lang={language}>
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <Link href="/" className="brand">AGRICULMS</Link>
      <label className="flex items-center gap-2">{t("ভাষা", "Language")}
        <select className="account-input" value={language} onChange={(event) => {
          const value = event.target.value === "en" ? "en" : "bn";
          setLanguage(value);
        }}><option value="bn">বাংলা</option><option value="en">English</option></select>
      </label>
    </div>
    <h1 className="!text-4xl">{t("আবহাওয়া ও বাজারদর", "Weather and market prices")}</h1>
    <section className="my-6 grid gap-4"><h2>{t("এলাকার আবহাওয়া", "Local weather")}</h2><Weather language={language} /></section>
    <section className="my-6 grid gap-4"><h2>{t("প্রকাশিত বাজারদর", "Published market prices")}</h2>
      {!quotes && <p role={failed ? "alert" : "status"}>{failed ? t("বাজারদর পাওয়া যায়নি।", "Could not load market prices.") : t("লোড হচ্ছে…", "Loading…")}</p>}
      {quotes?.data.length === 0 && <p>{t("এখনো কোনো বাজারদর যোগ করা হয়নি।", "No market prices have been added yet.")}</p>}
      <div className="grid gap-4 sm:grid-cols-2">{quotes?.data.map((quote) => <article className="dashboard-record" key={quote.id}>
        <h3>{quote.product}</h3>
        {quote.is_demo && <p className="font-bold">{t("ডেমো দাম", "Demo price")}</p>}
        <p>{quote.market} · ৳{money.format(Number(quote.price))} / {quote.unit}</p><p>{t("তথ্যের তারিখ", "Observed on")} · <time dateTime={quote.observed_on}>{day.format(new Date(quote.observed_on))}</time></p>
        <p>{t("উৎস", "Source")} · {quote.source}</p>
      </article>)}</div>
      {quotes && quotes.last_page > 1 && <div className="flex gap-3">
        <button className="primary !mt-0" disabled={page === 1} onClick={() => paginate(page - 1)}>{t("আগের পাতা", "Previous")}</button>
        <button className="primary !mt-0" disabled={page === quotes.last_page} onClick={() => paginate(page + 1)}>{t("পরের পাতা", "Next")}</button>
      </div>}
    </section>
  </main>;
}
