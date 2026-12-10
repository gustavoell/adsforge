import { z } from "zod";
import { isValidTimezone } from "./timezones";

// currencies from the reference's list (the database only accepts these)
export const CURRENCIES = [
  { id: "BRL", nome: "BRL - Real Brasileiro" },
  { id: "EUR", nome: "EUR - Euro" },
  { id: "USD", nome: "USD - US Dollar" },
] as const;
export type Currency = (typeof CURRENCIES)[number]["id"];

// each card saves only its own field; absent = untouched, null = cleared
export const preferencesSchema = z.strictObject({
  currency: z.enum(["BRL", "EUR", "USD"]).nullable().optional(),
  timezone: z.string().refine(isValidTimezone, "Fuso horário inválido").nullable().optional(),
  catalogImageId: z.uuid().nullable().optional(),
}).refine((p) => Object.keys(p).length > 0, "Nada para salvar");
export type Preferences = z.input<typeof preferencesSchema>;
