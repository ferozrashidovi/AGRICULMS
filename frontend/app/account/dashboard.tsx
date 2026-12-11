"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Activity, Bell, ChevronRight, CircleCheck, ClipboardList, Clock3, CloudSun, FolderOpen, Inbox, LayoutDashboard, MessageSquare, Package, Plus, ShieldCheck, ShoppingBag, Tags, UserRound, Users, Wheat, type LucideIcon } from "lucide-react";
import { api, ApiError, submissionId, type Account, type Role } from "../workspace-api";
import { areas, type Area } from "../farm-data";
import { Weather } from "../farm-updates";
import { ResponsiveNav } from "../responsive-nav";
import { catalogLabel, categories, crops, placeLabel, units } from "../public-catalog";
import CatalogForm from "./catalog-form";
import { RequirementWorkspace } from "../buying-requirements";
import { DashboardActions } from "./dashboard-overview";
import VoiceNote from "./voice-note";
import ConsultationHours from "./consultation-hours";
import { CropPhoto } from "../crop-listings";
import { ProductPicture } from "../product-picture";
import ActivityReport from "./activity-report";
import { advisoryAudioUrl } from "../workspace-api";

type Language = "bn" | "en";
type Translate = (bn: string, en: string) => string;
type Entry = { id: number; [key: string]: unknown };
type Page = { data: Entry[]; current_page: number; last_page: number; summary?: Record<string, number> };
type Overview = {
  counts: Record<string, number>; recent: Record<string, Entry[]>; unread: number;
  sales: { month: string; order_count: number; total: string } | null;
  attention: Record<string, number>;
};
type Field = [key: string, bn: string, en: string, type?: string, choices?: string[]];
type Mutation = (path: string, method: string, body?: object, submission?: string) => Promise<void>;

const sectionIcons: Record<string, LucideIcon> = {
  overview: LayoutDashboard, advisories: MessageSquare, products: Package, orders: ShoppingBag,
  listings: Wheat, enquiries: ClipboardList, notices: Bell, weather: CloudSun, prices: Tags,
  users: Users, activity: Activity, system: Activity, profile: UserRound,
};
const advisoryStatuses = [
  { key: "open", Icon: Inbox },
  { key: "assigned", Icon: Clock3 },
  { key: "resolved", Icon: CircleCheck },
];

function Metric({ Icon, title, value, href, active }: {
  Icon: LucideIcon; title: string; value: string; href?: string; active?: boolean;
}) {
  const content = <><span className="service-icon"><Icon size={20} aria-hidden="true" /></span>
    <span className="metric-label">{title}</span><strong>{value}</strong>{href && <ChevronRight className="metric-chevron" size={18} aria-hidden="true" />}</>;
  return href ? <Link href={href} aria-current={active ? "true" : undefined} className="metric-tile">{content}</Link> : <div className="metric-tile">{content}</div>;
}

