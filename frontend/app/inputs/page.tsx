"use client";

import Link from "next/link";
import { ProductPicture } from "../product-picture";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { areas, localNumber, usePublicResource, type Language, type Page } from "../farm-data";
import { LoadError } from "../farm-updates";
import { CatalogueNavigation, CatalogHeader, CatalogPagination, DemoBadge, catalogLabel, categories, conditions, placeLabel, translatePair, units } from "../public-catalog";
import { useLanguage } from "../use-language";
import { ApiError } from "../workspace-api";

type Product = {
  id: number; name: string; name_bn?: string; category: string; unit: string; price: string; stock: number; area?: string;
  is_demo: boolean; media_key?: string; description?: string; description_bn?: string; brand_model?: string; condition?: string; specifications?: string; photo?: string;
};

function Stock({ product, language }: { product: Product; language: Language }) {
  return product.stock > 0
    ? <p>{language === "bn" ? "মজুত" : "In stock"} · {localNumber(product.stock, language)} {catalogLabel(units, product.unit, language)}</p>
    : <p className="font-bold">{language === "bn" ? "মজুত শেষ" : "Out of stock"}</p>;
}

function ProductDetails({ id, language }: { id: string; language: Language }) {
  const { data, error, loading, retry } = usePublicResource<Product>(`/public/inputs/${id}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <>
    <Link className="card-link" href="/inputs">{t("পণ্যের তালিকায় ফিরুন", "Back to products")}</Link>
    {loading && <p role="status">{t("পণ্যের তথ্য লোড হচ্ছে…", "Loading product details…")}</p>}
    {error instanceof ApiError && error.status === 404 ? <p>{t("পণ্যটি এখন আর প্রকাশিত নেই।", "This product is no longer published.")}</p>
      : error != null && <LoadError language={language} retry={retry}>{t("পণ্যের তথ্য লোড করা যায়নি।", "Could not load product details.")}</LoadError>}
    {data && <article className="dashboard-card mt-4 grid max-w-2xl gap-2 break-words">
      <ProductPicture product={data} language={language} details />
      <h2>{(language === "bn" && data.name_bn) || data.name}</h2>
      {data.is_demo && <DemoBadge language={language} listing={data.category === "machinery"} />}
      <p>{catalogLabel(categories, data.category, language)}{data.area && " · " + placeLabel(data.area, language)}</p>
      <p>{t("প্রতি একক দাম", "Unit price")} · ৳{localNumber(data.price, language)} / {catalogLabel(units, data.unit, language)}</p>
      <Stock product={data} language={language} />
      <p className="whitespace-pre-wrap">{(language === "bn" && data.description_bn) || data.description}</p>
      {data.brand_model && <p>{t("ব্র্যান্ড বা মডেল", "Brand or model")} · {data.brand_model}</p>}
      {data.condition && <p>{t("অবস্থা", "Condition")} · {catalogLabel(conditions, data.condition, language)}</p>}
      {data.specifications && <div><h3>{t("যন্ত্রের বৈশিষ্ট্য", "Specifications")}</h3><p className="whitespace-pre-wrap">{data.specifications}</p></div>}
      {data.stock > 0 && <Link className="primary justify-self-start" href={`/account?section=products&record=${data.id}&intent=order`}>{t("পরিমাণ বেছে অর্ডার দিন", "Choose quantity and order")}</Link>}
      <Link className="secondary justify-self-start" href={`/guest?mode=equipment&product=${data.id}`}>{t("কেনার আগ্রহ জানান", "Send purchase enquiry")}</Link>
    </article>}
  </>;
}

function ProductList({ language, initialCategory }: { language: Language; initialCategory: string }) {
  const [page, setPage] = useState(1);
  const [category, setCategory] = useState(initialCategory);
  const [search, setSearch] = useState("");
  const [area, setArea] = useState("");
  const [submittedSearch, setSubmittedSearch] = useState("");
  const query = new URLSearchParams({ page: String(page), category, area, q: submittedSearch });
  const { data, error, loading, retry } = usePublicResource<Page<Product>>(`/public/inputs?${query}`);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  return <>
    <form className="catalog-filters" onSubmit={(event) => { event.preventDefault(); setSubmittedSearch(search.trim()); setPage(1); }}>
      <label>{t("পণ্য খুঁজুন", "Search products")}<input className="account-input" value={search} maxLength={100} onChange={(event) => setSearch(event.target.value)} /></label>
      <label>{t("পণ্যের ধরন", "Category")}<select className="account-input" value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}>
        <option value="">{t("সব ধরন", "All categories")}</option>
        {Object.entries(categories).map(([key, names]) => <option key={key} value={key}>{translatePair(names, language)}</option>)}
      </select></label>
      <label>{t("এলাকা", "Area")}<select className="account-input" value={area} onChange={(event) => { setArea(event.target.value); setPage(1); }}>
        <option value="">{t("সব এলাকা", "All areas")}</option>
        {Object.entries(areas).map(([key, labels]) => <option key={key} value={key}>{translatePair(labels, language)}</option>)}
      </select></label>
      <button className="primary !mt-0">{t("খুঁজুন", "Search")}</button>
      <button className="secondary" type="button" onClick={() => { setCategory(""); setArea(""); setSearch(""); setSubmittedSearch(""); setPage(1); }}>{t("ফিল্টার সরান", "Clear filters")}</button>
    </form>
    {loading && <p role="status">{t("কৃষি উপকরণ লোড হচ্ছে…", "Loading farm inputs…")}</p>}
    {error != null && <LoadError language={language} retry={retry}>{t("কৃষি উপকরণ লোড করা যায়নি।", "Could not load farm inputs.")}</LoadError>}
    {data?.data.length === 0 && <p>{t("এই ফিল্টারে কোনো পণ্য পাওয়া যায়নি।", "No products match these filters.")}</p>}
    {data && <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {data.data.map((product) => <li key={product.id} className="min-w-0">
        <Link href={`/inputs?product=${product.id}`} className="service-tile h-full break-words">
          <ProductPicture product={product} language={language} />
          <h3>{(language === "bn" && product.name_bn) || product.name}</h3>
          <p>{catalogLabel(categories, product.category, language)}{product.area && " · " + placeLabel(product.area, language)}</p>
          <strong className="catalog-price">৳{localNumber(product.price, language)} / {catalogLabel(units, product.unit, language)}</strong>
          <Stock product={product} language={language} />
          {product.is_demo && <DemoBadge language={language} listing={product.category === "machinery"} />}
          <span className="card-link">{t("বিস্তারিত দেখুন", "View details")}</span>
        </Link>
      </li>)}
    </ul>}
    {data && <CatalogPagination page={page} last={data.last_page} onChange={setPage} language={language} />}
  </>;
}

function InputsPage() {
  const params = useSearchParams();
  const record = params.get("product");
  const category = params.get("category") ?? "";
  const [language, setLanguage] = useLanguage();
  return <main className="wrap min-h-screen py-8" lang={language}>
    <CatalogHeader language={language} setLanguage={setLanguage} />
    <div className="catalogue-layout"><CatalogueNavigation language={language} /><div className="min-w-0">
    <h1 className="!text-4xl">{category === "machinery" ? (language === "bn" ? "কৃষিযন্ত্র বাজার" : "Machinery Market") : (language === "bn" ? "কৃষি উপকরণ ও যন্ত্রপাতি" : "Farm inputs and machinery")}</h1>
    {record && /^\d{1,18}$/.test(record) ? <ProductDetails key={record} id={record} language={language} />
      : <ProductList key={category} language={language} initialCategory={Object.hasOwn(categories, category) ? category : ""} />}
    </div></div>
  </main>;
}

function InputsLoading() {
  const [language] = useLanguage();
  return <p className="wrap py-8" role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>;
}

export default function Inputs() {
  return <Suspense fallback={<InputsLoading />}><InputsPage /></Suspense>;
}
