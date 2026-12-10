"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { localDate, localNumber, usePublicResource, type Language, type Page } from "./farm-data";
import { CatalogPagination } from "./public-catalog";
import { api, submissionId } from "./workspace-api";

type Requirement = { id: number; crop: string; district: string; unit: string; quantity: string; needed_on: string; company?: string };
type Reply = { id: number; crop: string; quantity: string; unit: string; price: string; message: string };

function RequirementSummary({ item, language }: { item: Requirement; language: Language }) {
  return <><h3>{item.crop}</h3><p>{item.company && `${item.company} · `}{item.district}</p>
    <p>{localNumber(item.quantity, language)} {item.unit} · <time dateTime={item.needed_on}>{localDate(item.needed_on, language)}</time></p></>;
}

export function PublicRequirements({ language }: { language: Language }) {
  const [page, setPage] = useState(1);
  const { data, error, loading, retry } = usePublicResource<Page<Requirement>>(`/public/buying-requirements?page=${page}`);
  return <>
    {loading && <p role="status">{language === "bn" ? "লোড হচ্ছে…" : "Loading…"}</p>}
    {error != null && <button className="secondary" onClick={retry}>{language === "bn" ? "আবার চেষ্টা করুন" : "Retry"}</button>}
    {data && <>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{data.data.map((item) => <li className="service-tile break-words" key={item.id}>
        <RequirementSummary item={item} language={language} />
        <Link className="card-link" href={`/guest?mode=requirement&requirement=${item.id}`}>{language === "bn" ? "নিজের তালিকা দিয়ে সাড়া দিন" : "Respond with a listing"}</Link>
      </li>)}</ul>
      {!data.data.length && <p>{language === "bn" ? "এখন কোনো চাহিদা প্রকাশিত নেই।" : "No current buying requirements."}</p>}
      <CatalogPagination page={page} last={data.last_page} onChange={setPage} language={language} />
    </>}
  </>;
}

export function RequirementWorkspace({ language, company, onExpired }: { language: Language; company: boolean; onExpired: () => void }) {
  const [items, setItems] = useState<Page<Requirement>>();
  const [listings, setListings] = useState<{ id: number; crop: string; status: string }[]>([]);
  const [replies, setReplies] = useState<{ id: number; data: Page<Reply> }>();
  const [revision, setRevision] = useState(0);
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<"saved" | "error">();
  const [busy, setBusy] = useState(false);
  const submission = useRef("");
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  useEffect(() => {
    const controller = new AbortController();
    api<Page<Requirement>>(`/buying-requirements?page=${page}`, "GET", undefined, undefined, { signal: controller.signal }).then(setItems)
      .catch((error) => { if (controller.signal.aborted) return; if (error.status === 401) onExpired(); else setStatus("error"); });
    if (!company) api<Page<{ id: number; crop: string; status: string }>>("/listings", "GET", undefined, undefined, { signal: controller.signal })
      .then((response) => setListings(response.data.filter((listing) => listing.status === "open"))).catch(() => {});
    return () => controller.abort();
  }, [company, onExpired, page, revision]);

  async function send(event: FormEvent<HTMLFormElement>, id?: number) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    setStatus(undefined);
    try {
      submission.current ||= submissionId();
      await api(id ? `/buying-requirements/${id}/responses` : "/buying-requirements", "POST",
        Object.fromEntries(new FormData(form)), submission.current);
      submission.current = "";
      form.reset();
      setStatus("saved");
      setRevision((last) => last + 1);
    } catch { setStatus("error"); }
    finally { setBusy(false); }
  }

  return <section className="grid gap-4">
    {status === "saved" && <p role="status">{t("সংরক্ষিত হয়েছে।", "Saved.")}</p>}
    {status === "error" && <p role="alert">{t("কাজটি সম্পন্ন হয়নি। তথ্য দেখে আবার চেষ্টা করুন।", "Could not complete the action. Check your details and retry.")}</p>}
    {company && <form id="publish-requirement" className="dashboard-card grid max-w-xl gap-3" onSubmit={send}>
      <h3>{t("ক্রয়ের চাহিদা প্রকাশ করুন", "Publish a buying requirement")}</h3>
      {[
        ["crop", t("ফসল", "Crop"), "text", 100], ["district", t("জেলা", "District"), "text", 80],
        ["unit", t("একক", "Unit"), "text", 30], ["quantity", t("পরিমাণ", "Quantity"), "number", 0],
        ["needed_on", t("প্রয়োজনের তারিখ", "Needed by"), "date", 0],
      ].map(([name, label, type, length]) => <label key={name} className="grid gap-1">{label}<input className="account-input" name={String(name)} type={String(type)} required
        {...(type === "number" ? { min: "0.01", max: "9999999999.99", step: "0.01" } : { maxLength: Number(length) || undefined })} /></label>)}
      <button disabled={busy} className="primary">{t("চাহিদা প্রকাশ করুন", "Publish requirement")}</button>
    </form>}
    <div id="my-requirements" className="grid gap-3">
    {company && <h3>{t("আমার চাহিদা", "My requirements")}</h3>}
    {items?.data.map((item) => <article className="dashboard-card grid gap-2 break-words" key={item.id}>
      <RequirementSummary item={item} language={language} />
      {company ? <>
        <button className="secondary justify-self-start" onClick={() => api<Page<Reply>>(`/buying-requirements/${item.id}/responses`)
          .then((data) => setReplies({ id: item.id, data })).catch(() => setStatus("error"))}>{t("কৃষকের উত্তর", "Farmer responses")}</button>
        {replies?.id === item.id && <ul className="grid gap-2">{replies.data.data.length ? replies.data.data.map((reply) =>
          <li key={reply.id}><strong>{reply.crop} · {reply.quantity} {reply.unit} · ৳{reply.price}</strong><p className="whitespace-pre-wrap">{reply.message}</p></li>)
          : <li>{t("এখনো কোনো উত্তর নেই।", "No responses yet.")}</li>}</ul>}
      </> : listings.length ? <form className="grid max-w-xl gap-3" onSubmit={(event) => send(event, item.id)}>
        <label className="grid gap-1">{t("আমার ফসলের তালিকা", "My crop listing")}<select name="listing_id" className="account-input">{listings.map((listing) => <option key={listing.id} value={listing.id}>{listing.crop} · #{listing.id}</option>)}</select></label>
        <label className="grid gap-1">{t("ব্যক্তিগত বার্তা", "Private message")}<textarea required name="message" className="account-input" maxLength={1000} /></label>
        <button className="secondary" disabled={busy}>{t("আমার তালিকা দিয়ে সাড়া দিন", "Respond with my listing")}</button>
      </form> : <p>{t("সাড়া দিতে আগে নিজের ফসলের একটি খোলা তালিকা দিন।", "Publish a crop listing to respond.")}</p>}
    </article>)}
    </div>
    {items && <CatalogPagination page={page} last={items.last_page} onChange={setPage} language={language} />}
  </section>;
}
