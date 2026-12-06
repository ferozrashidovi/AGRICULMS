"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { Activity, Bell, ChevronRight, CircleCheck, ClipboardList, Clock3, CloudSun, FolderOpen, Inbox, LayoutDashboard, MessageSquare, Package, Plus, ShoppingBag, Sprout, Tags, UserRound, Users, Wheat, type LucideIcon } from "lucide-react";
import { api, ApiError, type Account, type Role } from "../workspace-api";
import { ResponsiveNav } from "../responsive-nav";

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
  users: ["ব্যবহারকারী", "Users"], activity: ["কার্যক্রম", "Activity"],
  farmer: ["কৃষক", "Farmer"], officer: ["কৃষি কর্মকর্তা", "Agricultural Officer"],
  vendor: ["বিক্রেতা", "Vendor"], company: ["ক্রয়কারী প্রতিষ্ঠান", "Buying Company"], admin: ["প্রশাসক", "Administrator"],
  active: ["সক্রিয়", "Active"], pending: ["অপেক্ষায়", "Pending"], rejected: ["প্রত্যাখ্যাত", "Rejected"],
  suspended: ["স্থগিত", "Suspended"], open: ["খোলা", "Open"], assigned: ["দায়িত্ব দেওয়া হয়েছে", "Assigned"],
  resolved: ["নিষ্পত্তি হয়েছে", "Resolved"], closed: ["বন্ধ", "Closed"], answered: ["উত্তর দেওয়া হয়েছে", "Answered"],
  placed: ["অর্ডার জমা হয়েছে", "Placed"], accepted: ["গৃহীত", "Accepted"], processing: ["প্রস্তুত হচ্ছে", "Processing"],
  delivered: ["সরবরাহ হয়েছে", "Delivered"], cancelled: ["বাতিল", "Cancelled"],
  unread: ["অপঠিত", "Unread"],
  system: ["সিস্টেমের অবস্থা", "System status"], low: ["কম মজুত", "Low stock"],
  advisory: ["পরামর্শের উত্তর", "Advisory reply"], order: ["অর্ডারের অগ্রগতি", "Order update"], enquiry: ["ফসলের ক্রয়ের আগ্রহ", "Crop enquiry"],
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
  farmer: ["advisories", "products", "orders", "listings", "enquiries", "notices", "weather", "prices"],
  officer: ["advisories", "notices", "weather", "prices"],
  vendor: ["products", "orders", "notices", "weather", "prices"],
  company: ["listings", "enquiries", "notices", "weather", "prices"],
  admin: ["users", "activity", "prices", "system", "weather"],
};
const firstAction: Record<Role, [string, string, string]> = {
  farmer: ["পরামর্শ চাইুন", "Request advice", "advisories&create=1"],
  officer: ["নতুন আবেদন", "New cases", "advisories&status=open"],
  vendor: ["আসা অর্ডার", "Incoming orders", "orders&status=placed"],
  company: ["ফসল খুঁজুন", "Find crops", "listings"],
  admin: ["অপেক্ষায় থাকা আবেদন", "Pending applications", "users&status=pending"],
};
const fields: Record<string, Field[]> = {
  advisories: [["crop", "ফসল", "Crop"], ["area", "এলাকা", "Area"], ["title", "শিরোনাম", "Title"], ["description", "বিবরণ", "Description", "textarea"]],
  products: [["name", "পণ্যের নাম", "Product name"], ["category", "ধরন", "Category"], ["description", "বিবরণ", "Description", "textarea"], ["unit", "একক", "Unit"], ["price", "এককের দাম (৳)", "Unit price (BDT)", "decimal"], ["stock", "মজুত", "Stock", "number"], ["available", "প্রকাশিত", "Published", "checkbox"]],
  listings: [["crop", "ফসল", "Crop"], ["quantity", "পরিমাণ", "Quantity", "decimal"], ["unit", "একক", "Unit"], ["district", "জেলা", "District"], ["upazila", "উপজেলা", "Upazila"], ["price", "প্রত্যাশিত একক দাম (৳)", "Asking price per unit (BDT)", "decimal"], ["available_on", "প্রাপ্যতার তারিখ", "Available from", "date"], ["status", "অবস্থা", "Status", "select", ["open", "closed"]]],
  prices: [["product", "পণ্য", "Product"], ["market", "বাজার বা জেলা", "Market or district"], ["unit", "একক", "Unit"], ["price", "এককের দাম (৳)", "Unit price (BDT)", "decimal"], ["observed_on", "তথ্যের তারিখ", "Observed on", "date"], ["source", "যাচাই করা উৎস", "Verified source"], ["is_demo", "ডেমো তথ্য", "Demo data", "checkbox"]],
};
const areas: Record<string, [string, string]> = {
  dhaka: ["ঢাকা", "Dhaka"], narayanganj: ["নারায়ণগঞ্জ", "Narayanganj"], bogura: ["বগুড়া", "Bogura"],
  rajshahi: ["রাজশাহী", "Rajshahi"], rangpur: ["রংপুর", "Rangpur"], khulna: ["খুলনা", "Khulna"],
  barishal: ["বরিশাল", "Barishal"], sylhet: ["সিলেট", "Sylhet"], chattogram: ["চট্টগ্রাম", "Chattogram"],
  mymensingh: ["ময়মনসিংহ", "Mymensingh"],
};
const metricLabels: Record<string, [string, string]> = {
  temperature_2m: ["তাপমাত্রা", "Temperature"], relative_humidity_2m: ["আপেক্ষিক আর্দ্রতা", "Relative humidity"],
  precipitation: ["বৃষ্টিপাত", "Precipitation"], wind_speed_10m: ["বাতাসের গতি", "Wind speed"],
};
function label(key: string, t: Translate) { return labels[key] ? t(...labels[key]) : key; }
function orderTotal(price: unknown, quantity: unknown) {
  const [whole, fraction = ""] = String(price).split(".");
  const units = /^\d+$/.test(String(quantity)) ? BigInt(String(quantity)) : BigInt(0);
  const centsPerTaka = BigInt(100);
  const cents = BigInt(whole + fraction.padEnd(2, "0")) * units;
  return (cents / centsPerTaka) + "." + (cents % centsPerTaka).toString().padStart(2, "0");
}
function submissionId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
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

