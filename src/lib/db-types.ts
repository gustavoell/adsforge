import type { Role } from "@/lib/auth/permissions";

export type Member = { user_id: string; name: string; role: Role };
export type MemberSettings = { user_id: string; currency: "BRL" | "EUR" | "USD" | null; timezone: string | null; catalog_image_id: string | null; updated_at: string };

export type ProxyProtocol = "http" | "https" | "socks4" | "socks5";
export type ProxyMode = "none" | "pool" | "custom";

export type ProxyRow = {
  id: string;
  name: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  has_auth: boolean;
  country: string | null;
  active: boolean;
  last_ip: string | null;
  last_country: string | null;
  last_latency_ms: number | null;
  last_checked_at: string | null;
  last_error: string | null;
  created_by: string | null;
  created_at: string;
};

export type ProxySettingsRow = {
  id: number;
  block_ip_leak: boolean;
  require_remote_dns: boolean;
  updated_at: string;
};

// without token_enc: it's what the UI (authenticated role) can read
export type Connection = {
  id: string;
  kind: "profile" | "system_user" | "app";
  name: string;
  fb_user_id: string | null;
  fb_business_id: string | null;
  token_expires_at: string | null;
  status: "ok" | "expired" | "error";
  last_error: string | null;
  last_sync_at: string | null;
  created_by: string | null;
  app_id?: string | null;
  permissions?: string[];
  proxy_mode?: ProxyMode;
  proxy_id?: string | null;
  custom_proxy_protocol?: ProxyProtocol | null;
  custom_proxy_country?: string | null;
  custom_proxy_has_auth?: boolean;
  block_ip_leak?: boolean;
};
export type ConnectionSecret = Connection & { token_enc: string; app_secret_enc: string | null };

export type ConnectionApp = {
  id: string;
  connection_id: string;
  label: string;
  app_id: string | null;
  is_default: boolean;
  active: boolean;
  status: "ok" | "expired" | "error";
  last_error: string | null;
  last_used_at: string | null;
  created_at: string;
};

export type ConnectionAppSecret = ConnectionApp & {
  app_secret_enc: string | null;
  token_enc: string;
};

export type BusinessRow = { id: string; connection_id: string; fb_business_id: string; name: string };

export type AdAccount = {
  id: string;
  connection_id: string | null;
  fb_account_id: string;
  name: string;
  nickname: string | null;
  currency: string | null;
  timezone: string | null;
  status: string | null;
  amount_spent: number | null; // currency minor units (cents), as Meta returns them
  balance: number | null; // same
  payment_state: string | null;
  ownership: "propria" | "cliente" | "indefinida";
  archived: boolean;
  last_sync_at: string | null;
  // migration 0016: today's/yesterday's spend (minor units), last "Verificar setup" and the BM that owns the account
  spend_today: number | null;
  spend_yesterday: number | null;
  spend_read_at: string | null;
  setup_status: "ok" | "atencao" | "indeterminado" | null;
  setup_checked_at: string | null;
  setup_pages: number | null;
  setup_pixels: number | null;
  fb_business_id: string | null;
  bm_created_at: string | null;
  // migration 0027: Tested/Warmed operational tracking of accounts
  tested_at?: string | null;
  tested_note?: string | null;
  warmed_at?: string | null;
  warmed_note?: string | null;
};

export type Page = {
  id: string;
  connection_id: string;
  fb_page_id: string;
  name: string;
  picture_url: string | null;
  ig_account_id: string | null;
  ig_username: string | null;
  can_advertise: boolean;
  category: string | null; // migration 0020
  blacklisted?: boolean; // migration 0026
  blacklisted_at?: string | null; // migration 0026
  ads_limit?: number | null; // migration 0028
  ads_running?: number | null; // migration 0028
  ads_volume_synced_at?: string | null; // migration 0028
};

export type PagePool = {
  id: string;
  name: string;
  description: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type PagePoolItem = {
  pool_id: string;
  page_id: string;
  position: number;
};

export type Pixel = { id: string; ad_account_id: string; fb_pixel_id: string; name: string };
export type MediaFolder = { id: string; parent_id: string | null; name: string };

export type Media = {
  id: string;
  folder_id: string | null;
  name: string;
  kind: "image" | "video";
  storage_path: string;
  size_bytes: number | null;
  width: number | null;
  height: number | null;
  mime_type: string | null;
  duration_sec: number | null;
  status: "processing" | "ready" | "error";
  error: string | null;
  thumbnail_media_id: string | null; // video thumbnail (0031): image from the library
};

export type MediaUpload = {
  media_id: string;
  ad_account_id: string;
  fb_hash: string | null;
  fb_video_id: string | null;
};

export type Preset = {
  id: string;
  kind: "campaign" | "naming" | "text" | "targeting";
  name: string;
  data: Record<string, unknown>;
  created_by: string | null;
  created_at?: string; // migration 0010
};

export type BulkJob = {
  id: string;
  name: string;
  config: Record<string, unknown>;
  status: "draft" | "publishing" | "queued" | "running" | "done" | "partial" | "failed" | "canceled";
  total: number;
  done: number;
  failed: number;
  created_by: string | null;
  created_at: string;
  deleted_at?: string | null; // trash (migration 0011)
  is_warmup_test?: boolean; // migration 0027: test/warmup job
};

export type BulkItem = {
  id: string;
  job_id: string;
  ad_account_id: string;
  level: "campaign" | "adset" | "ad";
  parent_id: string | null;
  seq: number;
  name: string;
  payload: Record<string, unknown>;
  status: "pending" | "running" | "done" | "failed" | "canceled";
  fb_id: string | null;
  error: string | null;
  attempts: number;
  next_attempt_at: string | null;
  started_at: string | null;
  claim_token: string | null; // owner of the current run (worker)
  error_kind: string | null; // error class (migration 0011)
  needs_check: boolean; // check at Meta by name before creating (uncertain write)
  // Meta error detail (migration 0012); optional: a database without the migration lacks the columns
  error_code?: number | null;
  error_subcode?: number | null;
  error_user_title?: string | null;
  error_user_msg?: string | null;
  error_raw?: string | null;
};

export type ActivityLog = {
  id: string;
  user_id: string | null;
  actor_name: string | null; // name saved at the time; remains when the member is removed
  action: string;
  target_type: string | null;
  target_id: string | null;
  result: "ok" | "erro";
  detail: Record<string, unknown> | null;
  created_at: string;
};
