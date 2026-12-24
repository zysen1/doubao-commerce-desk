BEGIN;
CREATE TABLE merchant_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id text NOT NULL,
  account_scope text NOT NULL UNIQUE CHECK (length(account_scope) = 43),
  revision integer NOT NULL CHECK (revision >= 1),
  saved_ms bigint NOT NULL,
  payload text NOT NULL CHECK (length(payload) BETWEEN 1 AND 32000),
  _created_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _created_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  ),
  _updated_at TIMESTAMP(3) WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
  _updated_by user_profile DEFAULT (
    CASE
      WHEN current_setting('app.user_id', TRUE) = '' THEN NULL
      ELSE concat('(', current_setting('app.user_id', TRUE), ')')::user_profile
    END
  )
);

ALTER TABLE merchant_snapshots ENABLE ROW LEVEL SECURITY;

CREATE POLICY service_role_bypass_policy ON merchant_snapshots
  TO service_role USING (true);

CREATE POLICY "修改全部数据" ON merchant_snapshots AS PERMISSIVE FOR ALL TO authenticated USING (false);
CREATE POLICY "查看全部数据" ON merchant_snapshots AS PERMISSIVE FOR SELECT TO authenticated, anon USING (false);
CREATE POLICY "修改本人数据" ON merchant_snapshots AS PERMISSIVE FOR ALL TO authenticated
  USING (owner_id = nullif(current_setting('app.user_id',TRUE),''))
  WITH CHECK (owner_id = nullif(current_setting('app.user_id',TRUE),''));
COMMIT;