function Form({ definitions, initial, submit, t, action }: {
  definitions: Field[]; initial?: Entry; submit: (data: Record<string, unknown>, submission: string) => Promise<void>;
  t: Translate; action: string;
}) {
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
    const body = JSON.stringify(data);
    if (lastSubmission.current?.body !== body) lastSubmission.current = { body, id: submissionId() };
    try {
      await submit(data, lastSubmission.current.id);
      lastSubmission.current = null;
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
        {type === "textarea" ? <textarea className="account-input" name={key} defaultValue={value} required rows={3} />
          : type === "select" ? <select className="account-input" name={key} defaultValue={value || options?.[0]}>{options?.map((option) => <option key={option} value={option}>{label(option, t)}</option>)}</select>
          : type === "checkbox" ? <input className="justify-self-start" name={key} type="checkbox" defaultChecked={Boolean(initial?.[key] ?? key === "available")} />
          : <input className="account-input min-w-0" name={key} type={type === "decimal" ? "number" : type ?? "text"} required defaultValue={value} min={type === "decimal" ? "0.01" : type === "number" ? "0" : undefined} step={type === "decimal" ? "0.01" : undefined} />}
        {error instanceof ApiError && error.fields[key]?.map((line) => <small className="text-red-800" key={line}>{line}</small>)}
      </label>;
    })}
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

