"use client";

import { useCallback, useEffect, useState, type FormEvent, type KeyboardEvent } from "react";
import Link from "next/link";
import { ChevronDown, Sprout, UserRound } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { api, ApiError, type Account, type Role } from "../workspace-api";
import Dashboard from "./dashboard";
import { NotificationBell } from "./dashboard-overview";
import OwnerCenter from "./owner-center";
import MembershipControls from "./membership-controls";
import { useLanguage } from "../use-language";

const roles: Record<Role, [string, string]> = {
  farmer: ["কৃষক", "Farmer"], officer: ["কৃষি কর্মকর্তা", "Agricultural Officer"],
  vendor: ["বিক্রেতা", "Vendor"], company: ["ক্রয়কারী প্রতিষ্ঠান", "Buying Company"],
  admin: ["প্রশাসক", "Administrator"],
};

const dashboardTitles: Record<Role, [string, string]> = {
  farmer: ["আমার ড্যাশবোর্ড", "My dashboard"],
  officer: ["কৃষি কর্মকর্তার ড্যাশবোর্ড", "Agricultural Officer dashboard"],
  vendor: ["বিক্রেতার ড্যাশবোর্ড", "Vendor dashboard"],
  company: ["ক্রয়কারী প্রতিষ্ঠানের ড্যাশবোর্ড", "Buying Company dashboard"],
  admin: ["প্রশাসকের ড্যাশবোর্ড", "Administrator dashboard"],
};

function announceSession() {
  localStorage.setItem("agriculms-session-change", String(Date.now()));
}

function closeMenuOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== "Escape" || !event.currentTarget.open) return;
  event.currentTarget.open = false;
  event.currentTarget.querySelector("summary")?.focus();
}

