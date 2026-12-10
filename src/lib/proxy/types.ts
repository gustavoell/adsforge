export type ProxyProtocol = "http" | "https" | "socks4" | "socks5";
export type ProxyMode = "none" | "pool" | "custom";

export type ProxyTarget = {
  id?: string;
  name?: string;
  protocol: ProxyProtocol;
  host: string;
  port: number;
  username?: string | null;
  password?: string | null;
  country?: string | null;
};

export type ProxySettings = {
  blockIpLeak: boolean;
  requireRemoteDns: boolean;
};

// Configuration passed to the Meta client: either it goes through the proxy (fail-closed) or it is explicitly blocked.
export type ProxyConfig =
  | { target: ProxyTarget; requireRemoteDns: boolean }
  | { blocked: string };

export type ProxySelectionInput = {
  mode: ProxyMode;
  proxyId?: string | null;
  blockIpLeak?: boolean;
  custom?: {
    protocol: ProxyProtocol;
    host: string;
    port: number;
    username?: string | null;
    password?: string | null;
    keepPassword?: boolean;
    country?: string | null;
  } | null;
};

export type ConnectionProxyColumns = {
  id?: string;
  proxy_mode?: ProxyMode | null;
  proxy_id?: string | null;
  custom_proxy_protocol?: ProxyProtocol | null;
  custom_proxy_host?: string | null;
  custom_proxy_port?: number | null;
  custom_proxy_username_enc?: string | null;
  custom_proxy_password_enc?: string | null;
  custom_proxy_has_auth?: boolean | null;
  custom_proxy_country?: string | null;
  block_ip_leak?: boolean | null;
};
