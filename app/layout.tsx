import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import "../components/creative.css";

export const metadata: Metadata = {
  title: "择港｜出海试卖工作台",
  description: "比较海外市场、核算试卖利润，并为选定市场制作广告。",
  icons: { icon: "/brand-placeholder.png" },
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