const labels: Record<string, [string, string]> = {
  overview: ["সারাংশ", "Overview"], profile: ["প্রোফাইল", "Profile"],
  advisories: ["কৃষি পরামর্শ", "Advisory"], products: ["কৃষি উপকরণ", "Supplies"], orders: ["অর্ডার", "Orders"],
  listings: ["ফসলের তালিকা", "Crop listings"], enquiries: ["ক্রয়ের আগ্রহ", "Purchase enquiries"],
  notices: ["নোটিফিকেশন", "Notifications"], weather: ["আবহাওয়া", "Weather"], prices: ["বাজারদর", "Market prices"],
  "buying-requirements": ["ক্রয়ের চাহিদা", "Buying requirements"],
  "product-enquiries": ["পণ্য কেনার অনুরোধ", "Buying requests"],
  users: ["ব্যবহারকারী", "Users"], activity: ["কার্যক্রম", "Activity"],
  farmer: ["কৃষক", "Farmer"], officer: ["কৃষি কর্মকর্তা", "Agricultural Officer"],
  vendor: ["বিক্রেতা", "Vendor"], company: ["ফসল ক্রেতা", "Crop Buyer"], admin: ["প্রশাসক", "Administrator"],
  active: ["সক্রিয়", "Active"], pending: ["অপেক্ষায়", "Pending"], rejected: ["প্রত্যাখ্যাত", "Rejected"],
  suspended: ["স্থগিত", "Suspended"], open: ["খোলা", "Open"], assigned: ["দায়িত্ব দেওয়া হয়েছে", "Assigned"],
  resolved: ["নিষ্পত্তি হয়েছে", "Resolved"], closed: ["বন্ধ", "Closed"], answered: ["উত্তর দেওয়া হয়েছে", "Answered"], published: ["প্রকাশিত", "Published"],
  placed: ["অর্ডার জমা হয়েছে", "Placed"], accepted: ["গৃহীত", "Accepted"], processing: ["প্রস্তুত হচ্ছে", "Processing"],
  delivered: ["সরবরাহ হয়েছে", "Delivered"], cancelled: ["বাতিল", "Cancelled"],
  unread: ["অপঠিত", "Unread"],
  system: ["সিস্টেমের অবস্থা", "System status"], low: ["কম মজুত", "Low stock"],
  advisory: ["পরামর্শের উত্তর", "Advisory reply"], order: ["অর্ডারের অগ্রগতি", "Order update"], enquiry: ["ফসলের ক্রয়ের আগ্রহ", "Crop enquiry"],
  "product-enquiry": ["পণ্য কেনার নতুন অনুরোধ", "New buying request"],
  "account-review": ["অ্যাকাউন্ট অনুমোদনের আবেদন", "Account approval request"],
  "price-review": ["বাজারদর যাচাইয়ের আবেদন", "Market price review request"],
  quantity: ["পরিমাণ", "Quantity"], price: ["এককের দাম", "Unit price"], stock: ["মজুত", "Stock"],
  category: ["ধরন", "Category"], district: ["জেলা", "District"], upazila: ["উপজেলা", "Upazila"],
  available_on: ["প্রাপ্যতার তারিখ", "Available from"], observed_on: ["তথ্যের তারিখ", "Observed on"],
  source: ["উৎস", "Source"], area: ["এলাকা", "Area"], crop: ["ফসল", "Crop"], status: ["অবস্থা", "Status"],
  "account.active": ["অ্যাকাউন্ট সক্রিয় করা হয়েছে", "Account activated"],
  "account.rejected": ["আবেদন প্রত্যাখ্যান করা হয়েছে", "Application rejected"],
  "account.suspended": ["অ্যাকাউন্ট স্থগিত করা হয়েছে", "Account suspended"],
  "advisory.replied": ["পরামর্শের উত্তর দেওয়া হয়েছে", "Advisory replied to"],
  "enquiry.created": ["ক্রয়ের আগ্রহ পাঠানো হয়েছে", "Purchase enquiry submitted"],
  "enquiry.replied": ["ক্রয়ের আগ্রহের উত্তর দেওয়া হয়েছে", "Purchase enquiry answered"],
  "market_price.saved": ["বাজারদর সংরক্ষিত হয়েছে", "Market price saved"],
  "order.placed": ["অর্ডার জমা হয়েছে", "Order placed"],
  "order.accepted": ["অর্ডার গ্রহণ করা হয়েছে", "Order accepted"],
  "order.processing": ["অর্ডার প্রস্তুত হচ্ছে", "Order processing"],
  "order.delivered": ["অর্ডার সরবরাহ হয়েছে", "Order delivered"],
  "order.cancelled": ["অর্ডার বাতিল হয়েছে", "Order cancelled"],
};
const sections: Record<Role, string[]> = {
  farmer: ["advisories", "products", "orders", "product-enquiries", "listings", "buying-requirements", "enquiries", "notices", "prices"],
  officer: ["advisories", "notices", "weather", "prices"],
  vendor: ["products", "orders", "product-enquiries", "notices", "weather", "prices"],
  company: ["listings", "buying-requirements", "enquiries", "notices", "weather", "prices"],
  admin: ["users", "activity", "prices", "system", "weather"],
};
const firstAction: Record<Role, [string, string, string]> = {
  farmer: ["পরামর্শ চাইুন", "Request advice", "advisories&create=1"],
  officer: ["নতুন আবেদন", "New cases", "advisories&status=open"],
  vendor: ["পণ্য বা কৃষিযন্ত্র যোগ করুন", "Add a product or machine", "products&create=1"],
  company: ["প্রথম চাহিদা প্রকাশ করুন", "Publish your first requirement", "buying-requirements#publish-requirement"],
  admin: ["অপেক্ষায় থাকা আবেদন", "Pending applications", "users&status=pending"],
};
const fields: Record<string, Field[]> = {
  advisories: [["crop", "ফসল", "Crop"], ["area", "এলাকা", "Area"], ["title", "শিরোনাম", "Title"], ["description", "বিবরণ", "Description", "textarea"]],
  prices: [["product", "পণ্য", "Product"], ["market", "বাজার বা জেলা", "Market or district"], ["area", "এলাকা (ঐচ্ছিক)", "Area (optional)", "select", ["", ...Object.keys(areas)]], ["unit", "একক", "Unit"], ["price", "এককের দাম (৳)", "Unit price (BDT)", "decimal"], ["observed_on", "তথ্যের তারিখ", "Observed on", "date"], ["source", "যাচাই করা উৎস", "Verified source"], ["is_demo", "ডেমো তথ্য", "Demo data", "checkbox"]],
};
function label(key: string, t: Translate) {
  if (key === "") return t("এলাকা নির্বাচন করা হয়নি", "No area selected");
  if (Object.hasOwn(areas, key)) return t(areas[key as Area][0], areas[key as Area][1]);
  return labels[key] ? t(...labels[key]) : key;
}
function orderTotal(price: unknown, quantity: unknown) {
  const [whole, fraction = ""] = String(price).split(".");
  const units = /^\d+$/.test(String(quantity)) ? BigInt(String(quantity)) : BigInt(0);
  const centsPerTaka = BigInt(100);
  const cents = BigInt(whole + fraction.padEnd(2, "0")) * units;
  return (cents / centsPerTaka) + "." + (cents % centsPerTaka).toString().padStart(2, "0");
}
function date(value: unknown, language: Language) {
  if (!value) return "";
  const text = String(value);
  const normalized = text.includes(" ") ? text.replace(" ", "T") + "Z" : text;
  return new Date(normalized).toLocaleString(language === "bn" ? "bn-BD" : "en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", ...(text.length > 10 ? { timeStyle: "short" } : {}) });
}
function number(value: unknown, t: Translate) {
  const raw = String(value);
  return t(raw.replace(/\d/g, (digit) => "০১২৩৪৫৬৭৮৯"[Number(digit)]), raw);
}
function localError(error: unknown, t: Translate) {
  const status = error instanceof ApiError ? error.status : 0;
  if (status === 422) return t("দেওয়া তথ্যগুলো পরীক্ষা করুন।", "Check the information you entered.");
  if (status === 403) return t("এই কাজ করার অনুমতি নেই।", "You do not have permission to do this.");
  if (status === 404) return t("রেকর্ডটি পাওয়া যায়নি।", "This record could not be found.");
  if (status === 409) return t("রেকর্ডের বর্তমান অবস্থা বা দাম/মজুত বদলেছে। আবার দেখুন।", "The record status, price or stock changed. Refresh and try again.");
  if (status === 429) return t("অনেকবার চেষ্টা হয়েছে। পরে আবার চেষ্টা করুন।", "Too many attempts. Try again shortly.");
  return t("সার্ভার থেকে তথ্য পাওয়া যায়নি। আবার চেষ্টা করুন।", "Could not get a response from the server. Try again.");
}

