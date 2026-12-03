import brand from "@/lib/brand.json";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: `${brand.name}｜出海试卖工作台`,
  description: "梳理商品资料，比较海外需求、竞品到手价与每单利润，决定先去哪里试卖。",
  icons: { icon: brand.favicon, apple: brand.touchIcon },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
