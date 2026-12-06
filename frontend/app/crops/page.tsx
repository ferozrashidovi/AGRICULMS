"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CropCards, type PublicCrop } from "../crop-listings";
import { localDate, localNumber, usePublicResource, type Language, type Page } from "../farm-data";
import { LoadError } from "../farm-updates";
import { useLanguage } from "../use-language";
import { ApiError } from "../workspace-api";

function CropList({ language }: { language: Language }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, retry } = usePublicResource<Page<PublicCrop>>(`/public/crops?page=${page}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <>
    {loading && <p role="status">{t("ফসলের তালিকা লোড হচ্ছে…", "Loading crop listings…")}</p>}
    {error != null && <LoadError language={language} retry={retry}>{t("ফসলের তালিকা লোড করা যায়নি।", "Could not load crop listings.")}</LoadError>}
    {data && (data.data.length ? <CropCards items={data.data} language={language} /> : <p>{t("বিক্রির জন্য এখনো ফসলের তালিকা নেই।", "There are no crops listed for sale yet.")}</p>)}
    {data && data.last_page > 1 && <div className="mt-4 flex flex-wrap gap-2">
      <button className="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("আগের পাতা", "Previous")}</button>
      <button className="secondary" disabled={page >= data.last_page} onClick={() => setPage(page + 1)}>{t("পরের পাতা", "Next")}</button>
    </div>}
  </>;
}

function CropDetails({ id, language }: { id: string; language: Language }) {
  const { data, error, loading, retry } = usePublicResource<PublicCrop>(`/public/crops/${id}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <>
    <Link className="card-link" href="/crops">{t("ফসলের তালিকায় ফিরুন", "Back to crop listings")}</Link>
    {loading && <p role="status">{t("ফসলের তথ্য লোড হচ্ছে…", "Loading crop details…")}</p>}
    {error instanceof ApiError && error.status === 404 ? <p>{t("ফসলের এই তালিকাটি এখন আর পাওয়া যাচ্ছে না।", "This crop listing is no longer available.")}</p>
      : error != null && <LoadError language={language} retry={retry}>{t("ফসলের তথ্য লোড করা যায়নি।", "Could not load crop details.")}</LoadError>}
    {data && <article className="mt-4 max-w-xl">
      <h2>{data.crop}</h2><p>{data.upazila}, {data.district}</p>
      <p>{t("পরিমাণ", "Quantity")} · {localNumber(data.quantity, language)} {data.unit}</p>
      <p>{t("প্রত্যাশিত একক দাম", "Asking price per unit")} · ৳{localNumber(data.price, language, 2)}</p>
      <p>{t("প্রাপ্যতার তারিখ", "Available from")} · <time dateTime={data.available_on}>{localDate(data.available_on, language)}</time></p>
      <Link className="card-link inline-block" href={`/account?section=listings&record=${data.id}`}>{t("ক্রয়ের আগ্রহ জানাতে সাইন ইন করুন", "Sign in to send a purchase enquiry")}</Link>
    </article>}
  </>;
}

function CropMarketPage() {
  const record = useSearchParams().get("listing");
  const [language, setLanguage] = useLanguage();
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <main className="wrap min-h-screen py-8" lang={language}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <Link className="brand" href="/">AGRICULMS</Link>
      <select className="account-input" aria-label={t("ভাষা", "Language")} value={language} onChange={(event) => setLanguage(event.target.value === "en" ? "en" : "bn")}>
        <option value="bn">বাংলা</option><option value="en">English</option>
      </select>
    </div>
    <h1 className="!text-4xl">{t("ফসলের বাজার", "Crop market")}</h1>
    {record && /^\d{1,18}$/.test(record) ? <CropDetails key={record} id={record} language={language} /> : <CropList language={language} />}
  </main>;
}

function CropsLoading() {
  const [language] = useLanguage();
  return <p className="wrap py-8" role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;
}

export default function Crops() {
  return <Suspense fallback={<CropsLoading />}><CropMarketPage /></Suspense>;
}
