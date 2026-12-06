"use client";

import { useRef, useState, type FormEvent } from "react";
import { areas, cropTotal, localNumber, localTotal, type Language } from "../farm-data";
import { PublishedReference } from "../farm-updates";
import { categories, catalogCrop, catalogLabel, conditions, crops, placeKey, translatePair, units } from "../public-catalog";
import { ApiError, submissionId } from "../workspace-api";

type Entry = { id: number; [key: string]: unknown };
type Input = [name: string, bn: string, en: string, type?: "decimal" | "number" | "date" | "textarea", required?: boolean, max?: number];

const cropIdentity: Input[] = [
  ["variety", "জাত বা ধরন", "Variety", undefined, false, 100],
  ["description", "সংক্ষিপ্ত বিবরণ", "Short description", "textarea", false, 2000],
];
const cropLocation: Input[] = [
  ["upazila", "উপজেলা বা এলাকা", "Upazila or locality", undefined, true, 80],
  ["location_detail", "অতিরিক্ত লোকেশন বিবরণ", "Additional location details", undefined, false, 200],
  ["available_on", "যেদিন থেকে পাওয়া যাবে", "Available from", "date", true],
];
const vendorDetails: Input[] = [
  ["name", "পণ্য বা যন্ত্রের নাম", "Product or machine name", undefined, true, 160],
  ["description", "সংক্ষিপ্ত বিবরণ", "Short description", "textarea", true, 2000],
];
const vendorSpecs: Input[] = [
  ["brand_model", "ব্র্যান্ড বা মডেল", "Brand or model", undefined, false, 120],
  ["specifications", "বৈশিষ্ট্য (যেমন ক্ষমতা বা জ্বালানি)", "Specifications (e.g. capacity or fuel)", "textarea", false, 2000],
];

const upazilaSuggestions: Record<string, string[]> = {
  narayanganj: ["Sonargaon", "Rupganj", "Araihazar", "Bandar", "Narayanganj Sadar"],
  chattogram: ["Raozan", "Hathazari", "Patiya", "Sitakunda", "Anwara"],
  khulna: ["Dumuria", "Batiaghata", "Dacope", "Paikgachha"],
};

