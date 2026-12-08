-- 同じ送信キーをまとめる範囲を募集ごとにする。既存の申込とその順番はそのまま引き継ぐ。
ALTER TABLE entry
    DROP CONSTRAINT entry_request_id_key,
    ADD UNIQUE (event_id, request_id);
