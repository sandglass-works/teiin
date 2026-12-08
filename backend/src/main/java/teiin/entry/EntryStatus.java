package teiin.entry;

/** 申込の今の状態。参加確定とキャンセル待ちは、辞退していない申込の順番と定員から決まる。 */
public enum EntryStatus {
    /** 参加確定。 */
    CONFIRMED,
    /** キャンセル待ち。 */
    WAITLISTED,
    /** 辞退した。 */
    WITHDRAWN
}
