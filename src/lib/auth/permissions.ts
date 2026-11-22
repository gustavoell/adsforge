export type Role = "dono" | "gestor" | "visualizador";

export function canView(role: Role, accountId: string, allowed: Set<string>): boolean {
  return role === "dono" || allowed.has(accountId);
}

export function canAct(role: Role, accountId: string, allowed: Set<string>): boolean {
  return role === "dono" || (role === "gestor" && allowed.has(accountId));
}