export default function AccountPortal() {
  const params = useSearchParams();
  const mode = params.get("mode");
  const section = params.get("section") ?? "overview";
  const record = params.get("record");
  const status = params.get("status") ?? "";
  const create = params.get("create") === "1";
  const intent = params.get("intent");
  const intendedRole = intent === "enquiry" ? "company" : section === "products" && create ? "vendor"
    : (section === "listings" && create) || intent === "order" ? "farmer" : null;
  const register = mode === "register";
  const center = section === "center";
  const alternateMode = new URLSearchParams(params.toString());
  if (register) alternateMode.delete("mode");
  else alternateMode.set("mode", "register");
  const [language, setLanguage] = useLanguage();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const [sessionUnavailable, setSessionUnavailable] = useState(false);
  const [demoRole, setDemoRole] = useState<Role>("farmer");
  const [noticeCount, setNoticeCount] = useState<{ accountId: number; unread: number }>();
  const [preferredUnavailable, setPreferredUnavailable] = useState(false);
  const needsRole = intendedRole && (account?.role !== intendedRole ||
    (account.demo_mode && intent === "enquiry" && params.get("source") === "public"));
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const refreshNotices = useCallback(() => {
    if (!account || account.status !== "active") return;
    api<{ unread: number }>("/notices?status=unread").then((data) => setNoticeCount({ accountId: account.id, unread: data.unread })).catch(() => {});
  }, [account]);

  useEffect(() => {
    refreshNotices();
    const updateWhileVisible = () => {
      if (document.visibilityState === "visible") refreshNotices();
    };
    const interval = account?.status === "active" ? window.setInterval(updateWhileVisible, 10_000) : undefined;
    window.addEventListener("focus", refreshNotices);
    document.addEventListener("visibilitychange", updateWhileVisible);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", refreshNotices);
      document.removeEventListener("visibilitychange", updateWhileVisible);
    };
  }, [account?.status, refreshNotices, section, record]);
  const onExpired = useCallback(() => {
    setAccount(null);
    setError(new ApiError(401, "Session expired"));
  }, [setAccount, setError]);

  useEffect(() => {
    let mounted = true;
    api<Account>("/me")
      .then((user) => { if (mounted) setAccount(user); })
      .catch((failure) => {
        if (mounted && (!(failure instanceof ApiError) || failure.status !== 401)) {
          setError(failure);
          setSessionUnavailable(true);
        }
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const changed = (event: StorageEvent) => { if (event.key === "agriculms-session-change") window.location.reload(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) window.location.reload(); };
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restored);
    return () => { window.removeEventListener("storage", changed); window.removeEventListener("pageshow", restored); };
  }, []);

  async function enterDemo(role: Role) {
    setBusy(true);
    setError(null);
    try {
      await api("/demo/role", "POST", { role });
      announceSession();
      window.location.replace("/account?section=overview");
    } catch (failure) {
      setError(failure);
      setBusy(false);
    }
  }

  async function switchRole(role: Role, stay = false) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{listing_id:number} | undefined>("/owner/role", "POST", {
        role, ...(stay && role === "company" && record && /^\d+$/.test(record) ? {listing_id:Number(record)} : {}),
      });
      announceSession();
      const destination = result?.listing_id ? `/account?section=listings&record=${result.listing_id}&intent=enquiry` : window.location.href;
      window.location.replace(stay ? destination : role === "admin" ? "/account?section=center" : "/account?section=overview");
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired();
      else setError(failure);
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    setError(null);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const user = await api<Account>(account ? "/profile" : register ? "/register" : "/login", account ? "PATCH" : "POST", { ...values, locale: language, remember: values.remember === "on" });
      if (!account) announceSession();
      setAccount(user);
      setSaved(Boolean(account));
      setPreferredUnavailable(Boolean(values.preferred_role && values.preferred_role !== user.role));
    } catch (failure) {
      if (failure instanceof ApiError && account && failure.status === 401) onExpired();
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setError(null);
    try {
      await api("/logout", "POST");
      announceSession();
      setAccount(null);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) setAccount(null);
      else setError(failure);
    } finally {
      setBusy(false);
    }
  }

  function field(name: string, label: string, type = "text", value?: string) {
    return (
      <label className="grid gap-1">
        {label}
        <input className="account-input" required name={name} type={type} defaultValue={value}
          autoComplete={name === "password" ? register ? "new-password" : "current-password" : name} />
        {error instanceof ApiError && error.fields[name]?.map((message) => <small className="text-red-800" key={message}>{message}</small>)}
      </label>
    );
  }

  const overview = section === "overview" && account?.status === "active";
  const demoControl = account?.demo_mode && <details className="dashboard-popover" onKeyDown={closeMenuOnEscape}>
    <summary className="dashboard-control" aria-label={t("ডেমো রোল বদলান", "Change demo role")}>
      <span>{t("ডেমো মোড", "Demo mode")} · {t(...roles[account.role])}</span><ChevronDown size={17} aria-hidden="true" />
    </summary>
    <div className="dashboard-popover-body">
      {(["farmer", "officer", "vendor", "company"] as const).map((role) => <button key={role} type="button" disabled={busy || role === account.role}
        onClick={() => account.teacher_demo ? enterDemo(role) : switchRole(role)}>{t(...roles[role])}</button>)}
      {account.owner_access && <button type="button" disabled={busy} onClick={() => switchRole("admin")}>{t("প্রশাসনে ফিরুন", "Return to administration")}</button>}
    </div>
  </details>;

  return (
    <main className="dashboard-page min-h-screen" lang={language}>
      <header className="dashboard-topbar">
        <div className="wrap dashboard-topbar-inner">
        <Link className="brand" href="/"><span className="brand-icon"><Sprout size={22} aria-hidden="true" /></span><span lang="en">AGRICULMS</span></Link>
        <div className="dashboard-header-controls">
          <select className="account-input" aria-label={t("ভাষা", "Language")} value={language} onChange={(event) => {
            const value = event.target.value === "en" ? "en" : "bn";
            setLanguage(value);
            setError(null);
          }}><option value="bn">বাংলা</option><option value="en">English</option></select>
          {account?.status === "active" && <NotificationBell unread={noticeCount?.accountId === account.id ? noticeCount.unread : undefined} t={t} />}
          {account && <details className="dashboard-popover dashboard-profile" onKeyDown={closeMenuOnEscape}>
            <summary className="dashboard-control" aria-label={t("প্রোফাইল মেনু", "Profile menu")}><UserRound size={20} aria-hidden="true" /><span>{account.name}</span><ChevronDown size={16} aria-hidden="true" /></summary>
            <div className="dashboard-popover-body">
              <Link href="/account?section=profile" onClick={(event) => event.currentTarget.closest("details")?.removeAttribute("open")}>{t("আমার প্রোফাইল", "My profile")}</Link>
              <button type="button" disabled={busy} onClick={logout}>{t("লগআউট", "Sign out")}</button>
            </div>
          </details>}
        </div>
        </div>
      </header>
      <div className="wrap dashboard-content">
      {overview && <section className="dashboard-hero">
        <h1 data-dashboard-heading>{t(...dashboardTitles[account.role])}</h1>
        {demoControl || <span className="status-pill">{t(...roles[account.role])} · {t("সক্রিয়", "Active")}</span>}
      </section>}
      {!overview && demoControl && <div className="mb-4">{demoControl}</div>}
      <section className={account ? section === "profile" ? "dashboard-card max-w-xl" : "" : "card max-w-xl"}>
        {!account || section === "profile" || account.status !== "active" ? <h2>{account ? section === "profile" ? t("প্রোফাইল", "Profile") : t(...dashboardTitles[account.role]) : register ? t("নিবন্ধন", "Registration") : t("নিজের অ্যাকাউন্টে প্রবেশ", "Sign in to your account")}</h2> : null}
        {loading ? <p role="status">{t("লোড হচ্ছে…", "Loading…")}</p> : <>
          {error != null && <p role="alert" className="!text-red-800">
            {error instanceof ApiError
              ? (error.status === 401 ? t("সেশন শেষ হয়েছে। আবার লগইন করুন।", "Your session expired. Sign in again.") : error.message)
              : t("সার্ভারে সংযোগ করা যাচ্ছে না।", "Could not connect to the server.")}
          </p>}
          {account && account.status !== "active" && <p className="status-pill" data-tone={account.status === "pending" ? "pending" : "danger"}>{t(...roles[account.role])} · {account.status === "pending" ? t("অনুমোদনের অপেক্ষায়", "Awaiting approval") : account.status === "rejected" ? t("আবেদন প্রত্যাখ্যাত", "Application rejected") : t("স্থগিত", "Suspended")}</p>}
          {saved && <p role="status">{t("প্রোফাইল সংরক্ষিত হয়েছে।", "Profile saved.")}</p>}
          {sessionUnavailable && <button className="secondary" onClick={() => window.location.reload()}>{t("আবার চেষ্টা করুন", "Retry connection")}</button>}
          {(!account || section === "profile") && !sessionUnavailable && <form key={account ? account.id : String(register)} onSubmit={submit} className="mt-4 grid w-full gap-3">
            {(register || account) && field("name", t("নাম", "Name"), "text", account?.name)}
            {!account && field("email", t("ইমেইল", "Email"), "email")}
            {account && <p>{account.email}</p>}
            {!account && field("password", t("পাসওয়ার্ড", "Password"), "password")}
            {!account && !register && <label className="flex items-center gap-2"><input name="remember" type="checkbox" />{t("আমাকে মনে রাখুন", "Remember me")}</label>}
            {!account && !register && !center && <label className="grid gap-1">{t("পছন্দের রোল (ঐচ্ছিক)", "Preferred role (optional)")}
              <select className="account-input" name="preferred_role" defaultValue="">
                <option value="">{t("আমার বর্তমান রোল", "My current role")}</option>
                {(["farmer", "officer", "vendor", "company"] as const).map((role) => <option key={role} value={role}>{t(...roles[role])}</option>)}
              </select>
            </label>}
            {register && !account && <label className="grid gap-1">
              {t("অ্যাকাউন্টের ধরন", "Account type")}
              <select className="account-input" name="role" defaultValue={intendedRole ?? "farmer"}>
                {(["farmer", "officer", "vendor", "company"] as const).map((role) => <option key={role} value={role}>{t(...roles[role])}</option>)}
              </select>
            </label>}
            <button className="primary !mt-1 justify-center" disabled={busy || (!!account && account.status === "suspended")}>
              {busy ? t("অপেক্ষা করুন…", "Please wait…") : account ? t("প্রোফাইল সংরক্ষণ করুন", "Save profile") : register ? t("অ্যাকাউন্ট তৈরি করুন", "Create account") : t("লগইন করুন", "Sign in")}
            </button>
          </form>}
          {!account && !center && !sessionUnavailable && <Link className="card-link" href={alternateMode.size ? `/account?${alternateMode}` : "/account"}>
              {register ? t("আগেই অ্যাকাউন্ট আছে? লগইন করুন", "Already have an account? Sign in") : t("নতুন অ্যাকাউন্ট খুলুন", "Create an account")}
            </Link>}
        </>}
      </section>
      {account && preferredUnavailable && <p className="dashboard-card mt-4" role="status">{t("পছন্দের রোলটি এখন ব্যবহার করা যায় না। আপনার অনুমোদিত রোলে প্রবেশ করেছেন।", "The requested role is unavailable. You are signed in with an approved role.")}</p>}
      {!loading && !account && !register && !center && !sessionUnavailable && <section className="dashboard-card mt-4 grid max-w-xl gap-3">
        <h2>{t("ডেমো দেখুন", "Try the demo")}</h2>
        <label className="grid gap-1">{t("ডেমো রোল", "Demo role")}<select className="account-input" value={demoRole} onChange={(event) => setDemoRole(event.target.value as Role)}>
          {(["farmer", "officer", "vendor", "company"] as const).map((role) => <option key={role} value={role}>{t(...roles[role])}</option>)}
        </select></label>
        <button className="primary min-h-11" disabled={busy} onClick={() => enterDemo(demoRole)}>{t("ডেমো চালু করুন", "Start demo")}</button>
      </section>}
      {account?.status === "pending" && <p className="mt-4 dashboard-card" role="status">{account.role === "vendor"
        ? t("প্রশাসক আপনার বিক্রেতা অ্যাকাউন্ট অনুমোদন করলে পণ্য প্রকাশ করতে পারবেন। অনুমোদনের পর এই পেজে ফিরুন।", "You can publish products once an administrator approves your vendor account. Return to this page after approval.")
        : t("প্রশাসকের অনুমোদনের পর আপনার কাজের পেজে ফিরুন।", "Return to your work page after an administrator approves your account.")}</p>}
      {account?.status === "active" && intendedRole && needsRole && <div className="mt-4 dashboard-card" role="status">
        <p>{t("এই কাজের জন্য যে অ্যাকাউন্ট প্রয়োজন", "Account type required for this action")} · {t(...roles[intendedRole])}</p>
        {account.owner_access && <button className="secondary mt-2" disabled={busy} onClick={() => switchRole(intendedRole, true)}>{t(...roles[intendedRole])} · {t("ডেমো মোডে খুলুন", "Open in demo mode")}</button>}
      </div>}
      {account && center && !account.owner_access && <p role="status" className="mt-4 dashboard-card">{t("প্রশাসন কেন্দ্র শুধু অনুমোদিত মালিকের জন্য।", "The Admin Center is available to the authorized owner.")}</p>}
      {account?.status === "active" && center && account.owner_access && !account.demo_mode && <OwnerCenter language={language} roles={roles} switchRole={switchRole} busy={busy} />}
      {account?.status === "active" && section === "profile" && !account.demo_mode && account.role !== "admin" &&
        <MembershipControls key={account.id} account={account} language={language} labels={roles} announce={announceSession} />}
      {account?.status === "active" && !center && !needsRole && <Dashboard key={account.id + ":" + section + ":" + record + ":" + status + ":" + create + ":" + intent} account={account} language={language} section={section} record={record} initialStatus={status} startNew={create} intent={intent} onExpired={onExpired} onNoticeChange={refreshNotices} />}
      </div>
    </main>
  );
}
