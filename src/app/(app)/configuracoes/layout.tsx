import { Suspense, type ReactNode } from "react";
import { connection } from "next/server";
import { requireMember } from "@/lib/auth/require-member";
import { SettingsTabs, TabStrip } from "./settings-tabs";

// tab strip shared by all Settings screens, as in the reference
export default async function SettingsLayout({ children }: { children: ReactNode }) {
  await connection();
  const isOwner = (await requireMember()).role === "dono";
  return (
    // -m cancels the <main> padding: the strip takes the full width and sticks to the top on scroll, as in the reference
    <div className="-m-4 lg:-m-6">
      <div className="sticky top-0 z-10 border-b border-border/50 bg-background">
        <div className="mx-auto w-full max-w-5xl px-4 lg:px-8">
          {/* useSearchParams requires Suspense; the fallback is the same strip without an active tab */}
          <Suspense fallback={<TabStrip isOwner={isOwner} active={null} />}><SettingsTabs isOwner={isOwner} /></Suspense>
        </div>
      </div>
      {children}
    </div>
  );
}
