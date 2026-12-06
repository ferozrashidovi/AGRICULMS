import { Suspense } from "react";
import AccountPortal from "./portal";

export default function AccountPage() {
  return <Suspense fallback={<main className="wrap py-10">লোড হচ্ছে…</main>}><AccountPortal /></Suspense>;
}
