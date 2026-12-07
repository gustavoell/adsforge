import { admin } from "@/lib/supabase/admin";
import { handleAlertOptions, handleCloneAlert } from "./handler";

export function OPTIONS() {
  return handleAlertOptions();
}

export async function POST(request: Request) {
  return handleCloneAlert(request, async ({ token, host, url, kind }) => {
    const { data, error } = await admin().rpc("record_clone_event", {
      p_token: token,
      p_host: host,
      p_url: url,
      p_kind: kind,
    });
    if (error) throw new Error(error.message);
    return Boolean(data);
  });
}
