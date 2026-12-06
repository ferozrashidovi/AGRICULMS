"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { api, ApiError, type Account, type Role } from "../workspace-api";
import Dashboard from "./dashboard";
import { useLanguage } from "../use-language";

const roles: Record<Role, [string, string]> = {
  farmer: ["কৃষক", "Farmer"], officer: ["কৃষি কর্মকর্তা", "Agricultural Officer"],
  vendor: ["বিক্রেতা", "Vendor"], company: ["ক্রয়কারী প্রতিষ্ঠান", "Buying Company"],
  admin: ["প্রশাসক", "Administrator"],
};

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
  const alternateMode = new URLSearchParams(params.toString());
  if (register) alternateMode.delete("mode");
  else alternateMode.set("mode", "register");
  const [language, setLanguage] = useLanguage();
  const [account, setAccount] = useState<Account | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [saved, setSaved] = useState(false);
  const t = (bn: string, en: string) => language === "bn" ? bn : en;
  const onExpired = useCallback(() => {
    setAccount(null);
    setError(new ApiError(401, "Session expired"));
  }, []);

  useEffect(() => {
    let mounted = true;
    api<Account>("/me")
      .then((user) => { if (mounted) setAccount(user); })
      .catch((failure) => {
        if (mounted && (!(failure instanceof ApiError) || failure.status !== 401)) setError(failure);
      })
      .finally(() => { if (mounted) setLoading(false); });
    return () => { mounted = false; };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    setError(null);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    try {
      const user = await api<Account>(account ? "/profile" : register ? "/register" : "/login", account ? "PATCH" : "POST", { ...values, locale: language });
      setAccount(user);
      setSaved(Boolean(account));
    } catch (failure) {
      if (failure instanceof ApiError && account && [401, 419].includes(failure.status)) setAccount(null);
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
      setAccount(null);
    } catch (failure) {
      if (failure instanceof ApiError && [401, 419].includes(failure.status)) setAccount(null);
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

  return (
    <main className="wrap min-h-screen py-8" lang={language}>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link className="brand" href="/"><span lang="en">AGRICULMS</span></Link>
        <label className="flex items-center gap-2">
          {t("ভাষা", "Language")}
          <select className="account-input" value={language} onChange={(event) => {
            const value = event.target.value === "en" ? "en" : "bn";
            setLanguage(value);
            setError(null);
          }}><option value="bn">বাংলা</option><option value="en">English</option></select>
        </label>
      </div>
      <section className={account ? "dashboard-card flex flex-wrap items-center justify-between gap-x-6 gap-y-2" : "card max-w-xl"}>
        <h2>{account ? t("আমার ড্যাশবোর্ড", "My dashboard") : register ? t("নিবন্ধন", "Registration") : t("লগইন", "Sign in")}</h2>
        {loading ? <p role="status">{t("লোড হচ্ছে…", "Loading…")}</p> : <>
          {error != null && <p role="alert" className="!text-red-800">
            {error instanceof ApiError
              ? ([401, 419].includes(error.status) ? t("সেশন শেষ হয়েছে। আবার লগইন করুন।", "Your session expired. Sign in again.") : error.message)
              : t("সার্ভারে সংযোগ করা যাচ্ছে না।", "Could not connect to the server.")}
          </p>}
          {account && <p className="status-pill" data-tone={account.status === "active" ? undefined : account.status === "pending" ? "pending" : "danger"}>{t(...roles[account.role])} · {account.status === "active" ? t("সক্রিয়", "Active") : account.status === "pending" ? t("অনুমোদনের অপেক্ষায়", "Awaiting approval") : account.status === "rejected" ? t("আবেদন প্রত্যাখ্যাত", "Application rejected") : t("স্থগিত", "Suspended")}</p>}
          {saved && <p role="status">{t("প্রোফাইল সংরক্ষিত হয়েছে।", "Profile saved.")}</p>}
          {(!account || section === "profile") && <form key={account ? account.id : String(register)} onSubmit={submit} className="mt-4 grid w-full gap-3">
            {(register || account) && field("name", t("নাম", "Name"), "text", account?.name)}
            {!account && field("email", t("ইমেইল", "Email"), "email")}
            {account && <p>{account.email}</p>}
            {!account && field("password", t("পাসওয়ার্ড", "Password"), "password")}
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
          {account ? <button className="card-link cursor-pointer" type="button" disabled={busy} onClick={logout}>{t("লগআউট", "Sign out")}</button> :
            <Link className="card-link" href={alternateMode.size ? `/account?${alternateMode}` : "/account"}>
              {register ? t("আগেই অ্যাকাউন্ট আছে? লগইন করুন", "Already have an account? Sign in") : t("নতুন অ্যাকাউন্ট খুলুন", "Create an account")}
            </Link>}
        </>}
      </section>
      {account?.status === "pending" && <p className="mt-4 dashboard-card" role="status">{account.role === "vendor"
        ? t("প্রশাসক আপনার বিক্রেতা অ্যাকাউন্ট অনুমোদন করলে পণ্য প্রকাশ করতে পারবেন। অনুমোদনের পর এই পেজে ফিরুন।", "You can publish products once an administrator approves your vendor account. Return to this page after approval.")
        : t("প্রশাসকের অনুমোদনের পর আপনার কাজের পেজে ফিরুন।", "Return to your work page after an administrator approves your account.")}</p>}
      {account?.status === "active" && intendedRole && account.role !== intendedRole && <p className="mt-4 dashboard-card" role="status">
        {t("এই কাজের জন্য যে অ্যাকাউন্ট প্রয়োজন", "Account type required for this action")} · {t(...roles[intendedRole])}</p>}
      {account?.status === "active" && <Dashboard key={section + ":" + record + ":" + status + ":" + create + ":" + intent} account={account} language={language} section={section} record={record} initialStatus={status} startNew={create} intent={intent} onExpired={onExpired} />}
    </main>
  );
}
