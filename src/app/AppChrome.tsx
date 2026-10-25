"use client";

import { GenerationProvider } from "@/app/generation/GenerationProvider";
import SiteAnnouncementModal from "./SiteAnnouncementModal";

export default function AppChrome({ children }: Readonly<{ children: React.ReactNode }>) {
  return <GenerationProvider>{children}<SiteAnnouncementModal /></GenerationProvider>;
}
