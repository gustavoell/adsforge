import { cloneAlertSchema, MAX_ALERT_BODY_BYTES, type CloneAlertPayload } from "@/lib/protecao";

export type RecordCloneEventFn = (payload: CloneAlertPayload) => Promise<boolean>;

export const ALERT_CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
  "Cache-Control": "no-store",
};

export function handleAlertOptions(): Response {
  return new Response(null, { status: 204, headers: ALERT_CORS_HEADERS });
}

// Lê o corpo respeitando o limite de bytes mesmo em requisições chunked sem Content-Length.
async function readBodyBounded(request: Request, maxBytes: number): Promise<{ ok: true; text: string } | { ok: false; status: 400 | 413 }> {
  const contentLength = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    return { ok: false, status: 413 };
  }

  if (!request.body) {
    return { ok: true, text: "" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        return { ok: false, status: 413 };
      }
      chunks.push(value);
    }
  } catch {
    return { ok: false, status: 400 };
  }

  const merged = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, text: new TextDecoder("utf-8").decode(merged) };
}

export async function handleCloneAlert(request: Request, record: RecordCloneEventFn): Promise<Response> {
  const body = await readBodyBounded(request, MAX_ALERT_BODY_BYTES);
  if (!body.ok) {
    return Response.json(
      { error: body.status === 413 ? "Payload muito grande." : "Corpo inválido." },
      { status: body.status, headers: ALERT_CORS_HEADERS },
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(body.text);
  } catch {
    return Response.json({ error: "JSON inválido." }, { status: 400, headers: ALERT_CORS_HEADERS });
  }

  const parsed = cloneAlertSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return Response.json({ error: "Dados inválidos." }, { status: 400, headers: ALERT_CORS_HEADERS });
  }

  try {
    await record(parsed.data);
  } catch (e) {
    console.error("protecao/alerta:", e instanceof Error ? e.message : "erro ao registrar");
    return Response.json({ error: "Falha ao registrar alerta." }, { status: 500, headers: ALERT_CORS_HEADERS });
  }

  // 204 tanto para alerta registrado quanto para token inativo/inexistente (não permite enumeração de tokens)
  return new Response(null, { status: 204, headers: ALERT_CORS_HEADERS });
}
