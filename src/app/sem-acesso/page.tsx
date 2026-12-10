import type { Metadata } from "next";
import { cn } from "@/lib/utils";
import { IconLock } from "../(auth)/icons";
import { AuthFrame, headerClass, cardClass, descriptionClass, iconBoxClass, titleClass } from "../(auth)/auth-frame";
import { SignOutButton } from "./sign-out-button";

export const metadata: Metadata = { title: "Sem acesso" };

// same notice card as the reference (like "Link expirado"): red padlock, title, description and primary button
export default function NoAccessPage() {
  return (
    <AuthFrame stripes={false}>
      <div className={cardClass}>
        <div className={cn(headerClass, "text-center")}>
          <div className={cn(iconBoxClass, "bg-destructive/10")}><IconLock className="size-8 text-destructive" /></div>
          <div className={titleClass}>Sem acesso</div>
          <div className={descriptionClass}>Sua conta ainda não tem acesso. Peça ao dono para te convidar.</div>
        </div>
        <div className="flex flex-col space-y-3 px-6 pt-6"><SignOutButton /></div>
      </div>
    </AuthFrame>
  );
}
