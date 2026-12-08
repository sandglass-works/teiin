-- 手元で見え方を確かめるためのサンプルの募集（`pnpm db:seed`。一式では compose の seed が流す）。
-- 本番のマイグレーション（backend/src/main/resources/db/migration）には混ぜない。API のイメージにも入らない。
--
--   sample-full      定員ちょうど（8/8・キャンセル待ちなし）
--   sample-waitlist  キャンセル待ちあり（8/8・待ち 3 人）
--   sample-promoted  辞退で繰り上がった後（4/4・待ち 1 人。2 番目が辞退し、待ちの先頭が参加確定になった）
--
-- 何度流しても同じ状態に戻る（サンプルの募集だけを消して入れ直す。ほかの募集には触らない）。
-- 募集の ID と取り消しリンクの値を固定にしている。推測できるので、手元の DB 以外に流さない。
-- 1つのトランザクションで流す（psql の `--single-transaction`）。

DELETE FROM entry WHERE event_id IN ('sample-full', 'sample-waitlist', 'sample-promoted');
DELETE FROM event WHERE id IN ('sample-full', 'sample-waitlist', 'sample-promoted');

-- 日時は、流した時点から見て次の土曜 14 時（日本時間）。いつ流しても先の予定になる。
WITH local AS (
    SELECT now() AT TIME ZONE 'Asia/Tokyo' AS at
), saturday AS (
    SELECT date_trunc('week', at) + interval '5 days 14 hours' AS this_week, at FROM local
), upcoming AS (
    SELECT (CASE WHEN this_week > at THEN this_week ELSE this_week + interval '7 days' END)
               AT TIME ZONE 'Asia/Tokyo' AS starts_at
      FROM saturday
)
INSERT INTO event (id, request_id, title, starts_at, place, capacity)
SELECT sample.id, gen_random_uuid(), sample.title, upcoming.starts_at, sample.place, sample.capacity
  FROM upcoming,
       (VALUES ('sample-full',     'フットサル',     '市民体育館',   8),
               ('sample-waitlist', 'ボードゲーム会', '公民館 和室',  8),
               ('sample-promoted', 'バドミントン',   '中学校体育館', 4)
       ) AS sample (id, title, place, capacity);

-- 申込。並びがそのまま申込順（seq）。取り消しリンクの値は `<募集の ID>-<申込順>`。
INSERT INTO entry (token, event_id, seq, request_id, name)
SELECT sample.event_id || '-' || applied.seq, sample.event_id, applied.seq, gen_random_uuid(), applied.name
  FROM (VALUES ('sample-full',     ARRAY['あおい', 'ぶんた', 'ちなつ', 'だいき', 'えり', 'ふみや', 'ごろう', 'はるか']),
               ('sample-waitlist', ARRAY['あおい', 'ぶんた', 'ちなつ', 'だいき', 'えり', 'ふみや', 'ごろう', 'はるか',
                                         'いつき', 'じゅん', 'かな']),
               ('sample-promoted', ARRAY['あおい', 'ぶんた', 'ちなつ', 'だいき', 'えり', 'ふみや'])
       ) AS sample (event_id, names),
       unnest(sample.names) WITH ORDINALITY AS applied (name, seq);

-- 2 番目（ぶんた）が辞退した。待ちの先頭だった 5 番目（えり）が参加確定に繰り上がり、6 番目（ふみや）が待ちの 1 番目になる。
UPDATE entry SET withdrawn_at = now() WHERE token = 'sample-promoted-2';

-- 次の申込が続きの番号を取れるよう、募集ごとの通し番号を進めておく。
UPDATE event
   SET entry_count = (SELECT count(*) FROM entry WHERE entry.event_id = event.id)
 WHERE id IN ('sample-full', 'sample-waitlist', 'sample-promoted');