export default function Dashboard({ account, language, section, record, initialStatus, startNew, onExpired }: {
  account: Account; language: Language; section: string; record: string | null;
  initialStatus: string; startNew: boolean; onExpired: () => void;
}) {
  const t: Translate = (bn, en) => language === "bn" ? bn : en;
  const menu = ["overview", ...sections[account.role], "profile"];
  const current = menu.includes(section) ? section : "overview";
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page | Entry | Overview | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState(() => initialStatus ? new URLSearchParams({ status: initialStatus }).toString() : "");
  const [unread, setUnread] = useState(0);
  const filterForm = useRef<HTMLFormElement>(null);
  const [selected, setSelected] = useState<Entry | undefined>();
  const [saved, setSaved] = useState(false);
  const recordSections = ["advisories", "orders", "enquiries", "listings"];
  const detail = Boolean(record && recordSections.includes(current));
  const apiPath = current === "users" || current === "activity" ? "/admin/" + current : "/" + current;

  useEffect(() => {
    if (current === "overview" || !sections[account.role].includes("notices")) return;
    let active = true;
    api<{ unread: number }>("/notices?status=unread").then((result) => {
      if (active) setUnread(result.unread);
    }).catch(() => {});
    return () => { active = false; };
  }, [account.role, current, revision]);

  useEffect(() => {
    if (["profile", "weather", "system"].includes(current)) return;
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
      if (failure instanceof ApiError && [401, 419].includes(failure.status)) onExpired();
      throw failure;
    }
    setSaved(true); setSelected(undefined); setRevision((value) => value + 1);
  };
  const url = (key: string, id?: number) => `/account?section=${key}${id ? "&record=" + id : ""}`;
  const saveSection = ["products", "listings", "prices"].includes(current) && (
    (current === "products" && account.role === "vendor") || (current === "listings" && account.role === "farmer") || (current === "prices" && account.role === "admin")
  );
  const rows = data && "data" in data && Array.isArray(data.data) ? (data as Page).data : [];
  const overview = current === "overview" && data ? data as Overview : null;
  const formFields = fields[current] ?? [];
  const searchField: Field = ["q", "খোঁজার শব্দ", "Search term"];
  const statusField = (options: string[]): Field => ["status", "অবস্থা", "Status", "select", options];
  const filterFields: Field[] = current === "listings" && account.role === "company" ? [["crop", "ফসল", "Crop"], ["district", "জেলা", "District"], ["upazila", "উপজেলা", "Upazila"]]
    : current === "products" ? [["q", "পণ্য বা ধরন", "Product or category"], ...(account.role === "vendor" ? [statusField(["low"])] : [])]
    : current === "users" ? [searchField, ["role", "রোল", "Role", "select", ["farmer", "officer", "vendor", "company", "admin"]], statusField(["pending", "active", "rejected", "suspended"])]
    : current === "advisories" ? [searchField, statusField(["open", "assigned", "resolved"])]
    : current === "orders" ? [searchField, statusField(["placed", "accepted", "processing", "delivered", "cancelled"])]
    : current === "notices" ? [statusField(["unread"])] : [];
  function renderEntry(entry: Entry) {
    const status = String(entry.status ?? "");
    const name = String(entry.title ?? entry.name ?? entry.product_name ?? entry.crop ?? entry.product
      ?? (current === "notices" ? label(String(entry.kind), t) : entry.action ? label(String(entry.action), t) : "#" + entry.id));
    const descriptors = ["crop", "area", "category", "district", "upazila", "quantity", "price", "stock", "available_on", "observed_on", "source"];
    const transition = account.role === "farmer" ? (status === "placed" ? ["cancelled"] : []) : ({ placed: ["accepted", "cancelled"], accepted: ["processing", "cancelled"], processing: ["delivered", "cancelled"] } as Record<string, string[]>)[status] ?? [];
    const adminActions = ({ pending: ["active", "rejected"], active: ["suspended"], suspended: ["active"], rejected: ["active"] } as Record<string, string[]>)[status] ?? [];
    const noticeSection = ({ advisory: "advisories", order: "orders", enquiry: "enquiries" } as Record<string, string>)[String(entry.kind)];
    return <article key={entry.id} className="dashboard-record min-w-0 break-words">
      <h3>{name}</h3>
      {Boolean(entry.is_demo) && <p className="font-bold">{t("ডেমো তথ্য", "Demo data")}</p>}
      {status && <div className="mt-2"><span className="status-pill" data-tone={["pending", "placed", "open", "assigned"].includes(status) ? "pending" : ["rejected", "suspended", "cancelled"].includes(status) ? "danger" : undefined}>{label(status, t)}</span></div>}
      {Boolean(entry.created_at) && <p>{date(entry.created_at, language)}</p>}
      {descriptors.map((key) => entry[key] == null || (key === "crop" && entry[key] === name) ? null : <p key={key}>{label(key, t)} · {["available_on", "observed_on"].includes(key) ? date(entry[key], language) : key === "price" ? "৳" + number(entry[key], t) : ["stock", "quantity"].includes(key) ? number(entry[key], t) : String(entry[key])}{["quantity", "price"].includes(key) && entry.unit ? " / " + entry.unit : ""}</p>)}
      {Boolean(entry.market) && <p>{String(entry.market)}</p>}
      {Boolean(entry.description) && <p>{String(entry.description)}</p>}
      {Boolean(entry.message) && <p>{String(entry.message)}</p>}
      {Boolean(entry.reply) && <p>{t("উত্তর", "Reply")} · {String(entry.reply)}</p>}
      {Boolean(entry.email) && <p>{String(entry.email)} · {label(String(entry.role), t)}</p>}
      {current === "activity" && <p>{t("ব্যবহারকারী", "User")} {String(entry.actor_name ?? "")} #{number(entry.user_id, t)} · {t("রেকর্ড", "Record")} #{number(entry.record_id, t)}</p>}
      {current === "products" && <p>{Boolean(entry.available) ? t("প্রকাশিত", "Published") : t("অপ্রকাশিত", "Unpublished")}</p>}
      {Array.isArray(entry.replies) && <div className="mt-3 grid gap-2"><strong>{t("উত্তরের ইতিহাস", "Reply history")}</strong>{entry.replies.length === 0 ? <p>{t("এখনো উত্তর আসেনি।", "No replies yet.")}</p> : (entry.replies as Entry[]).map((reply) => <div key={reply.id}><p>{String(reply.message)}</p><small>{date(reply.created_at, language)}</small></div>)}</div>}
      {!detail && recordSections.includes(current) && <Link className="card-link inline-block" href={url(current, entry.id)}>{t("বিস্তারিত", "View details")}</Link>}
      {!detail && saveSection && <button className="card-link block cursor-pointer" onClick={() => setSelected(entry)}>{t("সম্পাদনা করুন", "Edit")}</button>}
      {current === "advisories" && detail && account.role === "officer" && status === "open" && <Action t={t} conflict={t("কেসটি আর খোলা নেই। নতুন আবেদনের তালিকা আবার দেখুন।", "This case is no longer open. Check the new cases list again.")} run={() => mutate(`/advisories/${entry.id}/claim`, "POST")}>{t("দায়িত্ব নিন", "Claim case")}</Action>}
      {current === "advisories" && detail && account.role === "officer" && status === "assigned" && <div className="mt-4"><Form t={t} definitions={[["message", "উত্তর", "Reply", "textarea"], ["resolve", "কেস নিষ্পত্তি করুন", "Resolve case", "checkbox"]]} submit={(values, submission) => mutate(`/advisories/${entry.id}/replies`, "POST", values, submission)} action={t("উত্তর পাঠান", "Send reply")} /></div>}
      {current === "products" && account.role === "farmer" && <Purchase entry={entry} mutate={mutate} t={t} />}
      {current === "orders" && <div className="flex flex-wrap gap-2">{transition.map((next) => <Action key={next} t={t} run={() => mutate(`/orders/${entry.id}`, "PATCH", { status: next })}>{label(next, t)}</Action>)}</div>}
      {current === "orders" && <p>{t("মোট দাম", "Total")} ৳{number(entry.total ?? orderTotal(entry.price, entry.quantity), t)}</p>}
      {current === "listings" && account.role === "company" && <details className="mt-3"><summary>{t("ক্রয়ের আগ্রহ জানান", "Send purchase enquiry")}</summary><p>{t("এটি কেবল ক্রয়ের আগ্রহ জানায়।", "This sends an expression of interest.")}</p><Form t={t} definitions={[["quantity", "প্রয়োজনীয় পরিমাণ", "Requested quantity", "decimal"], ["message", "বার্তা", "Message", "textarea"]]} submit={(values, submission) => mutate(`/listings/${entry.id}/enquiries`, "POST", values, submission)} action={t("আগ্রহ পাঠান", "Send enquiry")} /></details>}
      {current === "enquiries" && detail && account.role === "farmer" && status === "pending" && <Form t={t} definitions={[["reply", "উত্তর", "Reply", "textarea"]]} submit={(values, submission) => mutate(`/enquiries/${entry.id}/reply`, "POST", values, submission)} action={t("উত্তর পাঠান", "Send reply")} />}
      {current === "users" && entry.role !== "admin" && <div className="flex flex-wrap gap-2">{adminActions.map((next) => <Action key={next} t={t} destructive={next !== "active"}
        confirmation={String(entry.name) + " (" + String(entry.email) + ") · " + (next === "active" ? t("অ্যাকাউন্ট চালু হবে।", "The account will become active.") : next === "rejected" ? t("আবেদন প্রত্যাখ্যাত হবে।", "The application will be rejected.") : t("অ্যাকাউন্ট ও চলতি সেশন বন্ধ হবে।", "The account and its current sessions will be disabled."))}
        run={() => mutate(`/admin/users/${entry.id}`, "PATCH", { status: next })}>{next === "active" ? t(status === "pending" ? "অনুমোদন দিন" : "সক্রিয় করুন", status === "pending" ? "Approve" : "Reactivate") : next === "rejected" ? t("প্রত্যাখ্যান করুন", "Reject") : t("স্থগিত করুন", "Suspend")}</Action>)}</div>}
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
  const advisorySummary = current === "advisories" && !detail && data && "summary" in data ? (data as Page).summary : undefined;
  return <section className="mt-5 grid gap-4">
    <ResponsiveNav label={t("ড্যাশবোর্ড মেনু", "Dashboard menu")} menu={t("মেনু", "Menu")} close={t("মেনু বন্ধ করুন", "Close menu")} className="dashboard-nav">
      {menu.map((key) => {
        const Icon = sectionIcons[key] ?? LayoutDashboard;
        return <Link className="gap-2" key={key} href={url(key)} aria-current={current === key ? "page" : undefined}><Icon size={17} aria-hidden="true" />{label(key, t)}{key === "notices" && (overview?.unread ?? unread) > 0 && <span aria-hidden="true"> ({overview?.unread ?? unread})</span>}</Link>;
      })}
    </ResponsiveNav>
    {current !== "profile" && <><div className={current === "advisories" || current === "overview" ? "workspace-banner" : "workspace-heading"}>
      <span className="service-icon"><SectionIcon size={24} aria-hidden="true" /></span>
      <h2>{label(current, t)}</h2>
      {current === "advisories" && !detail && account.role === "farmer" && !startNew && <Link className="primary !mt-0 gap-2" href={url("advisories&create=1")}><Plus size={18} aria-hidden="true" />{t("পরামর্শ চাইুন", "Request advice")}</Link>}
    </div>
      {detail && <Link href={url(current)} className="card-link">{t("তালিকায় ফিরুন", "Back to list")}</Link>}
      {saved && <div>
        <p role="status">{t("পরিবর্তন সংরক্ষিত হয়েছে।", "Changes saved.")}</p>
        {current === "products" && account.role === "farmer" && <Link className="card-link inline-block" href={url("orders")}>{t("আমার অর্ডার দেখুন", "View my orders")}</Link>}
        {current === "listings" && account.role === "company" && <Link className="card-link inline-block" href={url("enquiries")}>{t("পাঠানো আগ্রহ দেখুন", "View sent enquiries")}</Link>}
      </div>}
      {error != null && <p role="alert" className="text-red-800">{localError(error, t)}</p>}
      {current === "system" ? <SystemStatus language={language} onExpired={onExpired} /> : current === "weather" ? <Weather language={language} /> : <>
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
          {type === "select" ? <select className="account-input" name={key} defaultValue={key === "status" ? initialStatus : ""}><option value="">{t("সব", "All")}</option>{choices?.map((choice) => <option key={choice} value={choice}>{label(choice, t)}</option>)}</select> : <input className="account-input min-w-0" name={key} maxLength={100} />}
        </label>)}<button className="primary !mt-0">{t("খুঁজুন", "Search")}</button>{filter && <button type="button" className="card-link !pt-0" onClick={() => {
          filterForm.current?.reset();
          const statusInput = filterForm.current?.elements.namedItem("status");
          if (statusInput instanceof HTMLSelectElement) statusInput.value = "";
          setPage(1); setError(null); setLoading(true); setFilter("");
        }}>{t("ফিল্টার সরান", "Clear filters")}</button>}</form>}
        {!detail && (saveSection || (current === "advisories" && account.role === "farmer")) && <details open={selected || startNew ? true : undefined} className="rounded-xl bg-white p-4">
          <summary>{selected ? t("রেকর্ড সম্পাদনা", "Edit record") : current === "products" ? t("পণ্য যোগ করুন", "Add product") : current === "listings" ? t("ফসলের তালিকা দিন", "List a crop") : t("নতুন রেকর্ড", "New record")}</summary>
          <div className="my-3 max-w-xl"><Form key={selected?.id ?? "new"} definitions={formFields} t={t} initial={selected} action={t("সংরক্ষণ করুন", "Save")}
            submit={(values, submission) => mutate(
              (current === "prices" ? "/admin/prices" : apiPath) + (selected ? "/" + selected.id : ""),
              selected ? "PATCH" : "POST",
              selected && current === "products" ? { ...values, expected_stock: selected.stock } : values,
              selected ? undefined : submission,
            )} /></div>
          {selected && <button className="card-link" onClick={() => setSelected(undefined)}>{t("সম্পাদনা বাতিল", "Cancel editing")}</button>}
        </details>}
        {loading && <p role="status">{t("লোড হচ্ছে…", "Loading…")}</p>}
        {!loading && !error && (overview ? <>
          <div className="quick-actions">
            <Link className="primary !mt-0 gap-2" href={url(firstAction[account.role][2])}><Plus size={18} aria-hidden="true" />{t(firstAction[account.role][0], firstAction[account.role][1])}</Link>
            {menu.includes("notices") && <Link className="secondary gap-2" href={url("notices&status=unread")}><Bell size={18} aria-hidden="true" />{t("অপঠিত নোটিফিকেশন", "Unread notifications")} · {number(overview.unread, t)}</Link>}
            {account.role === "farmer" && <Link className="secondary gap-2" href={url("listings&create=1")}><Sprout size={18} aria-hidden="true" />{t("ফসলের তালিকা দিন", "List a crop")}</Link>}
            {account.role === "vendor" && <Link className="secondary gap-2" href={url("products&create=1")}><Package size={18} aria-hidden="true" />{t("পণ্য যোগ করুন", "Add product")}</Link>}
            {account.role === "admin" && <Link className="secondary gap-2" href={url("system")}><Activity size={18} aria-hidden="true" />{label("system", t)}</Link>}
          </div>
          {account.role === "officer" && <div className="flex flex-wrap gap-3">{["open", "assigned", "resolved"].map((status) => <Link key={status} className="secondary" href={url("advisories&status=" + status)}>{status === "assigned" ? t("আমার দায়িত্বে", "Assigned to me") : label(status, t)} · {number(overview.attention[status] ?? 0, t)}</Link>)}</div>}
          {account.role === "vendor" && <p><Link className="card-link" href={url("products&status=low")}>{label("low", t)} · {number(overview.attention.low ?? 0, t)}</Link> · {t("বিক্রির জন্য চালু, মজুত ৫ বা কম", "Available for sale, 5 units or fewer")}</p>}
          {account.role === "admin" && <div className="flex flex-wrap gap-3">{["pending", "active", "suspended"].map((status) => <Link key={status} className="secondary" href={url("users&status=" + status)}>{label(status, t)} · {number(overview.attention[status] ?? 0, t)}</Link>)}</div>}
          {overview.sales && <article><h3>{t("বিক্রির হিসাব", "Sales overview")}</h3><p>{t("ঢাকা সময় অনুযায়ী চলতি মাসে জমা হওয়া ও সরবরাহ সম্পন্ন অর্ডার", "Delivered orders placed in the current month, Dhaka time")} · {number(overview.sales.month, t)}</p><p>{label("orders", t)} · {number(overview.sales.order_count, t)} · ৳{number(overview.sales.total, t)}</p><Link className="card-link" href={url("orders&status=delivered")}>{t("সব সরবরাহ হওয়া অর্ডার", "All delivered orders")}</Link></article>}
          <div className="metric-grid">{Object.entries(overview.counts).map(([key, count]) => <Metric key={key} Icon={sectionIcons[key] ?? FolderOpen} title={label(key, t)} value={number(count, t)} href={menu.includes(key) ? url(key) : undefined} />)}</div>
          <h3>{t("সাম্প্রতিক রেকর্ড", "Recent records")}</h3>
          {Object.values(overview.recent).every((entries) => !entries.length) && <div className="workspace-empty"><FolderOpen size={25} aria-hidden="true" /><p>{t("এখনো কোনো কাজের রেকর্ড নেই।", "No activity yet.")}</p></div>}
          <div className="grid gap-3 sm:grid-cols-2">{Object.entries(overview.recent).filter(([, entries]) => entries.length).map(([key, entries]) => {
            const Icon = sectionIcons[key] ?? FolderOpen;
            return <article className="dashboard-record" key={key}><h3 className="flex items-center gap-2"><Icon size={19} aria-hidden="true" />{label(key, t)}</h3>
              <ul className="recent-list">{entries.map((entry) => {
                const name = String(entry.title ?? entry.product_name ?? entry.crop ?? entry.name ?? "#" + entry.id);
                return <li key={entry.id} className="break-words">
                  {menu.includes(key) && recordSections.includes(key)
                    ? <Link className="recent-name" href={url(key, entry.id)}>{name}<ChevronRight size={17} aria-hidden="true" /></Link> : <strong>{name}</strong>}
                  <p>{date(entry.created_at, language)}{Boolean(entry.status) && " · " + label(String(entry.status), t)}</p>
                </li>;
              })}</ul>
            </article>;
          })}</div>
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
  return <article className="grid gap-2">
    {loading && <p role="status">{t("পরীক্ষা চলছে…", "Checking…")}</p>}
    {failed && <p role="alert" className="!text-red-800">{t("সংযোগ পাওয়া যাচ্ছে না", "Connection unavailable")}</p>}
    <p>{t("API-এর সর্বশেষ সফল সাড়া", "Last successful API response")} · {last ? date(last, language) : unknown}</p>
    <p>PostgreSQL · {loading || failed || check?.postgres == null ? unknown : check.postgres ? t("সংযোগ পরীক্ষা সফল", "Connection check passed") : t("সংযোগ পরীক্ষা ব্যর্থ", "Connection check failed")}</p>
    <p>{t("শেষ সফল আবহাওয়া সংগ্রহ", "Last successful weather retrieval")} · {check?.weather_at ? date(check.weather_at, language) + " (Asia/Dhaka)" : unknown}</p>
    <div><button className="secondary" disabled={loading} onClick={() => { setFailed(false); setLoading(true); retry((value) => value + 1); }}>{t("আবার যাচাই করুন", "Check again")}</button></div>
  </article>;
}

export function Weather({ language }: { language: Language }) {
  const t: Translate = (bn, en) => language === "bn" ? bn : en;
  const [area, setArea] = useState("narayanganj");
  const [result, setResult] = useState<{ area: string; retrieved_at: string; source: string; current: Record<string, number>; units: Record<string, string> }>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return <section className="grid gap-3">
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (event) => {
      event.preventDefault(); setBusy(true); setFailed(false); setResult(undefined);
      try { setResult(await api("/weather?area=" + area)); } catch { setFailed(true); } finally { setBusy(false); }
    }}>
      <label className="grid gap-1">{t("এলাকা বাছুন", "Choose an area")}<select className="account-input" value={area} onChange={(event) => setArea(event.target.value)}>{Object.entries(areas).map(([key, names]) => <option key={key} value={key}>{t(...names)}</option>)}</select></label>
      <button className="primary !mt-0" disabled={busy}>{busy ? t("লোড হচ্ছে…", "Loading…") : t("আবহাওয়া দেখুন", "Get weather")}</button>
    </form>
    {failed && <p role="alert" className="text-red-800">{t("আবহাওয়ার তথ্য পাওয়া যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "Weather data is unavailable. Try again in a moment.")}</p>}
    {result && <article><h3>{t(...areas[result.area])}</h3>{Object.entries(metricLabels).map(([key, names]) => <p key={key}>{t(...names)} · {result.current[key] ?? "–"} {result.units[key]}</p>)}<p>{t("উৎস", "Source")} · {result.source}</p><p>{t("সংগ্রহের সময়", "Retrieved")} · {date(result.retrieved_at, language)} (Asia/Dhaka)</p></article>}
  </section>;
}
