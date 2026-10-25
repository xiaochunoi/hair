import type { Metadata } from "next";
import AppChrome from "./AppChrome";
import VisitorHeartbeat from "./VisitorHeartbeat";
import "./globals.css";

export const metadata: Metadata = {
  title: "个人形象提升",
  description: "上传两张照片，生成五张个人形象提升报告图"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        <VisitorHeartbeat />
        <AppChrome>{children}</AppChrome>
      </body>
    </html>
  );
}
