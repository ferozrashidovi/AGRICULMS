"use client";

import Link from "next/link";
import { Activity, Bell, Boxes, ChevronRight, CircleCheck, ClipboardList, Clock3, Inbox, Mail, MessageSquare, Package, Plus, Search, ShieldCheck, ShoppingBag, Tags, Tractor, Users, Wheat, type LucideIcon } from "lucide-react";
import type { Role } from "../workspace-api";

type Action = [destination: string, bn: string, en: string, Icon: LucideIcon, metric?: string];
type Translate = (bn: string, en: string) => string;

const actions: Record<Role, Action[]> = {
  farmer: [
    ["advisories", "কৃষি পরামর্শ", "Advisory", MessageSquare],
    ["listings", "আমার ফসল", "My crop listings", Wheat],
    ["orders", "আমার অর্ডার", "My orders", ShoppingBag],
    ["products", "কৃষি উপকরণ", "Farm supplies", Package],
    ["buying-requirements", "কোম্পানির চাহিদা", "Buying requirements", ClipboardList],
    ["enquiries", "আমার ফসল কেনার অনুরোধ", "Purchase enquiries", Mail],
    ["product-enquiries", "পণ্য কেনার অনুরোধ", "Buying requests", Inbox],
  ],
  officer: [
    ["advisories&status=open", "নতুন প্রশ্ন", "New questions", Inbox, "open"],
    ["advisories&status=assigned", "আমার দায়িত্বে", "Assigned to me", Clock3, "assigned"],
    ["advisories&status=resolved", "উত্তর দেওয়া হয়েছে", "Answered", CircleCheck, "resolved"],
  ],
  vendor: [
    ["orders&status=placed", "আসা অর্ডার", "Incoming orders", ShoppingBag, "incoming"],
    ["products&status=low", "কম মজুত", "Low stock", Boxes, "low"],
    ["products&status=published", "প্রকাশিত পণ্য", "Published products", Tractor, "published"],
    ["product-enquiries", "আসা কেনার অনুরোধ", "Incoming buying requests", Inbox],
  ],
  company: [
    ["listings", "ফসল খুঁজুন", "Find crops", Search],
    ["buying-requirements#publish-requirement", "ক্রয়ের চাহিদা প্রকাশ", "Publish a buying requirement", Plus],
    ["buying-requirements#my-requirements", "আমার চাহিদা", "My requirements", ClipboardList],
    ["enquiries", "পাঠানো অনুরোধ", "Sent enquiries", Mail],
    ["enquiries&status=answered", "কৃষকের উত্তর", "Farmer replies", MessageSquare],
  ],
  admin: [
    ["users&status=pending", "অনুমোদনের অপেক্ষায়", "Pending approvals", Clock3, "pending"],
    ["users", "ব্যবহারকারী", "Users", Users],
    ["prices", "বাজারদর", "Market prices", Tags],
    ["activity", "প্ল্যাটফর্ম কার্যক্রম", "Platform activity", Activity],
    ["system", "সিস্টেমের অবস্থা", "System status", ShieldCheck],
  ],
};

export function DashboardActions({ role, owner, attention, t }: {
  role: Role; owner: boolean; attention?: Record<string, number>; t: Translate;
}) {
  const cards = owner ? [...actions[role], ["center", "অ্যাডমিন প্যানেল খুলুন", "Open Admin Panel", ShieldCheck] as Action] : actions[role];
  return <>
    {role === "farmer" && <div className="dashboard-quick-actions">
      <Link className="primary !mt-0 gap-2" href="/account?section=advisories&create=1"><Plus size={18} aria-hidden="true" />{t("নতুন পরামর্শ চাই", "Ask for advice")}</Link>
      <Link className="secondary gap-2" href="/account?section=listings&create=1"><Wheat size={18} aria-hidden="true" />{t("ফসল বিক্রির তালিকা দিন", "List a crop for sale")}</Link>
    </div>}
    {role === "vendor" && <div className="dashboard-quick-actions vendor-quick-actions">
      <Link className="primary !mt-0 gap-2" href="/account?section=products&create=1"><Plus size={18} aria-hidden="true" />{t("নতুন বিজ্ঞাপন দিন", "Create an advertisement")}</Link>
    </div>}
    <div className="dashboard-actions">
    {cards.map(([path, bn, en, Icon, metric]) => <Link className="dashboard-action" key={path} href={`/account?section=${path}`}>
      <span className="dashboard-action-icon"><Icon aria-hidden="true" /></span>
      <span>{t(bn, en)}</span>
      {metric && attention && <span className="dashboard-action-count">{new Intl.NumberFormat(t("bn-BD", "en")).format(attention[metric] ?? 0)}</span>}
      <ChevronRight className="dashboard-action-arrow" size={18} aria-hidden="true" />
    </Link>)}
    </div>
  </>;
}

export function NotificationBell({ unread, t }: { unread?: number; t: Translate }) {
  const name = t("নোটিফিকেশন", "Notifications");
  return <Link className="dashboard-bell" href="/account?section=notices" aria-label={unread ? `${name} · ${unread}` : name}>
    <Bell size={23} aria-hidden="true" />
    {Boolean(unread) && <span className="dashboard-bell-count" aria-hidden="true">{unread! > 99 ? "99+" : new Intl.NumberFormat(t("bn-BD", "en")).format(unread!)}</span>}
  </Link>;
}
