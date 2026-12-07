"use client";

import { useEffect, useState } from "react";
import { api, type Account, type Role } from "../workspace-api";
import type { Language } from "../farm-data";

type Memberships = { verified: boolean; memberships: { role: Role; status: string }[] };

export default function MembershipControls({ account, language, labels, announce }: {
  account: Account; language: Language; labels: Record<Role, [string, string]>; announce: () => void;
}) {
  const [data, setData] = useState<Memberships>();
  const [role, setRole] = useState<Role>(account.role);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  useEffect(() => { api<Memberships>("/memberships").then(setData).catch(() => {}); }, []);
  if (!data) return null;
  const selected = data.memberships.find((entry) => entry.role === role);

  async function change() {
    setBusy(true);
    setFeedback("");
    try {
      if (!data?.verified) {
        await api("/memberships/verify", "POST");
        setFeedback(t("ইমেইলে নিশ্চিতকরণ লিংক পাঠানো হয়েছে।", "A verification link has been sent to your email."));
      } else if (selected?.status === "active") {
        await api("/memberships/switch", "POST", { role });
        announce();
        window.location.replace("/account?section=overview");
      } else {
        await api("/memberships", "POST", { role });
        setData(await api<Memberships>("/memberships"));
        setFeedback(t("আবেদন জমা হয়েছে। প্রশাসকের অনুমোদনের অপেক্ষায়।", "Application sent. Waiting for administrator approval."));
      }
    } catch {
      setFeedback(t("কাজটি করা যায়নি। কিছুক্ষণ পরে আবার চেষ্টা করুন।", "Could not complete the action. Try again later."));
    } finally {
      setBusy(false);
    }
  }

  return <section className="dashboard-card mt-4 grid gap-3">
    <h3>{t("আমার রোল", "My roles")}</h3>
    {!data.verified && <p>{t("আরেকটি রোলের জন্য আবেদন করতে ইমেইল নিশ্চিত করুন।", "Verify your email before applying for another role.")}</p>}
    {data.verified && <label className="grid gap-1">{t("রোল বাছুন", "Select a role")}
      <select className="account-input w-full max-w-sm" value={role} onChange={(event) => {setRole(event.target.value as Role); setFeedback("");}}>
        {(["farmer", "officer", "vendor", "company"] as const).map((value) => <option key={value} value={value}>{t(...labels[value])}</option>)}
      </select>
    </label>}
    {data.verified && selected?.status && selected.status !== "active" && <p>{selected.status === "pending"
      ? t("অনুমোদনের অপেক্ষায়", "Awaiting approval") : selected.status === "rejected" ? t("আবেদন প্রত্যাখ্যাত", "Application rejected") : t("স্থগিত", "Suspended")}</p>}
    <button className="secondary justify-self-start" type="button" onClick={change} disabled={busy || (data.verified && (role === account.role || Boolean(selected && selected.status !== "active")))}>
      {!data.verified ? t("নিশ্চিতকরণ লিংক পাঠান", "Send verification link")
        : selected?.status === "active" ? t("এই রোলে যান", "Switch to this role") : t("আবেদন করুন", "Apply for this role")}
    </button>
    {feedback && <p role="status">{feedback}</p>}
  </section>;
}
