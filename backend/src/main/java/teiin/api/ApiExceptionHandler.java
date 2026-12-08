package teiin.api;

import org.jspecify.annotations.Nullable;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.servlet.mvc.method.annotation.ResponseEntityExceptionHandler;

/**
 * API のエラーをすべて ProblemDetail（RFC 9457、{@code application/problem+json}）で返す。
 *
 * <p>Spring MVC が投げる例外（パスが無い・メソッドが違う・入力が読めない・{@code ResponseStatusException} など）は
 * 親の {@link ResponseEntityExceptionHandler} が状態コードつきの ProblemDetail にする。入力検証の失敗には修正対象の欄を追加し、
 * 拾われなかった例外は 500 の ProblemDetail にする。
 * 中身（例外の文・スタック）は返さず、ログにだけ残す。
 */
@RestControllerAdvice
public class ApiExceptionHandler extends ResponseEntityExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @Override
    protected @Nullable ResponseEntity<Object> handleMethodArgumentNotValid(
            MethodArgumentNotValidException ex, HttpHeaders headers, HttpStatusCode status, WebRequest request) {
        // 入力値を含めず、フォームが修正先を示すためのフィールド名だけを返す。
        ex.getBody()
                .setProperty(
                        "fields",
                        ex.getBindingResult().getFieldErrors().stream()
                                .map(FieldError::getField)
                                .distinct()
                                .toList());
        return super.handleMethodArgumentNotValid(ex, headers, status, request);
    }

    @ExceptionHandler(Exception.class)
    @ResponseStatus(HttpStatus.INTERNAL_SERVER_ERROR)
    ProblemDetail handleUnexpected(Exception e) {
        log.error("API で拾われなかった例外", e);
        return ProblemDetail.forStatus(HttpStatus.INTERNAL_SERVER_ERROR);
    }
}
