"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, ApiError, type Account } from "./workspace-api";
import { useLanguage } from "./use-language";

export function AccountLinks() {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  const [language] = useLanguage();
  useEffect(() => {
    let mounted = true;
    let check = 0;
    const refresh = () => {
      const request = ++check;
      api<Account>("/me").then((user) => {
        if (mounted && request === check) setAccount(user);
      }).catch((error) => {
        if (mounted && request === check) setAccount(error instanceof ApiError && error.status === 401 ? null : undefined);
      });
    };
    const changed = (event: StorageEvent) => { if (event.key === "agriculms-session-change") refresh(); };
    const restored = (event: PageTransitionEvent) => { if (event.persisted) refresh(); };
    refresh();
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", restored);
    return () => {
      mounted = false;
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", restored);
    };
  }, []);
  if (account === undefined) return <Link href="/account">{language === "bn" ? "অ্যাকাউন্ট" : "Account"}</Link>;
  if (account?.demo_mode) return <Link href="/account">{language === "bn" ? "ডেমো মোড" : "Demo mode"} · {{farmer: language === "bn" ? "কৃষক" : "Farmer", officer: language === "bn" ? "কৃষি কর্মকর্তা" : "Agricultural Officer", vendor: language === "bn" ? "বিক্রেতা" : "Vendor", company: language === "bn" ? "ক্রয়কারী প্রতিষ্ঠান" : "Buying Company", admin: language === "bn" ? "প্রশাসক" : "Administrator"}[account.role]}</Link>;
  return account ? <Link href="/account">{language === "bn" ? "আমার ড্যাশবোর্ড" : "My dashboard"}</Link> : (
    <>
      <Link href="/account">{language === "bn" ? "লগইন" : "Sign in"}</Link>
      <Link href="/account?mode=register">{language === "bn" ? "নিবন্ধন" : "Register"}</Link>
    </>
  );
}
