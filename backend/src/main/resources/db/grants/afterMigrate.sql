-- Flyway の履歴は所有ロールだけが更新する。API の更新権限は募集の編集・締切と申込・辞退に使う列に限る。
GRANT SELECT, INSERT, UPDATE (title, starts_at, place, capacity, closed, entry_count) ON public.event TO "${app_role}";
GRANT SELECT, INSERT, UPDATE (withdrawn_at) ON public.entry TO "${app_role}";
