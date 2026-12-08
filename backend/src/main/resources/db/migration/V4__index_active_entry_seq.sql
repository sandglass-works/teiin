-- 参加表の人数集計と、カーソル以降の有効な申込を順に読むための索引。
CREATE INDEX entry_active_event_seq ON entry (event_id, seq) WHERE withdrawn_at IS NULL;
