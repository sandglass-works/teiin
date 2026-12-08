package teiin.entry;

import org.springframework.context.annotation.Configuration;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpMethod;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;
import org.springframework.web.servlet.mvc.WebContentInterceptor;

@Configuration(proxyBeanMethods = false)
class EntryCacheConfig implements WebMvcConfigurer {

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        var privateResponse = new WebContentInterceptor();
        privateResponse.setCacheControl(CacheControl.noStore());
        registry.addInterceptor(privateResponse).addPathPatterns("/api/entries/**");
        registry.addInterceptor(privateResponse)
                .addPathPatterns("/api/events/*/entries")
                .includeHttpMethods(HttpMethod.POST);
    }
}
