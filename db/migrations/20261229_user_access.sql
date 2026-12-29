-- Per-person access switches set on the Internal page: { "permissionKey": true | false }.
-- Empty means "whatever the role gives". Additive: older app versions ignore it.
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS access jsonb;