export default function CatalogForm({ kind, initial, language, submit }: {
  kind: "crop" | "product"; initial?: Entry; language: Language;
  submit: (values: Record<string, unknown>, submission: string) => Promise<void>;
}) {
  const farmer = kind === "crop";
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const value = (key: string, fallback = "") => String(initial?.[key] ?? fallback);
  const [cropSearch, setCropSearch] = useState("");
  const [crop, setCrop] = useState(catalogCrop(value("crop_key")) || (initial ? "other" : ""));
  const [otherCrop, setOtherCrop] = useState(crop === "other" ? value("crop") : "");
  const [district, setDistrict] = useState(value("district"));
  const [quantity, setQuantity] = useState(value("quantity"));
  const [price, setPrice] = useState(value("price"));
  const [unit, setUnit] = useState(value("unit", farmer ? "kg" : "unit"));
  const category = value("category", "machinery");
  const [photo, setPhoto] = useState<string | null>(initial?.photo ? String(initial.photo) : null);
  const [photoError, setPhotoError] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const photoVersion = useRef(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const lastSubmission = useRef<{ body: string; key: string }>(null);
  const pending = useRef(false);
  const districtKey = placeKey(district);
  const now = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const cropKey = catalogCrop(crop);
  const normalizedSearch = cropSearch.trim().toLowerCase();

  function errors(name: string) {
    return error instanceof ApiError && error.fields[name]?.map((message) => <small className="text-red-800" key={message}>{message}</small>);
  }

  function field([name, bn, en, type, required, max]: Input) {
    return <label className="catalog-field" key={name}>{t(bn, en)}
      {type === "textarea" ? <textarea name={name} className="account-input" rows={3} defaultValue={value(name)} required={required} maxLength={max} />
        : <input name={name} className="account-input" type={type === "decimal" ? "number" : type ?? "text"} required={required}
          defaultValue={value(name, type === "date" ? now : "")} maxLength={type ? undefined : max}
          list={name === "upazila" ? "listing-upazilas" : undefined}
          min={type === "decimal" ? "0.01" : type === "number" ? "0" : undefined} max={type ? max : undefined}
          step={type === "decimal" ? "0.01" : undefined} />}
      {errors(name)}
    </label>;
  }

  async function publish(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending.current || readingPhoto || photoError) return;
    pending.current = true;
    setBusy(true); setError(null);
    const data: Record<string, unknown> = Object.fromEntries(new FormData(event.currentTarget));
    data.photo = photo;
    if (farmer) {
      data.crop_key = cropKey || null;
      data.crop = cropKey ? crops[cropKey][1] : otherCrop;
      data.district = districtKey ? areas[districtKey][1] : district.trim();
    } else {
      data.available = data.available === "on";
      if (initial) data.expected_stock = initial.stock;
    }
    const body = JSON.stringify(data);
    if (lastSubmission.current?.body !== body) lastSubmission.current = { body, key: submissionId() };
    try {
      await submit(data, lastSubmission.current.key);
      lastSubmission.current = null;
    } catch (failure) {
      setError(failure);
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  function numberField(name: string, caption: string, current: string, update: (next: string) => void) {
    return <label className="catalog-field">{caption}<input className="account-input" name={name} type="number" inputMode="decimal"
      min="0.01" max="9999999999.99" step="0.01" required value={current} onChange={(event) => update(event.target.value)} />{errors(name)}</label>;
  }

  const unitKeys = farmer ? ["kg", "tonne", "piece"] : ["unit", "piece", "kg", "tonne"];
  const unitField = <label className="catalog-field">{t("একক", "Unit")}
    <select className="account-input" name="unit" value={unit} onChange={(event) => setUnit(event.target.value)}>
      {!unitKeys.includes(unit) && <option value={unit}>{unit}</option>}
      {unitKeys.map((key) => <option key={key} value={key}>{catalogLabel(units, key, language)}</option>)}
    </select>{errors("unit")}
  </label>;

  return <form className="catalog-form" onSubmit={publish}>
    {farmer ? <>
      <fieldset><legend>{t("ফসলের পরিচয়", "Crop identity")}</legend>
        <div className="catalog-fields">
          <label className="catalog-field">{t("পরিচিত ফসল খুঁজুন", "Search standard crops")}<input className="account-input" value={cropSearch}
            onChange={(event) => setCropSearch(event.target.value)} /></label>
          <label className="catalog-field">{t("ফসলের নাম", "Crop name")}<select className="account-input" value={crop} required onChange={(event) => setCrop(catalogCrop(event.target.value) || (event.target.value === "other" ? "other" : ""))}>
            <option value="">{t("ফসল বাছাই করুন", "Select a crop")}</option>
            {Object.entries(crops).filter(([key, names]) => key === crop || names.some((name) => name.toLowerCase().includes(normalizedSearch)))
              .map(([key, names]) => <option key={key} value={key}>{translatePair(names, language)}</option>)}
            <option value="other">{t("অন্যান্য", "Other")}</option>
          </select>{errors("crop_key")}{crop !== "other" && errors("crop")}</label>
          {crop === "other" && <label className="catalog-field">{t("নিজের ফসলের নাম", "Your crop name")}
            <input className="account-input" required maxLength={100} value={otherCrop} onChange={(event) => setOtherCrop(event.target.value)} />{errors("crop")}
          </label>}
          {cropIdentity.map(field)}
        </div>
      </fieldset>
      <fieldset><legend>{t("পরিমাণ ও মূল্য", "Quantity and price")}</legend>
        <div className="catalog-fields">
          {numberField("quantity", t("বিক্রির পরিমাণ", "Quantity for sale"), quantity, setQuantity)}
          {unitField}
          {numberField("price", t("আমার চাওয়া দাম (প্রতি একক)", "My asking price (per unit)"), price, setPrice)}
          {field(["local_price", "কৃষকের দেওয়া স্থানীয় মূল্য (ঐচ্ছিক)", "Farmer-reported local price (optional)", "decimal", false, 9999999999.99])}
        </div>
        {Number(price) > 0 && Number(quantity) > 0 && <output className="catalog-total">
          {localNumber(quantity, language)} {catalogLabel(units, unit, language)} × ৳{localNumber(price, language)} = {t("মোট চাওয়া মূল্য", "Total asking price")} ৳{localTotal(cropTotal(quantity, price), language)}
        </output>}
        <PublishedReference area={districtKey} crop={cropKey || otherCrop.trim()} unit={unit} language={language} />
      </fieldset>
      <fieldset><legend>{t("অবস্থান ও প্রাপ্যতা", "Location and availability")}</legend>
        <div className="catalog-fields">
          <label className="catalog-field">{t("জেলা", "District")}<input className="account-input" list="listing-districts" name="district" type="text" required maxLength={80}
            value={district} onChange={(event) => setDistrict(event.target.value)} />{errors("district")}</label>
          <datalist id="listing-districts">{Object.entries(areas).map(([key, names]) => <option key={key} value={translatePair(names, language)} />)}</datalist>
          <datalist id="listing-upazilas">{(upazilaSuggestions[districtKey ?? ""] ?? []).map((name) => <option key={name} value={name} />)}</datalist>
          {cropLocation.map(field)}
          {initial ? <label className="catalog-field">{t("অবস্থা", "Status")}
            <select className="account-input" name="status" defaultValue={value("status", "open")}>
              <option value="open">{t("বিক্রির জন্য খোলা", "Open for sale")}</option>
              <option value="closed">{t("তালিকা বন্ধ করুন", "Close listing")}</option>
            </select>{errors("status")}
          </label> : <input type="hidden" name="status" value="open" />}
        </div>
      </fieldset>
    </> : <>
      <fieldset><legend>{t("পণ্যের পরিচয়", "Product information")}</legend>
        <div className="catalog-fields">
          {vendorDetails.map(field)}
          <label className="catalog-field">{t("ধরন", "Category")}<select className="account-input" name="category" defaultValue={category}>
            {!Object.hasOwn(categories, category) && <option value={category}>{category}</option>}
            {Object.entries(categories).map(([key, names]) => <option key={key} value={key}>{translatePair(names, language)}</option>)}
          </select>{errors("category")}</label>
          {field(["area", "জেলা বা সেবা এলাকা", "District or service area", undefined, true, 120])}
        </div>
      </fieldset>
      <fieldset><legend>{t("দাম ও মজুত", "Price and stock")}</legend>
        <div className="catalog-fields">
          {numberField("price", t("প্রতি একক দাম", "Unit price"), price, setPrice)}
          {field(["stock", "মজুত", "Stock", "number", true, 1000000000])}
          {unitField}
          <label className="flex items-center gap-2 self-end py-3"><input type="checkbox" name="available" defaultChecked={Boolean(initial?.available ?? true)} />
            {t("ক্রেতাদের জন্য প্রকাশিত রাখুন", "Keep published for buyers")}</label>
          {errors("available")}{errors("expected_stock")}
        </div>
      </fieldset>
      <fieldset><legend>{t("যন্ত্রের বিবরণ (ঐচ্ছিক)", "Machine details (optional)")}</legend>
        <div className="catalog-fields">
          {vendorSpecs.map(field)}
          <label className="catalog-field">{t("অবস্থা", "Condition")}<select className="account-input" name="condition" defaultValue={value("condition")}>
            <option value="">{t("উল্লেখ করা হয়নি", "Unspecified")}</option>
            {Object.entries(conditions).map(([key, names]) => <option key={key} value={key}>{translatePair(names, language)}</option>)}
          </select>{errors("condition")}</label>
        </div>
      </fieldset>
    </>}
    <div className="grid gap-2">
      <label className="catalog-field">{t("ছবি (ঐচ্ছিক)", "Photo (optional)")}
        <input className="account-input max-w-full" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
          const file = event.target.files?.[0];
          const version = ++photoVersion.current;
          setPhotoError(false); setReadingPhoto(false);
          if (!file) return;
          if (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 262144) { setPhotoError(true); return; }
          setReadingPhoto(true);
          const reader = new FileReader();
          reader.onload = () => {
            if (photoVersion.current !== version) return;
            setPhoto(String(reader.result)); setReadingPhoto(false);
          };
          reader.onerror = () => {
            if (photoVersion.current !== version) return;
            setPhotoError(true); setReadingPhoto(false);
          };
          reader.readAsDataURL(file);
        }} />
        <small>{t("JPEG, PNG বা WebP, সর্বোচ্চ ২৫৬ কেবি।", "JPEG, PNG or WebP, up to 256 KB.")}</small>
        {errors("photo")}
      </label>
      {(photo || photoError) && <button type="button" className="card-link justify-self-start" onClick={(event) => {
        ++photoVersion.current; setPhoto(null); setPhotoError(false); setReadingPhoto(false);
        const input = event.currentTarget.form?.querySelector<HTMLInputElement>('input[type="file"]');
        if (input) input.value = "";
      }}>{t("ছবি সরান", "Remove photo")}</button>}
      {photoError && <p role="alert" className="text-red-800">{t("সীমার মধ্যে একটি JPEG, PNG বা WebP ছবি দিন।", "Choose a JPEG, PNG or WebP image within the size limit.")}</p>}
    </div>
    {error != null && <p role="alert" className="text-red-800">{error instanceof ApiError && error.status === 422
      ? t("চিহ্নিত ঘরগুলোর তথ্য পরীক্ষা করুন।", "Check the highlighted fields.")
      : error instanceof ApiError && error.status === 409
        ? t("মজুত বা রেকর্ড বদলেছে। তালিকা থেকে আবার সম্পাদনা করুন।", "Stock or the record changed. Return to the list and reopen it.")
        : t("সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।", "Could not save. Try again.")}</p>}
    <button className="primary !mt-0 justify-self-start" disabled={busy || readingPhoto || photoError}>{busy
      ? t("অপেক্ষা করুন…", "Please wait…") : initial ? t("পরিবর্তন সংরক্ষণ করুন", "Save changes")
        : farmer ? t("ফসল প্রকাশ করুন", "Publish crop listing") : t("পণ্য প্রকাশ করুন", "Publish product")}</button>
  </form>;
}
