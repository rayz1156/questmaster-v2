export type PlatformOidc = {
  id: string;
  issuer: string;
  client_id: string;
  deployment_ids: string[];
  auth_login_url: string | null;
  jwks_url: string | null;
  status: string;
};

export type StateOidc = {
  state_hash: string;
  nonce_hash: string;
  platform_id: string;
  target_link_uri: string;
  deployment_id: string | null;
};

export type TuntutanLti = {
  sub: string;
  email?: string;
  name?: string;
  given_name?: string;
  family_name?: string;
  roles: string[];
  context?: Record<string, unknown>;
  resource_link?: Record<string, unknown>;
  custom?: Record<string, unknown>;
  endpoint?: Record<string, unknown>;
  namesroleservice?: Record<string, unknown>;
  deep_linking_settings?: Record<string, unknown>;
  target_link_uri: string;
};
