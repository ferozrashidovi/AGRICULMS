"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, Bell, ClipboardList, ShieldCheck, Tags } from "lucide-react";
import { api, type Role } from "../workspace-api";

const names: Record<string,[string,string]> = {
  users:["ব্যবহারকারী","Users"], advisories:["উত্তরহীন প্রশ্ন","Unanswered questions"], products:["প্রকাশিত পণ্যের বিজ্ঞাপন","Published vendor ads"],
  orders:["অর্ডার","Orders"], crop_listings:["প্রকাশিত ফসল","Published crop listings"], enquiries:["ক্রয়ের আগ্রহ","Company enquiries"],
  buying_requirements:["কোম্পানির ক্রয়ের চাহিদা","Company buying requirements"],
  market_prices:["বাজারদর","Market prices"], pending:["অনুমোদন বাকি","Pending"], active:["সক্রিয়","Active"],
  suspended:["স্থগিত","Suspended"], rejected:["প্রত্যাখ্যাত","Rejected"], open:["খোলা","Open"],
  assigned:["দায়িত্ব দেওয়া হয়েছে","Assigned"], resolved:["সমাধান হয়েছে","Resolved"], closed:["বন্ধ","Closed"],
  placed:["অর্ডার এসেছে","Placed"], accepted:["গৃহীত","Accepted"], delivered:["সরবরাহ হয়েছে","Delivered"],
  cancelled:["বাতিল","Cancelled"], replied:["উত্তর দেওয়া হয়েছে","Replied"], "demo.switch":["রোল বদল","Role switch"],
  "demo.crop.published":["ডেমো ফসল প্রকাশ","Demo crop published"], "demo.product.published":["ডেমো পণ্য প্রকাশ","Demo product published"],
  "enquiry.created":["ক্রয়ের আগ্রহ পাঠানো","Enquiry sent"], "enquiry.replied":["ক্রয়ের আগ্রহের উত্তর","Enquiry replied"],
  "order.placed":["অর্ডার জমা","Order placed"], "advisory.replied":["পরামর্শের উত্তর","Advisory replied"],
};
const columns: Record<string,[string,string]> = {
  name:["নাম","Name"], role:["রোল","Role"], status:["অবস্থা","Status"], title:["বিষয়","Title"], crop:["ফসল","Crop"],
  area:["এলাকা","Area"], category:["ধরন","Category"], stock:["মজুত","Stock"], available:["প্রকাশিত","Published"],
  product_name:["পণ্য","Product"], quantity:["পরিমাণ","Quantity"], district:["জেলা","District"],
  listing_id:["তালিকা নম্বর","Listing number"], product:["পণ্য","Product"], market:["বাজার","Market"],
  price:["দাম","Price"], observed_on:["তারিখ","Date"], needed_on:["প্রয়োজনের তারিখ","Needed by"],
  review_status:["যাচাইয়ের অবস্থা","Review status"],
};
type CenterData = {
  counts: Record<string,number>; pending:number;
  records: {data: Array<{id:number} & Record<string,string|number|boolean|null>>; last_page:number};
  activity: Array<{id:number; action:string; record_id:number; owner_id:number; demo_role:Role; created_at:string}>;
};

