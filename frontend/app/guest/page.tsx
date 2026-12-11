"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState, type FormEvent } from "react";
import { CatalogHeader } from "../public-catalog";
import { useLanguage } from "../use-language";
import { api, ApiError, type Account } from "../workspace-api";

type PrivateRecord = {
  kind: "advice" | "crop" | "crop-interest";
  record: { id: number; crop: string; area?: string; description?: string; status: string; replies?: string[]; price?: string;
    enquiries?: { id: number; quantity: string; message: string; reply: string | null }[] };
};

function GuestForm() {
  const [language, setLanguage] = useLanguage();
  const params = useSearchParams();
  const mode = params.get("mode") ?? "advice";
  const product = params.get("product") ?? "";
  const listing = params.get("listing") ?? "";
  const requirement = params.get("requirement") ?? "";
  const interest = mode === "equipment" || mode === "crop-interest";
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<{ id: number; link?: string }>();
  const [privateRecord, setPrivateRecord] = useState<PrivateRecord>();
  const [preview, setPreview] = useState<Record<string, string>>();
  const [copied, setCopied] = useState(false);
  const [demo, setDemo] = useState(false);
  const token = useRef("");
  const locked = useRef(false);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;

  useEffect(() => {
    const controller = new AbortController();
    api<Account>("/me", "GET", undefined, undefined, { signal: controller.signal })
      .then((account) => setDemo(Boolean(account.demo_mode))).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    if (mode !== "follow") return;
    token.current = window.location.hash.slice(1) || localStorage.getItem("agriculms-last-question") || "";
    api<PrivateRecord>("/guest/follow", "POST", { token: token.current }, undefined, { credentials: "omit" })
      .then(setPrivateRecord).catch(() => setError("private"));
  }, [mode]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked.current || demo) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>;
    if (mode === "crop" && !preview) { setPreview(fields); return; }
    locked.current = true;
    setBusy(true);
    setError("");
    try {
      if (mode === "requirement") {
        const pasted = fields.private_link.trim().split("#").pop();
        const secret = pasted || localStorage.getItem("agriculms-last-listing") || "";
        await api("/guest/buying-requirements/" + requirement, "POST", { token: secret, message: fields.message }, undefined, { credentials: "omit" });
        setSaved({ id: Number(requirement) });
      } else if (mode === "follow") {
        const result = await api<PrivateRecord["record"]>("/guest/manage", "PATCH", { ...fields, token: token.current }, undefined, { credentials: "omit" });
        setPrivateRecord((current) => current && ({ ...current, record: { ...current.record, ...result } }));
        setSaved({ id: result.id });
      } else {
        if (!token.current) token.current = Array.from(crypto.getRandomValues(new Uint8Array(32)), (byte) => byte.toString(16).padStart(2, "0")).join("");
        const result = await api<{ id: number }>("/guest/" + mode, "POST",
          { ...fields, ...(mode === "equipment" ? { product_id: product } : mode === "crop-interest" ? { listing_id: listing } : {}), token: token.current }, undefined, { credentials: "omit" });
        if (mode === "advice") localStorage.setItem("agriculms-last-question", token.current);
        if (mode === "crop") localStorage.setItem("agriculms-last-listing", token.current);
        setSaved({ id: result.id, link: mode === "equipment" ? undefined : window.location.origin + "/guest?mode=follow#" + token.current });
      }
    } catch (failure) {
      const detail = failure instanceof ApiError ? failure : null;
      setError(detail?.status === 429 ? "limit"
        : mode === "crop-interest" && detail?.status === 404 ? "listing"
        : mode === "crop-interest" && detail?.fields.quantity ? "quantity"
        : "save");
    } finally {
      locked.current = false;
      setBusy(false);
    }
  }

  function field(name: string, title: string, type = "text", required = true, value?: string) {
    return <label className="grid gap-1">{title}<input name={name} className="account-input w-full" required={required} type={type} defaultValue={value}
      {...(type === "number" ? { min: "0.01", max: "9999999999.99", step: "0.01" } : { maxLength: name === "display_name" ? 80 : 100 })} /></label>;
  }

  async function reply(event: FormEvent<HTMLFormElement>, enquiry: number) {
    event.preventDefault();
    if (locked.current || demo) return;
    locked.current = true;
    setBusy(true);
    try {
      const message = String(new FormData(event.currentTarget).get("reply"));
      await api(`/guest/crop-enquiries/${enquiry}`, "POST", { token: token.current, reply: message }, undefined, { credentials: "omit" });
      setPrivateRecord((current) => current && ({ ...current, record: { ...current.record,
        enquiries: current.record.enquiries?.map((item) => item.id === enquiry ? { ...item, reply: message } : item) } }));
    } catch { setError("save"); }
    finally { locked.current = false; setBusy(false); }
  }

  const title = mode === "crop" ? t("ফসল বিক্রি করি", "Sell a crop") : interest ? t("কেনার আগ্রহ জানান", "Send a purchase enquiry")
    : mode === "follow" ? t("আমার রেকর্ড", "My record") : mode === "requirement" ? t("ক্রয়ের চাহিদায় সাড়া দিন", "Respond to a buying requirement")
      : t("কৃষি পরামর্শ চাই", "Ask for agricultural advice");
  return <main className="wrap min-h-screen py-8" lang={language}>
    <CatalogHeader language={language} setLanguage={setLanguage} />
    <h1 className="!text-4xl">{title}</h1>
    {demo && <p role="status">{t("ডেমো কাজের জন্য ড্যাশবোর্ডের ফর্ম ব্যবহার করুন।", "Use the dashboard forms for demo work.")}{" "}
      <Link className="card-link" href="/account">{t("ড্যাশবোর্ড খুলুন", "Open dashboard")}</Link></p>}
    {error && <p role="alert" className="text-red-800">{error === "limit" ? t("কিছুক্ষণ পরে চেষ্টা করুন।", "Try again in a minute.")
      : error === "listing" ? t("এই ফসলের তালিকাটি এখন আর খোলা নেই। ফসলের বাজার থেকে আরেকটি তালিকা দেখুন।", "This crop listing is no longer open. Choose another listing from the crop market.")
      : error === "quantity" ? t("তালিকায় দেখানো পরিমাণের মধ্যে লিখে আবার পাঠান।", "Enter a quantity within the amount listed and try again.")
      : error === "private" ? t("এই ব্যক্তিগত রেকর্ডটি পাওয়া যায়নি।", "This private record could not be found.")
      : t("সংরক্ষণ করা যায়নি। তথ্য মিলিয়ে আবার চেষ্টা করুন।", "Could not save. Check the fields and try again.")}</p>}
    {saved && <section className="dashboard-card grid max-w-xl gap-3">
      <p role="status">{t("সংরক্ষিত", "Saved")} · #{saved.id}</p>
      {mode === "crop" && <Link className="card-link" href={`/crops?listing=${saved.id}`}>{t("প্রকাশিত তালিকা দেখুন", "View public listing")}</Link>}
      {saved.link && <>
        <a className="card-link" href={saved.link}>{t("ব্যক্তিগত লিংক খুলুন", "Open private link")}</a>
        <label className="grid gap-1">{t("ব্যক্তিগত লিংক", "Private link")}<input className="account-input min-w-0" readOnly value={saved.link} onFocus={(event) => event.target.select()} /></label>
        <button className="secondary" onClick={() => navigator.clipboard.writeText(saved.link!).then(() => setCopied(true)).catch(() => setCopied(false))}>{copied ? t("কপি হয়েছে", "Copied") : t("লিংক কপি করুন", "Copy link")}</button>
      </>}
      {interest && <p>{t("আগ্রহ পাঠানো হয়েছে। অর্ডার নিশ্চিত হয়নি।", "Enquiry sent. No order has been confirmed.")}</p>}
    </section>}
    {privateRecord && <section className="dashboard-card my-4 grid max-w-xl gap-3">
      <h2>#{privateRecord.record.id} · {privateRecord.record.crop}</h2>
      <p>{privateRecord.record.area}</p><p className="whitespace-pre-wrap break-words">{privateRecord.record.description}</p>
      {privateRecord.kind !== "crop" && <><h3>{privateRecord.kind === "advice" ? t("কর্মকর্তার উত্তর", "Officer replies") : t("বিক্রেতার উত্তর", "Seller reply")}</h3>
        {privateRecord.record.replies?.length ? privateRecord.record.replies.map((reply, index) => <p className="whitespace-pre-wrap break-words" key={index}>{reply}</p>) : <p>{t("এখনো উত্তর আসেনি।", "No reply yet.")}</p>}</>}
      {privateRecord.kind === "crop" && <><h3>{t("ক্রয়ের আগ্রহ", "Purchase enquiries")}</h3>
        {privateRecord.record.enquiries?.length ? privateRecord.record.enquiries.map((item) => <div className="grid gap-2" key={item.id}>
          <p className="whitespace-pre-wrap break-words">{item.quantity} · {item.message}</p>
          {item.reply ? <p className="whitespace-pre-wrap break-words">{t("উত্তর", "Reply")} · {item.reply}</p> :
            <form className="grid gap-2" onSubmit={(event) => reply(event, item.id)}>
              <label className="grid gap-1">{t("উত্তর", "Reply")}<textarea name="reply" className="account-input" required maxLength={2000} /></label>
              <button className="secondary" disabled={busy || demo}>{t("উত্তর পাঠান", "Send reply")}</button>
            </form>}
        </div>) : <p>{t("এখনো কোনো আগ্রহ আসেনি।", "No enquiries yet.")}</p>}</>}
    </section>}
    {((mode !== "follow" && !saved) || privateRecord?.kind === "crop") &&
      <form className="dashboard-card grid max-w-xl gap-4" onSubmit={submit} onChange={() => { if (mode === "crop" && preview) setPreview(undefined); }}>
        {mode === "advice" && <>{field("crop", t("ফসল", "Crop"))}{field("area", t("এলাকা", "Area"))}
          <label className="grid gap-1">{t("সমস্যা", "Problem")}<textarea required name="description" maxLength={4000} className="account-input" rows={4} /></label></>}
        {mode === "crop" && <>{field("crop", t("ফসলের নাম", "Crop name"))}{field("variety", t("জাত (ঐচ্ছিক)", "Variety (optional)"), "text", false)}
          {field("district", t("জেলা", "District"))}{field("upazila", t("উপজেলা", "Upazila"))}
          {field("quantity", t("পরিমাণ", "Quantity"), "number")}{field("unit", t("একক", "Unit"), "text", true, "kg")}</>}
        {(mode === "crop" || mode === "follow") && field("price", t("প্রতি এককের চাওয়া দাম (৳)", "Asking price per unit (BDT)"), "number", true, privateRecord?.record.price)}
        {mode === "follow" && <label className="grid gap-1">{t("অবস্থা", "Status")}<select className="account-input" name="status" defaultValue={privateRecord?.record.status}><option value="open">{t("প্রকাশিত", "Published")}</option><option value="closed">{t("বন্ধ", "Closed")}</option></select></label>}
        {interest && <>{field("quantity", t("প্রয়োজনীয় পরিমাণ", "Requested quantity"), "number")}
          <p>{t("এতে অর্ডার নিশ্চিত হবে না বা মজুত কমবে না।", "Sending an enquiry does not confirm an order or reduce stock.")}</p>
          <label className="grid gap-1">{mode === "equipment" ? t("বার্তা (ঐচ্ছিক)", "Message (optional)") : t("বার্তা", "Message")}<textarea required={mode === "crop-interest"} name="message" maxLength={1000} className="account-input" /></label></>}
        {mode === "requirement" && <>
          <p>{t("এই ব্রাউজারে সর্বশেষ প্রকাশিত তালিকা ব্যবহার হবে। অন্য তালিকার জন্য ব্যক্তিগত লিংক দিন।", "Your latest listing in this browser will be used. Paste a private link to use a different listing.")}</p>
          <label className="grid gap-1">{t("তালিকার ব্যক্তিগত লিংক", "Private listing link")}<input className="account-input w-full" name="private_link" maxLength={300} /></label>
          <label className="grid gap-1">{t("ব্যক্তিগত বার্তা", "Private message")}<textarea className="account-input" name="message" required maxLength={1000} /></label>
        </>}
        {mode !== "follow" && mode !== "requirement" && field("display_name", t("প্রদর্শনের নাম (ঐচ্ছিক)", "Display name (optional)"), "text", false)}
        {mode === "crop" && preview && <article className="service-tile" aria-label={t("তালিকার পূর্বরূপ", "Listing preview")}>
          <h2>{preview.crop} {preview.variety}</h2><p>{preview.district}, {preview.upazila} · {preview.display_name}</p>
          <p>{preview.quantity} {preview.unit} · ৳{preview.price} / {preview.unit}</p>
          <button type="button" className="secondary" onClick={() => setPreview(undefined)}>{t("পূর্বরূপ বন্ধ করুন", "Close preview")}</button>
        </article>}
        <button className="primary min-h-11" disabled={busy || demo}>
          {mode === "crop" ? preview ? t("ফসল প্রকাশ করুন", "Publish listing") : t("পূর্বরূপ দেখুন", "Preview listing")
            : interest ? t("আগ্রহ পাঠান", "Send enquiry") : t("জমা দিন", "Submit")}
        </button>
      </form>}
  </main>;
}

export default function GuestPage() {
  return <Suspense fallback={<p className="wrap">লোড হচ্ছে…</p>}><GuestForm /></Suspense>;
}
