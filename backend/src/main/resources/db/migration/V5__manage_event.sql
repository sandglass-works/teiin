-- 既存の募集も募集中として引き継ぐ。幹事用リンクの値は公開の id と独立に発行する。
ALTER TABLE event
    ADD COLUMN organizer_token text NOT NULL UNIQUE DEFAULT gen_random_uuid()::text,
    ADD COLUMN closed boolean NOT NULL DEFAULT false;
