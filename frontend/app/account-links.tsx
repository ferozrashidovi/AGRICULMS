"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api, type Account } from "./workspace-api";
import { useLanguage } from "./use-language";

export function AccountLinks() {
  const [account, setAccount] = useState<Account | null>(null);
  const [language] = useLanguage();
  useEffect(() => {
    let mounted = true;
    api<Account>("/me").then((user) => { if (mounted) setAccount(user); }).catch(() => {});
    return () => { mounted = false; };
  }, []);
  return account ? <Link href="/account">{language === "bn" ? "আমার ড্যাশবোর্ড" : "My dashboard"}</Link> : (
    <>
      <Link href="/account">{language === "bn" ? "লগইন" : "Sign in"}</Link>
      <Link href="/account?mode=register">{language === "bn" ? "নিবন্ধন" : "Register"}</Link>
    </>
  );
}
