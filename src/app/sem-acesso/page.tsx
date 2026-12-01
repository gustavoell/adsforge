import type { Metadata } from "next";
import { cn } from "@/lib/utils";
import { IconLock } from "../(auth)/icones";
import { Moldura, cabecalho, cartao, descricao, quadrado, titulo } from "../(auth)/moldura";
import { Sair } from "./sair";

export const metadata: Metadata = { title: "Sem acesso" };

// mesmo cartão de aviso da referência (como o "Link expirado"): cadeado vermelho, título, descrição e botão principal
export default function SemAcessoPage() {
  return (
    <Moldura listras={false}>
      <div className={cartao}>
        <div className={cn(cabecalho, "text-center")}>
          <div className={cn(quadrado, "bg-destructive/10")}><IconLock className="size-8 text-destructive" /></div>
          <div className={titulo}>Sem acesso</div>
          <div className={descricao}>Sua conta ainda não tem acesso. Peça ao dono para te convidar.</div>
        </div>
        <div className="flex flex-col space-y-3 px-6 pt-6"><Sair /></div>
      </div>
    </Moldura>
  );
}
