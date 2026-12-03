-- Aislamiento de datos por cliente a nivel de base de datos (Row Level Security).
-- La aplicación fija, por transacción, app.is_admin / app.client_ids (ver src/server/db/tenant.ts).
-- Sin contexto => cero filas (default-deny).

CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT coalesce(current_setting('app.is_admin', true), 'off') = 'on' $$;

CREATE OR REPLACE FUNCTION app_client_ids() RETURNS text[]
LANGUAGE sql STABLE AS $$
  SELECT string_to_array(coalesce(nullif(current_setting('app.client_ids', true), ''), ''), ',')
$$;

-- Tablas con columna "clientId" (obligatoria)
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'brands','kb_entries','kb_entry_events','projects','tasks','task_dependencies','task_events',
    'client_services','content_items','scripts','production_briefs','creative_assets','content_calendar',
    'approvals','social_accounts','ad_accounts','campaigns','campaign_metrics','social_metrics',
    'reports','invoices','contracts','user_client_access'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_admin() OR "clientId"::text = ANY (app_client_ids()))
      WITH CHECK (app_is_admin() OR "clientId"::text = ANY (app_client_ids()))$p$, t);
  END LOOP;

  -- Tablas con "clientId" opcional (nulo = global de la agencia: solo administradores)
  FOREACH t IN ARRAY ARRAY['activity_logs','transactions','integrations','automation_rules','automation_executions']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format($p$CREATE POLICY tenant_isolation ON %I
      USING (app_is_admin() OR ("clientId" IS NOT NULL AND "clientId"::text = ANY (app_client_ids())))
      WITH CHECK (app_is_admin() OR ("clientId" IS NOT NULL AND "clientId"::text = ANY (app_client_ids())))$p$, t);
  END LOOP;
END $$;

-- La tabla de clientes se filtra por su propia clave.
ALTER TABLE clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE clients FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON clients
  USING (app_is_admin() OR id::text = ANY (app_client_ids()))
  WITH CHECK (app_is_admin());

-- Permisos del rol de aplicación (sin DDL, sin BYPASSRLS).
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'focus_app') THEN
    GRANT USAGE ON SCHEMA public TO focus_app;
    GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO focus_app;
    GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO focus_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO focus_app;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO focus_app;
  END IF;
END $$;

-- Integridad adicional
ALTER TABLE tasks ADD CONSTRAINT tasks_dates_chk CHECK ("dueDate" IS NULL OR "startDate" IS NULL OR "dueDate" >= "startDate");
ALTER TABLE projects ADD CONSTRAINT projects_dates_chk CHECK ("dueDate" IS NULL OR "startDate" IS NULL OR "dueDate" >= "startDate");
ALTER TABLE task_dependencies ADD CONSTRAINT task_dep_self_chk CHECK ("taskId" <> "dependsOnId");
ALTER TABLE users ADD CONSTRAINT users_email_lower_chk CHECK (email = lower(email));
