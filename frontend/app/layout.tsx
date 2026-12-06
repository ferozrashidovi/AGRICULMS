import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AGRICULMS | বাংলাদেশের কৃষকের জন্য",
  description: "কৃষি পরামর্শ, আবহাওয়া ও বাজারদর, কৃষি উপকরণ এবং ফসলের বাজারের পরিচিতি।",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="bn"><body>{children}</body></html>;
}