function Form({ definitions, initial, submit, t, action, voice = false }: {
  definitions: Field[]; initial?: Entry; submit: (data: Record<string, unknown>, submission: string) => Promise<void>;
  t: Translate; action: string; voice?: boolean;
}) {
  const [audio, setAudio] = useState<Blob | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submitting = useRef(false);
  const lastSubmission = useRef<{ body: string; id: string } | null>(null);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    const data = Object.fromEntries(definitions.map(([key, , , type]) => [key, type === "checkbox" ? values[key] === "on" : values[key]]));
    setBusy(true); setError(null);
    try {
      if (audio) {
        const encoded = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onerror = reject;
          reader.onload = () => resolve(String(reader.result).split(",")[1]);
          reader.readAsDataURL(audio);
        });
        data.audio = encoded;
      }
      const body = JSON.stringify(data);
      if (lastSubmission.current?.body !== body) lastSubmission.current = { body, id: submissionId() };
      await submit(data, lastSubmission.current.id);
      lastSubmission.current = null;
      setAudio(null);
      if (!initial) form.reset();
    }
    catch (failure) { setError(failure); }
    finally { submitting.current = false; setBusy(false); }
  }
  return <form className="grid gap-3" onSubmit={send}>
    {definitions.map(([key, bn, en, type, options]) => {
      const value = String(initial?.[key] ?? "");
      return <label className="grid gap-1" key={key}>
        <span>{t(bn, en)}</span>
        {type === "textarea" ? <textarea className="account-input" name={key} defaultValue={value} required={!voice || !audio || key !== "description"} rows={3} />
          : type === "select" ? <select className="account-input" name={key} defaultValue={value || options?.[0]}>{options?.map((option) => <option key={option} value={option}>{label(option, t)}</option>)}</select>
          : type === "checkbox" ? <input className="justify-self-start" name={key} type="checkbox" defaultChecked={Boolean(initial?.[key] ?? key === "available")} />
          : <input className="account-input min-w-0" name={key} type={type === "decimal" ? "number" : type ?? "text"} required={!voice || !audio || key !== "title"} defaultValue={value} min={type === "decimal" ? "0.01" : type === "number" ? "0" : undefined} step={type === "decimal" ? "0.01" : undefined} />}
        {error instanceof ApiError && error.fields[key]?.map((line) => <small className="text-red-800" key={line}>{line}</small>)}
      </label>;
    })}
    {voice && <VoiceNote file={audio} onChange={setAudio} t={t} />}
    {error != null && <p role="alert" className="text-red-800">{localError(error, t)}</p>}
    <button className="primary !mt-0 justify-center" disabled={busy}>{busy ? t("অপেক্ষা করুন…", "Please wait…") : action}</button>
  </form>;
}
function Action({ children, run, t, confirmation, conflict, destructive = false }: {
  children: ReactNode; run: () => Promise<void>; t: Translate; confirmation?: string; conflict?: string; destructive?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  return <div><button className={destructive ? "destructive mt-2" : "primary !mt-2"} disabled={busy} onClick={async () => {
    if (confirmation && !window.confirm(confirmation)) return;
    setError(null); setBusy(true);
    try { await run(); } catch (failure) { setError(failure); } finally { setBusy(false); }
  }}>{children}</button>{error != null && <p role="alert" className="text-red-800">{conflict && error instanceof ApiError && error.status === 409 ? conflict : localError(error, t)}</p>}</div>;
}

function Purchase({ entry, mutate, t }: { entry: Entry; mutate: Mutation; t: Translate }) {
  const [quantity, setQuantity] = useState("1");
  const [submission, setSubmission] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const stock = Number(entry.stock);
  return <form className="mt-3 grid gap-2" onSubmit={async (event) => {
    event.preventDefault();
    if (pending.current) return;
    pending.current = true;
    setBusy(true); setError(null);
    const key = submission || submissionId();
    setSubmission(key);
    try {
      await mutate("/orders", "POST", { product_id: entry.id, quantity: Number(quantity), price: entry.price, submission: key });
      setSubmission("");
    } catch (failure) { setError(failure); } finally { pending.current = false; setBusy(false); }
  }}>
    <label className="grid gap-1">{label("quantity", t)}<input className="account-input" type="number" min="1" max={stock} required value={quantity} onChange={(event) => { setQuantity(event.target.value); setSubmission(""); }} /></label>
    <p>{t("মোট দাম", "Total")} ৳{number(orderTotal(entry.price, quantity), t)}</p>
    <button className="primary !mt-0" disabled={busy || stock < 1}>{stock < 1 ? t("মজুত নেই", "Out of stock") : t("অর্ডার দিন", "Place order")}</button>
    {error != null && <p role="alert" className="text-red-800">{localError(error, t)}</p>}
  </form>;
}

export default function Dashboard({ account, language, section, record, initialStatus, startNew, intent, onExpired, onNoticeChange }: {
  account: Account; language: Language; section: string; record: string | null;
  initialStatus: string; startNew: boolean; intent: string | null; onExpired: () => void; onNoticeChange: () => void;
}) {
  const t: Translate = (bn, en) => language === "bn" ? bn : en;
  const menu = ["overview", ...sections[account.role], ...(account.role === "admin" ? ["notices"] : []), "profile"];
  const current = menu.includes(section) ? section : "overview";
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | Entry | Overview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState(() => initialStatus ? new URLSearchParams({ status: initialStatus }).toString() : "");
  const filterForm = useRef<HTMLFormElement>(null);
  const [selectedRecord, setSelected] = useState<Entry | undefined>();
  const [dismissedEdit, setDismissedEdit] = useState(false);
  const [saved, setSaved] = useState(false);
  const [published, setPublished] = useState<Entry>();
  const recordSections = ["advisories", "orders", "enquiries", "listings", "products", "product-enquiries",
    ...(account.role === "admin" ? ["prices", "users"] : [])];
  const detail = Boolean(record && recordSections.includes(current));
  const apiPath = ["users", "activity"].includes(current) || (current === "prices" && account.role === "admin") ? "/admin/" + current : "/" + current;

  useEffect(() => {
    if (["profile", "weather", "system", "buying-requirements"].includes(current)) return;
    let active = true;
    const url = detail ? apiPath + "/" + record : apiPath + "?" + [`page=${page}`, filter].filter(Boolean).join("&");
    api<Page | Entry | Overview>(url).then((payload) => { if (active) setData(payload); })
      .catch((failure) => {
        if (!active) return;
        if (failure instanceof ApiError && failure.status === 401) onExpired();
        else setError(failure);
      }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [apiPath, current, detail, filter, onExpired, page, record, revision]);

  const mutate: Mutation = async (path, method, body, submission) => {
    try { await api(path, method, body, submission); }
    catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      throw failure;
    }
    setSaved(true); setSelected(undefined); setRevision((value) => value + 1);
    if (current === "notices") onNoticeChange();
  };
  const url = (key: string, id?: number) => `/account?section=${key}${id ? "&record=" + id : ""}`;
  const saveSection = ["products", "listings", "prices"].includes(current) && (
    (current === "products" && account.role === "vendor") || (current === "listings" && account.role === "farmer") || (current === "prices" && account.role === "admin")
  );
  const catalogKind = saveSection && current === "listings" ? "crop" : saveSection && current === "products" ? "product" : null;
  const selected = selectedRecord ?? (catalogKind && detail && intent === "edit" && !dismissedEdit && !saved ? data as Entry | null ?? undefined : undefined);
  const catalogAction = catalogKind === "crop" ? t("বিক্রির জন্য ফসল তালিকাভুক্ত করুন", "List a crop for sale") : t("পণ্য বা কৃষিযন্ত্র যোগ করুন", "Add a product or machine");

  async function saveCatalog(values: Record<string, unknown>, submission: string) {
    try {
      const result = await api<Entry>(apiPath + (selected ? "/" + selected.id : ""), selected ? "PATCH" : "POST",
        values, selected ? undefined : submission);
      if (!selected && (result.status === "open" || result.available)) {
        setPublished(result);
        setSaved(false);
      } else {
        setPublished(undefined);
        setSaved(true);
      }
      setSelected(undefined);
      setRevision((value) => value + 1);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      throw failure;
    }
  }
  const rows = data && "data" in data && Array.isArray(data.data) ? (data as Page).data : [];
  const overview = current === "overview" && data ? data as Overview : null;
  const formFields = fields[current] ?? [];
  const searchField: Field = ["q", "খোঁজার শব্দ", "Search term"];
  const statusField = (options: string[]): Field => ["status", "অবস্থা", "Status", "select", options];
  const filterFields: Field[] = current === "listings" && account.role === "company" ? [["crop", "ফসল", "Crop"], ["district", "জেলা", "District"], ["upazila", "উপজেলা", "Upazila"], ["min_quantity", "ন্যূনতম পরিমাণ", "Minimum quantity", "number"], ["max_price", "সর্বোচ্চ চাওয়া দাম", "Maximum asking price", "number"]]
    : current === "products" ? [["q", "পণ্য বা ধরন", "Product or category"], ...(account.role === "vendor" ? [statusField(["low", "published"])] : [])]
    : current === "users" ? [searchField, ["role", "রোল", "Role", "select", ["farmer", "officer", "vendor", "company", "admin"]], statusField(["pending", "active", "rejected", "suspended"])]
    : current === "advisories" ? [searchField, statusField(["open", "assigned", "resolved"])]
    : current === "orders" ? [searchField, statusField(["placed", "accepted", "processing", "delivered", "cancelled"])]
    : current === "notices" ? [statusField(["unread"])] : current === "enquiries" ? [statusField(["pending", "answered"])] : [];
  function renderEntry(entry: Entry) {
    const status = String(entry.status ?? entry.review_status ?? "");
    const name = String(entry.title ?? (language === "bn" ? entry.name_bn : null) ?? entry.name ?? entry.product_name
      ?? (entry.crop ? catalogLabel(crops, String(entry.crop_key ?? entry.crop), language) : null) ?? entry.product
      ?? (current === "notices" ? label(String(entry.kind), t) : entry.action ? label(String(entry.action), t) : "#" + entry.id));
    const descriptors = ["crop", "area", "category", "district", "upazila", "quantity", "price", "stock", "available_on", "observed_on", "source"];
    const transition = account.role === "farmer" ? (status === "placed" ? ["cancelled"] : []) : ({ placed: ["accepted", "cancelled"], accepted: ["processing", "cancelled"], processing: ["delivered", "cancelled"] } as Record<string, string[]>)[status] ?? [];
    const adminActions = ({ pending: ["active", "rejected"], active: ["suspended"], suspended: ["active"], rejected: ["active"] } as Record<string, string[]>)[status] ?? [];
    const noticeSection = ({ advisory: "advisories", order: "orders", enquiry: "enquiries", "product-enquiry": "product-enquiries",
      "account-review": "users", "price-review": "prices" } as Record<string, string>)[String(entry.kind)];
    const priceCrop = current === "prices" ? String(entry.product ?? "").trim().toLowerCase() : "";
    const pricePhoto = ({ potato: "0%", "আলু": "0%", garlic: "50%", "রসুন": "50%", onion: "100%", "পেঁয়াজ": "100%" } as Record<string, string>)[priceCrop];
    return <article key={entry.id} className="dashboard-record min-w-0 break-words">
      {current === "listings" && <CropPhoto crop={{crop:String(entry.crop ?? ""), crop_key:typeof entry.crop_key === "string" ? entry.crop_key : null,
        photo:typeof entry.photo === "string" ? entry.photo : undefined}} language={language} credits={detail} />}
      {current === "products" && <ProductPicture product={{name, name_bn:typeof entry.name_bn === "string" ? entry.name_bn : undefined,
        category:String(entry.category ?? ""), is_demo:Boolean(entry.is_demo), photo:typeof entry.photo === "string" ? entry.photo : undefined,
        media_key:typeof entry.media_key === "string" ? entry.media_key : typeof entry.demo_key === "string" ? entry.demo_key : undefined}} language={language} details={detail} />}
      {current === "prices" && account.role === "admin" && (pricePhoto ? <div className="admin-price-photo" aria-hidden="true"
        style={{backgroundPosition: pricePhoto + " center"}} /> : <CropPhoto crop={{crop:String(entry.product ?? ""), crop_key:typeof entry.crop_key === "string" ? entry.crop_key : null}} language={language} />)}
      <h3>{name}</h3>
      {current === "product-enquiries" && <p>
        {account.role === "farmer" ? t("ভেন্ডর", "Vendor") : t("প্রেরক", "From")} · {String(
          account.role === "farmer" ? entry.vendor_name : entry.display_name ?? t("অতিথি", "Guest")
        )}
      </p>}
      {Boolean(entry.is_demo) && <p className="font-bold">{t("ডেমো তথ্য", "Demo data")}</p>}
      {status && <div className="mt-2"><span className="status-pill" data-tone={["pending", "placed", "open", "assigned"].includes(status) ? "pending" : ["rejected", "suspended", "cancelled"].includes(status) ? "danger" : undefined}>{label(status, t)}</span></div>}
      {Boolean(entry.created_at) && <p>{date(entry.created_at, language)}</p>}
      {descriptors.map((key) => entry[key] == null || (key === "crop" && ["listings", "enquiries"].includes(current)) ? null : <p key={key}>{label(key, t)} · {["available_on", "observed_on"].includes(key) ? date(entry[key], language) : key === "price" ? "৳" + number(entry[key], t) : ["stock", "quantity"].includes(key) ? number(entry[key], t) : key === "category" ? catalogLabel(categories, String(entry[key]), language) : ["district", "area"].includes(key) ? placeLabel(String(entry[key]), language) : String(entry[key])}{["quantity", "price"].includes(key) && entry.unit ? " / " + catalogLabel(units, String(entry.unit), language) : ""}</p>)}
      {Boolean(entry.market) && <p>{String(entry.market)}</p>}
      {Boolean(entry.description) && <p>{String((language === "bn" ? entry.description_bn : null) ?? entry.description)}</p>}
      {current === "advisories" && detail && Boolean(entry.has_audio) && <audio className="max-w-full" controls preload="none" crossOrigin="use-credentials" src={advisoryAudioUrl(entry.id)} aria-label={t("ভয়েস বার্তা শুনুন", "Listen to voice message")} />}
      {Boolean(entry.message) && <p>{String(entry.message)}</p>}
      {Boolean(entry.reply) && <p>{t("উত্তর", "Reply")} · {String(entry.reply)}</p>}
      {Boolean(entry.email) && <p>{String(entry.email)} · {label(String(entry.role), t)}</p>}
      {current === "activity" && <p>{t("ব্যবহারকারী", "User")} {String(entry.actor_name ?? "")} #{number(entry.user_id, t)} · {t("রেকর্ড", "Record")} #{number(entry.record_id, t)}</p>}
      {current === "products" && <p>{Boolean(entry.available) ? t("প্রকাশিত", "Published") : t("অপ্রকাশিত", "Unpublished")}</p>}
      {Array.isArray(entry.replies) && <div className="mt-3 grid gap-2"><strong>{t("উত্তরের ইতিহাস", "Reply history")}</strong>{entry.replies.length === 0 ? <p>{t("এখনো উত্তর আসেনি।", "No replies yet.")}</p> : (entry.replies as Entry[]).map((reply) => <div key={reply.id}><p>{String(reply.message)}</p><small>{date(reply.created_at, language)}</small></div>)}</div>}
      {!detail && recordSections.includes(current) && <Link className="card-link inline-block" href={url(current, entry.id)}>{t("বিস্তারিত", "View details")}</Link>}
      {saveSection && (!detail || catalogKind) && <button className="card-link block cursor-pointer" onClick={() => {
        setSelected(entry); setPublished(undefined); setSaved(false);
        requestAnimationFrame(() => document.getElementById("catalog-editor")?.scrollIntoView({ block: "start" }));
      }}>{t("সম্পাদনা করুন", "Edit")}</button>}
      {catalogKind && !account.demo_mode && (entry.status === "open" || Boolean(entry.available)) && <Link className="card-link inline-block" href={catalogKind === "crop" ? `/crops?listing=${entry.id}` : `/inputs?product=${entry.id}`}>{t("প্রকাশিত তালিকা দেখুন", "View public listing")}</Link>}
      {current === "advisories" && detail && account.role === "officer" && status === "open" && <Action t={t} conflict={t("কেসটি আর খোলা নেই। নতুন আবেদনের তালিকা আবার দেখুন।", "This case is no longer open. Check the new cases list again.")} run={() => mutate(`/advisories/${entry.id}/claim`, "POST")}>{t("দায়িত্ব নিন", "Claim case")}</Action>}
      {current === "advisories" && detail && account.role === "officer" && status === "assigned" && <div className="mt-4"><Form t={t} definitions={[["message", "উত্তর", "Reply", "textarea"], ["resolve", "কেস নিষ্পত্তি করুন", "Resolve case", "checkbox"]]} submit={(values, submission) => mutate(`/advisories/${entry.id}/replies`, "POST", values, submission)} action={t("উত্তর পাঠান", "Send reply")} /></div>}
      {current === "products" && account.role === "farmer" && (Number(entry.stock) > 0
        ? <Purchase entry={entry} mutate={mutate} t={t} />
        : <p>{t("মজুত শেষ", "Out of stock")}</p>)}
      {current === "orders" && <div className="flex flex-wrap gap-2">{transition.map((next) => <Action key={next} t={t} run={() => mutate(`/orders/${entry.id}`, "PATCH", { status: next })}>{label(next, t)}</Action>)}</div>}
      {current === "orders" && <p>{t("মোট দাম", "Total")} ৳{number(entry.total ?? orderTotal(entry.price, entry.quantity), t)}</p>}
      {current === "products" && detail && account.role === "farmer" && <details className="mt-3">
        <summary>{t("কেনার অনুরোধ পাঠান", "Send buying request")}</summary>
        <p>{t("পরিমাণ ও বার্তা লিখে ভেন্ডরকে আপনার আগ্রহ জানান।", "Tell the vendor how much you want to buy and include a message.")}</p>
        <Form t={t} definitions={[["quantity", "চাহিদার পরিমাণ", "Requested quantity", "decimal"], ["message", "বার্তা", "Message", "textarea"]]}
          submit={async (values, submission) => {
            const request = await api<Entry>(`/products/${entry.id}/enquiries`, "POST", values, submission);
            window.location.assign(url("product-enquiries", request.id));
          }} action={t("অনুরোধ পাঠান", "Send request")} />
      </details>}
      {current === "listings" && account.role === "company" && <details open={detail && intent === "enquiry" ? true : undefined} className="mt-3"><summary>{t("ক্রয়ের আগ্রহ জানান", "Send purchase enquiry")}</summary><p>{t("এটি কেবল ক্রয়ের আগ্রহ জানায়।", "This sends an expression of interest.")}</p><Form t={t} definitions={[["quantity", "প্রয়োজনীয় পরিমাণ", "Requested quantity", "decimal"], ["message", "বার্তা", "Message", "textarea"]]} submit={(values, submission) => mutate(`/listings/${entry.id}/enquiries`, "POST", values, submission)} action={t("আগ্রহ পাঠান", "Send enquiry")} /></details>}
      {current === "enquiries" && detail && account.role === "farmer" && status === "pending" && <Form t={t} definitions={[["reply", "উত্তর", "Reply", "textarea"]]} submit={(values, submission) => mutate(`/enquiries/${entry.id}/reply`, "POST", values, submission)} action={t("উত্তর পাঠান", "Send reply")} />}
      {current === "users" && entry.role !== "admin" && <div className="flex flex-wrap gap-2">{adminActions.map((next) => <Action key={next} t={t} destructive={next !== "active"}
        confirmation={String(entry.name) + " (" + String(entry.email) + ") · " + (next === "active" ? t("অ্যাকাউন্ট চালু হবে।", "The account will become active.") : next === "rejected" ? t("আবেদন প্রত্যাখ্যাত হবে।", "The application will be rejected.") : t("অ্যাকাউন্ট ও চলতি সেশন বন্ধ হবে।", "The account and its current sessions will be disabled."))}
        run={() => mutate(`/admin/users/${entry.id}`, "PATCH", { status: next })}>{next === "active" ? t(status === "pending" ? "অনুমোদন দিন" : "সক্রিয় করুন", status === "pending" ? "Approve" : "Reactivate") : next === "rejected" ? t("প্রত্যাখ্যান করুন", "Reject") : t("স্থগিত করুন", "Suspend")}</Action>)}</div>}
      {current === "users" && account.owner_access && status === "active" && Boolean(entry.approval_demo_owner_id) &&
        <Action t={t} run={async () => {
          await api("/owner/role", "POST", {role:entry.role, approved_demo_id:entry.id});
          window.location.assign(url("overview"));
        }}>{t("অনুমোদিত ডেমো ড্যাশবোর্ড খুলুন", "Open approved demo dashboard")}</Action>}
      {current === "prices" && account.role === "admin" && status === "pending" && <div className="flex flex-wrap gap-2">
        <Action t={t} run={() => mutate(`/admin/prices/${entry.id}/review`, "PATCH", {status:"published"})}>{t("অনুমোদন ও প্রকাশ", "Approve and publish")}</Action>
        <Action t={t} destructive run={() => mutate(`/admin/prices/${entry.id}/review`, "PATCH", {status:"rejected"})}>{t("প্রত্যাখ্যান করুন", "Reject")}</Action>
      </div>}
      {current === "notices" && noticeSection && <>
        <p>{entry.read_at ? t("পড়া হয়েছে", "Read") : t("অপঠিত", "Unread")}</p>
        <Link className="card-link inline-block" href={url(noticeSection, Number(entry.record_id))} onNavigate={(event) => {
          if (entry.read_at) return;
          event.preventDefault();
          mutate(`/notices/${entry.id}`, "PATCH").then(() => { window.location.assign(url(noticeSection, Number(entry.record_id))); }).catch(setError);
        }}>{t("রেকর্ড খুলুন", "Open record")}</Link>
        {!entry.read_at && <Action t={t} run={() => mutate(`/notices/${entry.id}`, "PATCH")}>{t("পড়া হয়েছে হিসেবে চিহ্নিত করুন", "Mark as read")}</Action>}
      </>}
    </article>;
  }
  const SectionIcon = sectionIcons[current] ?? LayoutDashboard;
  const showAdminPanel = account.role === "admin" && account.owner_access && !account.demo_mode;
  const recent = Object.entries(overview?.recent ?? {}).flatMap(([key, entries]) => entries.map((entry) => ({ key, entry })))
    .sort((left, right) => String(right.entry.created_at).localeCompare(String(left.entry.created_at)) || right.entry.id - left.entry.id)
    .slice(0, 3);
  const advisorySummary = current === "advisories" && !detail && data && "summary" in data ? (data as Page).summary : undefined;
  const navigation = <ResponsiveNav label={t("ড্যাশবোর্ড মেনু", "Dashboard menu")} menu={t("মেনু", "Menu")} close={t("মেনু বন্ধ করুন", "Close menu")} className="dashboard-nav">
      {showAdminPanel && <Link className="gap-2" href={url("center")}><ShieldCheck size={17} aria-hidden="true" />{t("অ্যাডমিন প্যানেল", "Admin Panel")}</Link>}
      {menu.map((key) => {
        const Icon = sectionIcons[key] ?? LayoutDashboard;
        return <Link className="gap-2" key={key} href={url(key)} aria-current={current === key ? "page" : undefined}><Icon size={17} aria-hidden="true" />{label(key, t)}</Link>;
      })}
    </ResponsiveNav>;
  return <section className="mt-4 grid gap-4">
    {current !== "overview" && navigation}
    {current !== "profile" && <>{current === "overview" ? <DashboardActions role={account.role} owner={Boolean(showAdminPanel)} attention={overview?.attention} t={t} /> : <div className={current === "advisories" ? "workspace-banner advisory-illustrated" : "workspace-heading"}>
      <span className="service-icon"><SectionIcon size={24} aria-hidden="true" /></span>
      <h2>{label(current, t)}</h2>
      {current === "product-enquiries" && !detail && account.role === "farmer" && <Link className="secondary" href={url("products")}>{t("কৃষি উপকরণ দেখুন", "Browse farm supplies")}</Link>}
      {current === "advisories" && !detail && account.role === "farmer" && !startNew && <Link className="primary !mt-0 gap-2" href={url("advisories&create=1")}><Plus size={18} aria-hidden="true" />{t("পরামর্শ চাইুন", "Request advice")}</Link>}
      {catalogKind && !detail && !startNew && <Link className="primary !mt-0 gap-2" href={url(current + "&create=1")}><Plus size={18} aria-hidden="true" />{catalogAction}</Link>}
    </div>}
      {current === "advisories" && !detail && <ConsultationHours officer={account.role === "officer" ? account.id : undefined} t={t} />}
      {current === "activity" && account.role === "admin" && <ActivityReport t={t} />}
      {current === "prices" && account.role === "admin" && !detail && <div className="metric-grid">
        {(["pending", "published", "rejected"] as const).map((key) => <Metric key={key} Icon={key === "pending" ? Clock3 : key === "published" ? CircleCheck : Tags}
          title={label(key, t)} value={number((data as (Page & {counts?: Record<string, number>}) | null)?.counts?.[key] ?? 0, t)}
          active={initialStatus === key} href={url("prices&status=" + key)} />)}
        {initialStatus && <Link className="secondary self-start" href={url("prices")}>{t("সব বাজারদর", "All market prices")}</Link>}
      </div>}
      {detail && <Link href={url(current)} className="card-link">{t("তালিকায় ফিরুন", "Back to list")}</Link>}
      {saved && <div>
        <p role="status">{t("পরিবর্তন সংরক্ষিত হয়েছে।", "Changes saved.")}</p>
        {current === "products" && account.role === "farmer" && <Link className="card-link inline-block" href={url("orders")}>{t("আমার অর্ডার দেখুন", "View my orders")}</Link>}
        {current === "listings" && account.role === "company" && <Link className="card-link inline-block" href={url("enquiries")}>{t("পাঠানো আগ্রহ দেখুন", "View sent enquiries")}</Link>}
      </div>}
      {published && <div className="workspace-empty">
        <p role="status">{catalogKind === "crop" ? t("আপনার ফসল প্রকাশিত হয়েছে", "Your crop listing has been published") : t("পণ্যটি প্রকাশিত হয়েছে", "Your product has been published")}</p>
        <div className="flex flex-wrap gap-4">
          <Link className="card-link" href={account.demo_mode ? url(current, published.id) : catalogKind === "crop" ? `/crops?listing=${published.id}` : `/inputs?product=${published.id}`}>{account.demo_mode ? t("ডেমো রেকর্ড দেখুন", "View demo record") : catalogKind === "crop" ? t("প্রকাশিত তালিকা দেখুন", "View public listing") : t("ক্রেতারা যেভাবে দেখবেন", "View as buyers see it")}</Link>
          <Link className="card-link" href={url(current)}>{catalogKind === "crop" ? t("আমার ফসলের তালিকা", "My crop listings") : t("আমার পণ্যের তালিকা", "My products")}</Link>
          <button className="card-link" onClick={() => setPublished(undefined)}>{catalogAction}</button>
        </div>
      </div>}
      {error != null && <p role="alert" className="text-red-800">{localError(error, t)}</p>}
      {current === "system" ? <SystemStatus language={language} onExpired={onExpired} /> : current === "weather" ? <Weather language={language} />
        : current === "buying-requirements" ? <RequirementWorkspace language={language} company={account.role === "company"} onExpired={onExpired} /> : <>
        {advisorySummary && !startNew && <div className="metric-grid">{advisoryStatuses.map(({key, Icon}) => <Metric key={key} Icon={Icon}
          title={account.role === "officer" && key === "assigned" ? t("আমার দায়িত্বে", "Assigned to me") : label(key, t)}
          value={number(advisorySummary[key] ?? 0, t)} href={url("advisories&status=" + key)}
          active={new URLSearchParams(filter).get("status") === key} />)}</div>}
        {!detail && !startNew && filterFields.length > 0 && <form ref={filterForm} className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
          event.preventDefault(); setLoading(true); setError(null); setPage(1);
          const query = new URLSearchParams();
          new FormData(event.currentTarget).forEach((value, key) => { if (value) query.set(key, String(value)); });
          setFilter(query.toString()); setRevision((version) => version + 1);
        }}>{filterFields.map(([key, bn, en, type, choices]) => <label key={key} className="grid gap-1">{t(bn, en)}
          {type === "select" ? <select className="account-input" name={key} defaultValue={key === "status" ? initialStatus : ""}><option value="">{t("সব", "All")}</option>{choices?.map((choice) => <option key={choice} value={choice}>{label(choice, t)}</option>)}</select> : <input className="account-input min-w-0" name={key} maxLength={100} type={type ?? "text"} step={type === "number" ? ".01" : undefined} min={type === "number" ? "0.01" : undefined} />}
        </label>)}<button className="primary !mt-0">{t("খুঁজুন", "Search")}</button>{filter && <button type="button" className="card-link !pt-0" onClick={() => {
          filterForm.current?.reset();
          const statusInput = filterForm.current?.elements.namedItem("status");
          if (statusInput instanceof HTMLSelectElement) statusInput.value = "";
          setPage(1); setError(null); setLoading(true); setFilter("");
        }}>{t("ফিল্টার সরান", "Clear filters")}</button>}</form>}
        {catalogKind && (selected || (!detail && startNew && !published)) && <section className="dashboard-card" id="catalog-editor">
          <h3 className="mb-4">{selected ? t("রেকর্ড সম্পাদনা", "Edit record") : catalogAction}</h3>
          <CatalogForm key={selected?.id ?? "new"} kind={catalogKind} initial={selected} language={language} submit={saveCatalog} />
          {selected && <button className="card-link" onClick={() => { setSelected(undefined); setDismissedEdit(true); }}>{t("সম্পাদনা বাতিল", "Cancel editing")}</button>}
        </section>}
        {!catalogKind && !detail && (saveSection || (current === "advisories" && account.role === "farmer")) && <details open={selected || startNew ? true : undefined} className="rounded-xl bg-white p-4">
          <summary>{selected ? t("রেকর্ড সম্পাদনা", "Edit record") : t("নতুন রেকর্ড", "New record")}</summary>
          <div className="my-3 max-w-xl"><Form key={selected?.id ?? "new"} definitions={formFields} t={t} initial={selected} voice={current === "advisories"} action={t("সংরক্ষণ করুন", "Save")}
            submit={(values, submission) => mutate(
              (current === "prices" ? "/admin/prices" : apiPath) + (selected ? "/" + selected.id : ""),
              selected ? "PATCH" : "POST",
              values,
              selected ? undefined : submission,
            )} /></div>
          {selected && <button className="card-link" onClick={() => setSelected(undefined)}>{t("সম্পাদনা বাতিল", "Cancel editing")}</button>}
        </details>}
        {loading && <p role="status">{t("লোড হচ্ছে…", "Loading…")}</p>}
        {!loading && !error && (overview ? <>
          <section className="dashboard-recent">
            <h3>{account.role === "vendor" ? t("অর্ডারের করণীয়", "Orders to handle") : t("সাম্প্রতিক কাজ", "Recent activity")}</h3>
            {!(account.role === "vendor" ? overview.recent.orders?.length : recent.length) ? <div className="workspace-empty"><FolderOpen size={25} aria-hidden="true" />
              <p>{t("এখনো কোনো কাজের রেকর্ড নেই।", "No activity yet.")}</p>
              {account.role === "vendor"
                ? <Link className="secondary" href={url("orders")}>{t("সব অর্ডার দেখুন", "View all orders")}</Link>
                : <Link className="secondary" href={url(firstAction[account.role][2])}>{t(...firstAction[account.role].slice(0, 2) as [string, string])}</Link>}
            </div> : <ul>
              {(account.role === "vendor" ? (overview.recent.orders ?? []).map((entry) => ({ key:"orders", entry })) : recent).map(({ key, entry }) => {
                const Icon = sectionIcons[key] ?? FolderOpen;
                const name = String(entry.title ?? entry.product_name ?? entry.crop ?? entry.name ?? "#" + entry.id);
                const status = account.role === "farmer" && key === "advisories" && entry.has_reply ? t("উত্তর এসেছে", "Reply received")
                  : key === "listings" && entry.status === "open" ? t("প্রকাশিত", "Published") : label(String(entry.status ?? ""), t);
                const target = menu.includes(key) && recordSections.includes(key) ? url(key, entry.id) : showAdminPanel ? url("center") : undefined;
                const content = <><span className="recent-thumbnail" data-subject={key} aria-hidden="true"><Icon className="dashboard-recent-icon" size={18} /></span><span className="dashboard-recent-name">
                  <strong>{name}</strong><small>{[entry.crop && key === "advisories" ? String(entry.crop) : "", entry.area ? String(entry.area) : "", date(entry.created_at, language)].filter(Boolean).join(" · ")}</small>
                </span>{entry.status ? <span className="status-pill" data-tone={["open", "placed", "pending"].includes(String(entry.status)) && key !== "listings" ? "pending" : undefined}>{status}</span> : null}</>;
                return <li key={key + entry.id}>{target ? <Link className="dashboard-recent-row" href={target}>{content}</Link> : <div className="dashboard-recent-row">{content}</div>}</li>;
              })}
            </ul>}
          </section>
          {account.role === "vendor" && <section className="dashboard-card grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3>{t("আমার পণ্য", "My products")}</h3>
              <Link className="card-link !mt-0 !pt-0" href={url("products")}>{t("সব পণ্য দেখুন", "View all products")}</Link>
            </div>
            {!overview.recent.products?.length && <p>{t("এখনো কোনো পণ্য যোগ করা হয়নি।", "No products added yet.")}</p>}
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{(overview.recent.products ?? []).map((product) => {
              const name = String((language === "bn" && product.name_bn) || product.name);
              return <article className="grid min-w-0 gap-2" key={product.id}>
                <ProductPicture product={{name, category:String(product.category), is_demo:Boolean(product.is_demo),
                  media_key:typeof product.demo_key === "string" ? product.demo_key : undefined,
                  photo:typeof product.photo === "string" ? product.photo : undefined}} language={language} />
                <h4 className="font-bold">{name}</h4>
                <strong>৳{number(product.price, t)} / {catalogLabel(units, String(product.unit), language)}</strong>
                <p>{t("মজুত", "Stock")} · {number(product.stock, t)}</p>
                {product.available && Number(product.stock) <= 5 ? <span className="status-pill justify-self-start" data-tone="pending">{t("মজুত কম", "Low stock")}</span> : null}
                <Link className="secondary justify-self-start" href={url("products", product.id) + "&intent=edit#catalog-editor"}>{t("সম্পাদনা", "Edit")}</Link>
              </article>;
            })}</div>
          </section>}
          {overview.sales && <article id="vendor-sales" tabIndex={-1}><h3>{t("বিক্রির হিসাব", "Sales overview")}</h3>
            <p>{t("ঢাকা সময় অনুযায়ী চলতি মাসে জমা হওয়া ও সরবরাহ সম্পন্ন অর্ডার", "Delivered orders placed in the current month, Dhaka time")} · {number(overview.sales.month, t)}</p>
            <p>{label("orders", t)} · {number(overview.sales.order_count, t)} · ৳{number(overview.sales.total, t)}</p>
            <Link className="card-link" href={url("orders&status=delivered")}>{t("সব সরবরাহ হওয়া অর্ডার", "All delivered orders")}</Link>
          </article>}
          {account.role === "farmer" && <Link className="secondary justify-self-start" href={url("prices")}>{t("বাজারদর দেখুন", "View market prices")}</Link>}
          {account.role === "company" && <Link className="secondary justify-self-start" href="/updates">{t("বাজারের সারাংশ", "Market overview")}</Link>}
          {account.role === "admin" && <ActivityReport t={t} />}
        </> : detail && data ? renderEntry(data as Entry) : rows.length ? <div className="grid gap-3 sm:grid-cols-2">{rows.map(renderEntry)}</div> : <div className="workspace-empty">
          <Inbox size={26} aria-hidden="true" />
          <p>{filter ? t("এই ফিল্টারে কোনো রেকর্ড নেই।", "No records match this filter.") : current === "advisories" && account.role === "officer" ? t("এখন কোনো নতুন আবেদন নেই।", "There are no new requests right now.") : t("এখনো কোনো রেকর্ড নেই।", "There are no records yet.")}</p>
          {current === "advisories" && !startNew && <Link className="secondary" href={url(account.role === "farmer" ? "advisories&create=1" : filter ? "advisories" : "overview")}>{account.role === "farmer" ? t("প্রথম আবেদন করুন", "Start your first request") : filter ? t("সব আবেদন দেখুন", "View all requests") : t("সারাংশে ফিরুন", "Back to overview")}</Link>}
        </div>)}
        {data && "last_page" in data && (data as Page).last_page > 1 && <div className="flex gap-3">
          <button className="primary !mt-0" disabled={page <= 1} onClick={() => { setLoading(true); setPage(page - 1); }}>{t("আগের পাতা", "Previous")}</button>
          <button className="primary !mt-0" disabled={page >= (data as Page).last_page} onClick={() => { setLoading(true); setPage(page + 1); }}>{t("পরের পাতা", "Next")}</button>
        </div>}
      </>}
    </>}
    {current === "overview" && navigation}
  </section>;
}

function SystemStatus({ language, onExpired }: { language: Language; onExpired: () => void }) {
  const t: Translate = (bn, en) => language === "bn" ? bn : en;
  const [check, setCheck] = useState<{ api_at: string; postgres: boolean | null; weather_at: string | null }>();
  const [last, setLast] = useState("");
  const [failed, setFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [revision, retry] = useState(0);
  useEffect(() => {
    let active = true;
    api<typeof check>("/admin/system").then((value) => {
      if (!active || !value) return;
      setCheck(value);
      setLast(value.api_at);
      localStorage.setItem("agriculms-system-last-api", value.api_at);
    }).catch((error) => {
      if (!active) return;
      if (error instanceof ApiError && error.status === 401) { onExpired(); return; }
      setLast(localStorage.getItem("agriculms-system-last-api") ?? "");
      setFailed(true);
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [revision, onExpired]);
  const unknown = t("যাচাই করা যায়নি", "Unverified");
  return <article className="dashboard-card grid gap-3">
    {loading && <p role="status">{t("পরীক্ষা চলছে…", "Checking…")}</p>}
    {failed && <p role="alert" className="!text-red-800">{t("সংযোগ পাওয়া যাচ্ছে না", "Connection unavailable")}</p>}
    <div className="metric-grid">
      <Metric Icon={Activity} title={t("API-এর সর্বশেষ সফল সাড়া", "Last successful API response")} value={last ? date(last, language) : unknown} />
      <Metric Icon={CircleCheck} title="PostgreSQL" value={loading || failed || check?.postgres == null ? unknown : check.postgres ? t("সংযোগ পরীক্ষা সফল", "Connection check passed") : t("সংযোগ পরীক্ষা ব্যর্থ", "Connection check failed")} />
      <Metric Icon={CloudSun} title={t("শেষ সফল আবহাওয়া সংগ্রহ", "Last successful weather retrieval")} value={check?.weather_at ? date(check.weather_at, language) + " (Asia/Dhaka)" : unknown} />
    </div>
    <div><button className="secondary" disabled={loading} onClick={() => { setFailed(false); setLoading(true); retry((value) => value + 1); }}>{t("আবার যাচাই করুন", "Check again")}</button></div>
  </article>;
}
