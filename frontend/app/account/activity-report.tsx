"use client";

import { useState, type FormEvent } from "react";
import { api } from "../workspace-api";

type Report = { rows: { date: string; advisories: number; listings: number; orders: number }[];
  statuses: { status: string; total: number; value: string }[] };

export default function ActivityReport({ t }: { t: (bn: string, en: string) => string }) {
  const [report, setReport] = useState<Report>();
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [demo, setDemo] = useState(false);
  const columns = [t("তারিখ", "Date"), t("পরামর্শ", "Advisories"), t("নতুন ফসল তালিকা", "New crop listings"), t("অর্ডার", "Orders")];
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Dhaka" }).format(new Date());
  const orderCount = report?.statuses.reduce((sum, row) => sum + row.total, 0) ?? 0;
  const orderShare = (count: number) => orderCount ? (100 * count / orderCount).toFixed(1) : "0.0";
  async function load(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const isDemo = values.get("demo") === "1";
    setFailed(false);
    setBusy(true);
    try {
      setReport(await api<Report>("/admin/report?" + new URLSearchParams({ from:String(values.get("from")), to:String(values.get("to")), demo:isDemo ? "1" : "0" })));
      setDemo(isDemo);
    } catch { setFailed(true); }
    finally { setBusy(false); }
  }
  function download() {
    if (!report) return;
    const rows = [["Asia/Dhaka", demo ? "Demo" : "Live"], columns, ...report.rows.map((row) => [row.date,row.advisories,row.listings,row.orders]),
      [], ["Status","Order count","Order share (%)","Order value (BDT)"], ...report.statuses.map((row) => [row.status,row.total,orderShare(row.total),row.value])];
    const url = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((row) => row.join(",")).join("\r\n")], { type:"text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "agriculms-activity.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="dashboard-card grid gap-4">
    <h2>{t("কার্যক্রম প্রতিবেদন", "Activity report")}</h2>
    <form className="flex flex-wrap items-end gap-3" onSubmit={load}>
      <label className="grid gap-1">{t("শুরুর তারিখ", "From")}<input type="date" name="from" className="account-input" required defaultValue={today.slice(0,8)+"01"} /></label>
      <label className="grid gap-1">{t("শেষ তারিখ", "To")}<input type="date" name="to" className="account-input" required defaultValue={today} /></label>
      <label className="grid gap-1">{t("তথ্যের ধরন", "Activity type")}<select name="demo" className="account-input"><option value="0">{t("বাস্তব", "Live")}</option><option value="1">{t("ডেমো", "Demo")}</option></select></label>
      <button className="primary !mt-0" disabled={busy}>{t("প্রতিবেদন দেখুন", "View report")}</button>
    </form>
    {failed && <p role="alert">{t("প্রতিবেদন পাওয়া যায়নি। সর্বোচ্চ ৩৬৬ দিনের সময়সীমা দিন।", "Report unavailable. Choose a range of up to 366 days.")}</p>}
    {report && <>
      <p>{demo ? t("ডেমো কার্যক্রম", "Demo activity") : t("বাস্তব কার্যক্রম", "Live activity")} · Asia/Dhaka</p>
      <button className="secondary justify-self-start" onClick={download}>{t("CSV ডাউনলোড করুন", "Download CSV")}</button>
      <div className="metric-grid">{columns.slice(1).map((name,index)=><div className="metric-tile" key={name}>
        <span>{name}</span><strong>{report.rows.reduce((sum,row) => sum + [row.advisories,row.listings,row.orders][index],0).toLocaleString(t("bn-BD","en"))}</strong>
      </div>)}</div>
      <ul className="grid gap-2 sm:grid-cols-2">{report.statuses.map((item) => <li className="dashboard-record" key={item.status}>
        <strong className="capitalize">{({
          placed:t("জমা হয়েছে","Placed"), accepted:t("গৃহীত","Accepted"), processing:t("প্রস্তুত হচ্ছে","Processing"),
          delivered:t("সরবরাহ হয়েছে","Delivered"), cancelled:t("বাতিল","Cancelled"),
        } as Record<string,string>)[item.status] ?? item.status}</strong>
        <p>{item.total} · {orderShare(item.total)}% · ৳{item.value}</p>
        <progress className="w-full accent-green-700" aria-label={t("এই অবস্থায় থাকা অর্ডারের হার","Share of orders in this status")} max={100} value={Number(orderShare(item.total))} />
      </li>)}</ul>
      {!report.rows.some((row) => row.advisories || row.listings || row.orders) && <p>{t("এই সময়সীমায় কোনো কার্যক্রম নেই।", "No activity in this period.")}</p>}
      {report.rows.some((row) => row.advisories || row.listings || row.orders) && <div className="grid gap-2" aria-hidden="true">
        <h3>{t("শেষ ১৪ দিনের কার্যক্রম", "Last 14 days in range")}</h3>
        <div className="flex h-24 items-end gap-1">
          {report.rows.slice(-14).map((row) => <div className="flex h-full flex-1 items-end gap-0.5" key={row.date}>
            {[row.advisories,row.listings,row.orders].map((value,index) => <span key={index} title={row.date+" · "+columns[index+1]+" · "+value}
              className={["flex-1 bg-green-800","flex-1 bg-lime-500","flex-1 bg-amber-500"][index]}
              style={{height:`${100 * value / Math.max(1,...report.rows.slice(-14).flatMap((entry) => [entry.advisories,entry.listings,entry.orders]))}%`}} />)}
          </div>)}
        </div>
        <p className="text-sm">{t("গাঢ় সবুজ: পরামর্শ · হালকা সবুজ: ফসল তালিকা · হলুদ: অর্ডার", "Dark green: advisories · Light green: listings · Amber: orders")}</p>
      </div>}
      <div className="overflow-x-auto"><table className="w-full text-start">
        <caption className="sr-only">{t("দিনভিত্তিক কার্যক্রম", "Activity per day")}</caption>
        <thead><tr>{columns.map((name) => <th scope="col" key={name} className="p-2 text-start">{name}</th>)}</tr></thead>
        <tbody>{report.rows.map((row) => <tr key={row.date} className="border-t">
          <th scope="row" className="p-2 text-start">{row.date}</th><td className="p-2">{row.advisories}</td><td className="p-2">{row.listings}</td><td className="p-2">{row.orders}</td>
        </tr>)}</tbody>
      </table></div>
    </>}
  </section>;
}
