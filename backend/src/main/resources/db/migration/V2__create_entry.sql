-- 募集ごとの申込の通し番号。申込のたびに 1 つ進める。この行の更新が募集ごとの順番待ちになり、
-- 申込順（entry.seq）が「届いて確定した順」と同じになる（後から確定した申込が前へ割り込まない）。
ALTER TABLE event ADD COLUMN entry_count integer NOT NULL DEFAULT 0;

-- 申込。参加確定かキャンセル待ちかは持たない。辞退していない申込を seq の順に並べ、
-- 先頭から定員までが参加確定、それより後がキャンセル待ち（辞退が出ると、数え方だけで繰り上がる）。
-- token は本人用の取り消しリンクに載る推測されにくい値で、API が作って渡す。
-- request_id は画面が作る送信ごとの値。二重に送られても申込を1つにする（同じ値なら最初の申込を返す）。
CREATE TABLE entry (
    token        text        PRIMARY KEY,
    event_id     text        NOT NULL REFERENCES event (id),
    seq          integer     NOT NULL,
    request_id   uuid        NOT NULL UNIQUE,
    name         text        NOT NULL CHECK (char_length(name) BETWEEN 1 AND 30),
    created_at   timestamptz NOT NULL DEFAULT now(),
    withdrawn_at timestamptz,
    UNIQUE (event_id, seq)
);
