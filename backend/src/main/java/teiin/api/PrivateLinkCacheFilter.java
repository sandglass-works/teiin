package teiin.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;
import org.springframework.web.util.ServletRequestPathUtils;
import org.springframework.web.util.pattern.PathPattern;
import org.springframework.web.util.pattern.PathPatternParser;

/** ハンドラを選ぶ前に失敗する応答にも、幹事用・本人用リンクの保存禁止を適用する。 */
@Component
class PrivateLinkCacheFilter extends OncePerRequestFilter {

    private static final PathPattern PRIVATE = PathPatternParser.defaultInstance.parse("/api/entries/**");
    private static final PathPattern MANAGE = PathPatternParser.defaultInstance.parse("/api/manage/**");
    private static final PathPattern EVENTS = PathPatternParser.defaultInstance.parse("/api/events");
    private static final PathPattern ROSTER = PathPatternParser.defaultInstance.parse("/api/events/{id}/entries");

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        var path = ServletRequestPathUtils.parse(request).pathWithinApplication();
        if (PRIVATE.matches(path)
                || MANAGE.matches(path)
                || (HttpMethod.POST.matches(request.getMethod()) && (ROSTER.matches(path) || EVENTS.matches(path)))) {
            response.setHeader(HttpHeaders.CACHE_CONTROL, "no-store");
        }
        chain.doFilter(request, response);
    }
}
