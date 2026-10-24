import type { Metadata } from "next";
import AppChrome from "./AppChrome";
import VisitorHeartbeat from "./VisitorHeartbeat";
import "./globals.css";

export const metadata: Metadata = {
  title: "AI 个人形象升级 5 图报告",
  description: "上传三张照片，生成五张个人形象升级报告图"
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
