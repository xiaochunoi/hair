"use client";

import { GenerationProvider } from "@/app/generation/GenerationProvider";

export default function AppChrome({ children }: Readonly<{ children: React.ReactNode }>) {
  return <GenerationProvider>{children}</GenerationProvider>;
}
