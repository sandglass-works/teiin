package teiin.entry;

/** 同じ募集に、同じ送信キーで異なる表示名が届いた。 */
final class EntryRequestConflict extends RuntimeException {
    private static final long serialVersionUID = 1L;
}
