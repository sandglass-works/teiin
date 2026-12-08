package teiin;

import java.security.SecureRandom;
import java.util.Base64;

/** 募集リンクと本人用リンクに使う、URL に載せられる 128 ビットの乱数。 */
public final class RandomLinkValue {
    private static final SecureRandom RANDOM = new SecureRandom();
    private static final Base64.Encoder ENCODER = Base64.getUrlEncoder().withoutPadding();

    private RandomLinkValue() {}

    public static String generate() {
        byte[] bytes = new byte[16];
        RANDOM.nextBytes(bytes);
        return ENCODER.encodeToString(bytes);
    }
}
