"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { CropCards, cropLocation, cropName, type PublicCrop } from "../crop-listings";
import { areas, localDate, localNumber, localTotal, usePublicResource, type Language, type Page } from "../farm-data";
import { LoadError } from "../farm-updates";
import { CatalogHeader, CatalogPagination, CropOptions, DemoBadge, catalogLabel, cropListingLink, translatePair, units } from "../public-catalog";
import { useLanguage } from "../use-language";
import { ApiError } from "../workspace-api";
import { PublicRequirements } from "../buying-requirements";

function CropList({ language }: { language: Language }) {
  const [page, setPage] = useState(1);
  const [crop, setCrop] = useState("");
  const [customCrop, setCustomCrop] = useState("");
  const [district, setDistrict] = useState("");
  const [filters, setFilters] = useState("");
  const { data, error, loading, retry } = usePublicResource<Page<PublicCrop>>(`/public/crops?page=${page}&${filters}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <>
    <form className="catalog-filters" onSubmit={(event) => {
      event.preventDefault();
      const query = new URLSearchParams();
      const cropFilter = crop === "other" ? customCrop.trim() : crop;
      if (cropFilter) query.set("crop", cropFilter);
      if (district.trim()) query.set("district", district.trim());
      setFilters(query.toString()); setPage(1);
    }}>
      <label>{t("ফসল", "Crop")}<select className="account-input" value={crop} onChange={(event) => setCrop(event.target.value)}>
        <CropOptions language={language} /><option value="other">{t("অন্যান্য", "Other")}</option>
      </select></label>
      {crop === "other" && <label>{t("ফসলের নাম", "Crop name")}<input className="account-input" value={customCrop} maxLength={100} onChange={(event) => setCustomCrop(event.target.value)} /></label>}
      <label>{t("জেলা", "District")}<input className="account-input" value={district} maxLength={80} list="crop-districts" onChange={(event) => setDistrict(event.target.value)} /></label>
      <datalist id="crop-districts">{Object.entries(areas).map(([key, names]) => <option key={key} value={translatePair(names, language)} />)}</datalist>
      <button className="primary !mt-0">{t("খুঁজুন", "Search")}</button>
      <button type="button" className="secondary" onClick={() => { setCrop(""); setCustomCrop(""); setDistrict(""); setFilters(""); setPage(1); }}>{t("ফিল্টার সরান", "Clear filters")}</button>
    </form>
    {loading && <p role="status">{t("ফসলের তালিকা লোড হচ্ছে…", "Loading crop listings…")}</p>}
    {error != null && <LoadError language={language} retry={retry}>{t("ফসলের তালিকা লোড করা যায়নি।", "Could not load crop listings.")}</LoadError>}
    {data && (data.data.length ? <CropCards items={data.data} language={language} /> : <p>{t("এই ফিল্টারে কোনো ফসল পাওয়া যায়নি।", "No crop listings match these filters.")}</p>)}
    {data && <CatalogPagination page={page} last={data.last_page} onChange={setPage} language={language} />}
  </>;
}

function AskingPriceListings({ filters, language }: { filters: string; language: Language }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, retry } = usePublicResource<Page<PublicCrop>>(`/public/asking-prices/listings?${filters}&page=${page}`);
  return <>
    <h2>{language === "bn" ? "চাওয়া দামের হিসাবে থাকা তালিকা" : "Listings included in the asking price"}</h2>
    {loading && <p role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>}
    {error != null && <LoadError language={language} retry={retry}>{language === "bn" ? "তালিকা লোড হয়নি।" : "Could not load listings."}</LoadError>}
    {data && <><CropCards items={data.data} language={language} /><CatalogPagination page={page} last={data.last_page} onChange={setPage} language={language} /></>}
  </>;
}

function CropDetails({ id, language }: { id: string; language: Language }) {
  const { data, error, loading, retry } = usePublicResource<PublicCrop>(`/public/crops/${id}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const unit = data && catalogLabel(units, data.unit, language);
  return <>
    <Link className="card-link" href="/crops">{t("ফসলের তালিকায় ফিরুন", "Back to crop listings")}</Link>
    {loading && <p role="status">{t("ফসলের তথ্য লোড হচ্ছে…", "Loading crop details…")}</p>}
    {error instanceof ApiError && error.status === 404 ? <p>{t("ফসলের এই তালিকাটি এখন আর পাওয়া যাচ্ছে না।", "This crop listing is no longer available.")}</p>
      : error != null && <LoadError language={language} retry={retry}>{t("ফসলের তথ্য লোড করা যায়নি।", "Could not load crop details.")}</LoadError>}
    {data && <article className="dashboard-card mt-4 grid max-w-2xl gap-2 break-words">
      <h2>{cropName(data, language)}</h2>
      {data.is_demo && <DemoBadge language={language} />}
      {data.display_name && <p>{t("বিক্রেতা", "Seller")} · {data.display_name}</p>}
      {/* eslint-disable-next-line @next/next/no-img-element -- The validated image is stored in PostgreSQL and served as an inline image. */}
      {data.photo && <img className="catalog-photo" src={data.photo} alt={cropName(data, language)} />}
      {data.variety && <p>{t("জাত বা ধরন", "Variety")} · {data.variety}</p>}
      {data.description && <p className="whitespace-pre-wrap">{data.description}</p>}
      <p>{cropLocation(data, language)}</p>
      <p>{t("পরিমাণ", "Quantity")} · {localNumber(data.quantity, language)} {unit}</p>
      <p>{t("প্রত্যাশিত একক দাম", "Asking price per unit")} · ৳{localNumber(data.price, language)} / {unit}</p>
      {data.total && <p>{t("মোট চাওয়া মূল্য", "Total asking price")} · ৳{localTotal(data.total, language)}</p>}
      <p>{t("প্রাপ্যতার তারিখ", "Available from")} · <time dateTime={data.available_on}>{localDate(data.available_on, language)}</time></p>
      <Link className="primary justify-self-start" href={`/guest?mode=crop-interest&listing=${data.id}`}>{t("ক্রয়ের আগ্রহ জানান", "Send purchase enquiry")}</Link>
      <Link className="card-link" href={`/account?section=listings&record=${data.id}&intent=enquiry&source=public`}>{t("প্রতিষ্ঠানের অ্যাকাউন্ট দিয়ে আগ্রহ জানান", "Send as a buying company")}</Link>
    </article>}
  </>;
}

function CropMarketPage() {
  const params = useSearchParams();
  const record = params.get("listing");
  const [language, setLanguage] = useLanguage();
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const buying = params.get("view") === "buying";
  return <main className="wrap min-h-screen py-8" lang={language}>
    <CatalogHeader language={language} setLanguage={setLanguage} />
    <h1 className="!text-4xl">{t("ফসলের বাজার", "Crop market")}</h1>
    {record && /^\d{1,18}$/.test(record) ? <CropDetails key={record} id={record} language={language} /> : <>
      <nav className="quick-actions mb-4">
        <Link className={buying ? "secondary" : "primary !mt-0"} aria-current={buying ? undefined : "page"} href="/crops">{t("বিক্রি হচ্ছে", "For sale")}</Link>
        <Link className={buying ? "primary !mt-0" : "secondary"} aria-current={buying ? "page" : undefined} href="/crops?view=buying">{t("কোম্পানি কিনতে চায়", "Companies want to buy")}</Link>
      </nav>
      {!buying && <Link className="secondary mb-4" href={cropListingLink}>{t("বিক্রির জন্য ফসল তালিকাভুক্ত করুন", "List a crop for sale")}</Link>}
      {buying ? <PublicRequirements language={language} /> : params.has("crop_group")
        ? <AskingPriceListings key={params.toString()} filters={params.toString()} language={language} /> : <CropList language={language} />}
    </>}
  </main>;
}

function CropsLoading() {
  const [language] = useLanguage();
  return <p className="wrap py-8" role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;
}

export default function Crops() {
  return <Suspense fallback={<CropsLoading />}><CropMarketPage /></Suspense>;
}