export default function OwnerCenter({language, roles, switchRole, busy}: {
  language:"bn"|"en"; roles:Record<Role,[string,string]>; switchRole:(role:Role)=>void; busy:boolean;
}) {
  const [view,setView]=useState({resource:"users",status:"",page:1});
  const [data,setData]=useState<CenterData>();
  const [failed,setFailed]=useState(false);
  const [retry,setRetry]=useState(0);
  const [demo,setDemo]=useState(false);
  const [preparing,setPreparing]=useState(false);
  const t=(bn:string,en:string)=>language==="bn"?bn:en;
  const label=(value:string)=>names[value]?t(...names[value]):value;
  useEffect(()=>{
    const controller=new AbortController();
    api<CenterData>("/owner?" + new URLSearchParams({...view,demo:demo?"1":"0",page:String(view.page)}),"GET",undefined,undefined,{signal:controller.signal})
      .then(setData).catch(()=>{if(!controller.signal.aborted)setFailed(true);});
    return ()=>controller.abort();
  },[view,retry,demo]);
  function load(resource:string,status="",page=1) {setFailed(false);setData(undefined);setView({resource,status,page});}
  return <section className="mt-5 grid gap-4">
    <div className="admin-center-header flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-3"><ShieldCheck aria-hidden="true" />{t("প্রশাসন কেন্দ্র","Admin Center")}</h2>
      <Link href="/account?section=overview" className="secondary">{t("ড্যাশবোর্ডে ফিরুন","Back to dashboard")}</Link>
    </div>
    <div className="dashboard-card grid gap-3"><h3>{t("রোল দিয়ে পরীক্ষা করুন","Explore as role")}</h3>
      <div className="quick-actions">{(["farmer","officer","vendor","company"] as const).map(role=><button key={role} type="button" className="secondary" disabled={busy} onClick={()=>switchRole(role)}>{t(...roles[role])}</button>)}</div>
    </div>
    <nav className="quick-actions" aria-label={t("প্রশাসনের কাজ","Administration tools")}>
      <Link className="secondary gap-2" href="/account?section=users&status=pending"><ClipboardList size={17} aria-hidden="true" />{t("অনুমোদন পরিচালনা","Manage approvals")}</Link>
      <Link className="secondary gap-2" href="/account?section=prices"><Tags size={17} aria-hidden="true" />{t("বাজারদর পরিচালনা","Manage market prices")}</Link>
      <Link className="secondary gap-2" href="/account?section=activity"><Activity size={17} aria-hidden="true" />{t("কার্যক্রম ও রিপোর্ট","Activity and reports")}</Link>
      <Link className="secondary gap-2" href="/account?section=notices"><Bell size={17} aria-hidden="true" />{t("নোটিফিকেশন","Notifications")}</Link>
      <Link className="secondary" href="/account?section=system">{t("API, ডেটাবেস ও আবহাওয়া","API, database and weather")}</Link>
    </nav>
    <div className="quick-actions" aria-label={t("ডেটার ধরন","Data type")}>
      {([false,true] as const).map(value => <button className={demo===value?"primary !mt-0":"secondary"} aria-pressed={demo===value} key={String(value)}
        onClick={()=>{if(demo!==value){setDemo(value);load("users");}}}>{value?t("ডেমো","Demo"):t("বাস্তব","Live")}</button>)}
      <button className="secondary" disabled={preparing} onClick={async()=>{
        setPreparing(true);
        try { await api("/owner/prepare-demo","POST"); setDemo(true); load("users","pending"); setRetry(x=>x+1); }
        catch { setFailed(true); }
        finally {setPreparing(false);}
      }}>{t("ডেমো প্রস্তুত করুন","Prepare demo")}</button>
    </div>
    {failed ? <div role="alert"><p>{t("তথ্য লোড করা যায়নি।","Could not load records.")}</p><button className="secondary" onClick={()=>{setFailed(false);setRetry(x=>x+1);}}>{t("আবার চেষ্টা করুন","Retry")}</button></div>
    : !data ? <p role="status">{t("লোড হচ্ছে…","Loading…")}</p> : <>
      <div className="metric-grid">{Object.entries(data.counts).map(([key,count])=><button type="button" key={key} className="metric-tile text-left" aria-pressed={view.resource===key&&!view.status} onClick={()=>load(key)}><span>{label(key)}</span><strong>{count.toLocaleString(language)}</strong></button>)}
        <button className="metric-tile text-left" aria-pressed={view.status==="pending"} type="button" onClick={()=>load("users","pending")}><span>{label("pending")}</span><strong>{data.pending.toLocaleString(language)}</strong></button>
      </div>
      <div className="dashboard-card"><h3>{label(view.resource)}{view.status && " · "+label(view.status)}</h3>
        <ul className="recent-list">{data.records.data.map(row=><li className="break-words" key={row.id}><strong>#{row.id}</strong>{Object.entries(row).filter(([key,value])=>key!=="id"&&value!==null).map(([key,value])=><span key={key} className="ml-3 inline-block">{columns[key] ? t(...columns[key]) : key} · {typeof value==="boolean" ? value ? t("হ্যাঁ","Yes") : t("না","No") : roles[String(value) as Role] ? t(...roles[String(value) as Role]) : label(String(value))}</span>)}</li>)}</ul>
        {data.records.data.length===0&&<p>{t("কোনো রেকর্ড নেই।","No records.")}</p>}
        <div className="quick-actions">{view.page>1&&<button className="secondary" onClick={()=>load(view.resource,view.status,view.page-1)}>{t("আগের পৃষ্ঠা","Previous")}</button>}{view.page<data.records.last_page&&<button className="secondary" onClick={()=>load(view.resource,view.status,view.page+1)}>{t("পরের পৃষ্ঠা","Next")}</button>}</div>
      </div>
      <div className="dashboard-card"><h3>{t("সাম্প্রতিক ডেমো কার্যক্রম","Recent demo activity")}</h3>
        <ul className="recent-list">{data.activity.map(item=><li key={item.id}>{label(item.action)} · #{item.record_id} · {t("মালিক","Owner")} #{item.owner_id} · {t(...roles[item.demo_role])} · {new Date(item.created_at.replace(" ","T")+"Z").toLocaleString(language,{timeZone:"Asia/Dhaka"})}</li>)}</ul>
        {data.activity.length===0&&<p>{t("কোনো ডেমো কার্যক্রম নেই।","No demo activity.")}</p>}
      </div>
    </>}
  </section>;
}
