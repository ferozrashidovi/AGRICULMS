"use client";

import { useEffect, useState } from "react";
import { api } from "../workspace-api";

type Period = { day: number; start: string; end: string };
type Schedule = { id: number; name: string; periods: Period[] };
const days = [["রবি","Sun"],["সোম","Mon"],["মঙ্গল","Tue"],["বুধ","Wed"],["বৃহস্পতি","Thu"],["শুক্র","Fri"],["শনি","Sat"]];

export default function ConsultationHours({ officer, t }: { officer?: number; t: (bn: string, en: string) => string }) {
  const [schedules, setSchedules] = useState<Schedule[]>();
  const [message, setMessage] = useState<"saved" | "error">();
  useEffect(() => { api<Schedule[]>("/consultation-hours").then(setSchedules).catch(() => setMessage("error")); }, []);
  const ordered = (periods: Period[]) => {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone:"Asia/Dhaka", weekday:"short", hour:"2-digit", minute:"2-digit", hourCycle:"h23" }).formatToParts();
    const day = days.findIndex((item) => item[1] === parts.find((part) => part.type === "weekday")?.value);
    const time = parts.filter((part) => ["hour","minute"].includes(part.type)).map((part) => part.value).join(":");
    const offset = (period: Period) => ((period.day - day + 7) % 7) || (period.end <= time ? 7 : 0);
    return [...periods].sort((a,b) => offset(a) - offset(b) || a.start.localeCompare(b.start));
  };
  return <section className="dashboard-card grid gap-3">
    <h3>{t("পরামর্শের সময়", "Consultation hours")} · Asia/Dhaka</h3>
    {officer && schedules && <form className="grid gap-2" onSubmit={async (event) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      const periods = days.flatMap((_, day) => values.has("enabled" + day) ? [{day,start:String(values.get("start"+day)),end:String(values.get("end"+day))}] : []);
      try { await api("/consultation-hours", "PUT", { periods }); setMessage("saved"); }
      catch { setMessage("error"); }
    }}>
      {days.map(([bn,en], day) => {
        const period = schedules.find((entry) => entry.id === officer)?.periods.find((entry) => entry.day === day);
        return <div className="flex flex-wrap items-center gap-2" key={day}>
          <label className="min-w-20"><input type="checkbox" name={"enabled"+day} defaultChecked={Boolean(period)} /> {t(bn,en)}</label>
          <input type="time" className="account-input" name={"start"+day} defaultValue={period?.start ?? "09:00"} aria-label={t(bn,en)+" "+t("শুরু","start")} />
          <input type="time" className="account-input" name={"end"+day} defaultValue={period?.end ?? "12:00"} aria-label={t(bn,en)+" "+t("শেষ","end")} />
        </div>;
      })}
      <button className="secondary justify-self-start">{t("সময় সংরক্ষণ করুন", "Save hours")}</button>
    </form>}
    {!officer && schedules && (schedules.some((entry) => entry.periods.length) ? <ul>{schedules.filter((entry) => entry.periods.length).map((entry) =>
      <li key={entry.id}><strong>{entry.name}</strong> · {ordered(entry.periods).map((period) => `${t(...days[period.day] as [string,string])} ${period.start}–${period.end}`).join(" · ")}</li>)}</ul>
      : <p>{t("এখনো কোনো কর্মকর্তা সময় নির্ধারণ করেননি।", "No officers have set consultation hours yet.")}</p>)}
    {message && <p role="status">{message === "saved" ? t("সময় সংরক্ষিত।", "Hours saved.")
      : t("সময় দেখা বা সংরক্ষণ করা যায়নি। শুরুর পরে শেষ সময় দিন।", "Could not load or save hours. End time must follow start time.")}</p>}
    {!officer && <button type="button" className="secondary justify-self-start opacity-70" disabled>{t("কল সুবিধা শীঘ্রই আসছে", "Call officer · Coming soon")}</button>}
  </section>;
}
