"use client";

import { usePathname } from "next/navigation";
import { GenerationProvider } from "@/app/generation/GenerationProvider";

export default function AppChrome({ children }: Readonly<{ children: React.ReactNode }>) {
  const pathname = usePathname();
  const isUploadPage = pathname === "/" || pathname === "/upload" || pathname === "/m";
  const hideFooter = isUploadPage || pathname === "/recharge";

  return (
    <GenerationProvider>
      {hideFooter ? (
        children
      ) : (
        <>
          {children}
          <footer className="footer shell">MVP 演示版：模拟支付 + 图片生成流程，可替换真实支付与图片供应商。</footer>
        </>
      )}
    </GenerationProvider>
  );
}
