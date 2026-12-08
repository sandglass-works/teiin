-- Flyway の履歴は所有ロールだけが更新する。API が更新する列は申込順と辞退時刻。
GRANT SELECT, INSERT, UPDATE (entry_count) ON public.event TO "${app_role}";
GRANT SELECT, INSERT, UPDATE (withdrawn_at) ON public.entry TO "${app_role}";
