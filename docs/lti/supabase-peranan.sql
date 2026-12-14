\getenv kata_laluan POSTGRES_PASSWORD

ALTER ROLE authenticator PASSWORD :'kata_laluan';
ALTER ROLE supabase_admin PASSWORD :'kata_laluan';
ALTER ROLE supabase_auth_admin PASSWORD :'kata_laluan';
ALTER ROLE supabase_storage_admin PASSWORD :'kata_laluan';

CREATE SCHEMA IF NOT EXISTS _realtime;
ALTER SCHEMA _realtime OWNER TO supabase_admin;
