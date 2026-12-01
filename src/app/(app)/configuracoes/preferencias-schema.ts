import { z } from "zod";
import { fusoValido } from "./fusos";

// moedas da lista da referência (o banco aceita só estas)
export const MOEDAS = [
  { id: "BRL", nome: "BRL - Real Brasileiro" },
  { id: "EUR", nome: "EUR - Euro" },
  { id: "USD", nome: "USD - US Dollar" },
] as const;
export type Moeda = (typeof MOEDAS)[number]["id"];

// cada cartão salva só o seu campo; ausente = não mexe, null = limpa
export const preferenciasSchema = z.strictObject({
  currency: z.enum(["BRL", "EUR", "USD"]).nullable().optional(),
  timezone: z.string().refine(fusoValido, "Fuso horário inválido").nullable().optional(),
  catalogImageId: z.uuid().nullable().optional(),
}).refine((p) => Object.keys(p).length > 0, "Nada para salvar");
export type Preferencias = z.input<typeof preferenciasSchema>;
