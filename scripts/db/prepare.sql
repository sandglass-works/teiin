-- DB の準備用接続で、対象の database に対して実行する。新規・旧 volume・再実行で共通。
\set ON_ERROR_STOP on
\getenv app_role TEIIN_APP_ROLE
\getenv migrate_role TEIIN_MIGRATE_ROLE
\getenv app_password TEIIN_APP_PASSWORD
\getenv migrate_password TEIIN_MIGRATE_PASSWORD

BEGIN;
SELECT pg_advisory_xact_lock(68);
SELECT format('CREATE ROLE %I LOGIN', name)
  FROM (VALUES (:'app_role'), (:'migrate_role')) AS roles(name)
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = name)
\gexec
ALTER ROLE :"app_role" NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'app_password';
ALTER ROLE :"migrate_role" NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS PASSWORD :'migrate_password';

REVOKE ALL ON DATABASE :"DBNAME" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"DBNAME" TO :"app_role", :"migrate_role";
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO :"app_role";
GRANT USAGE, CREATE ON SCHEMA public TO :"migrate_role";

-- 旧 API が作った表と Flyway の履歴だけを引き継ぐ。共有クラスタ全体の所有権は動かさない。
SELECT format('ALTER TABLE public.%I OWNER TO %I', tablename, :'migrate_role')
  FROM pg_tables
 WHERE schemaname = 'public' AND tableowner = current_user
   AND tablename IN ('event', 'entry', 'flyway_schema_history')
\gexec
COMMIT;
