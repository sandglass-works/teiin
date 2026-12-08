package teiin.event;

import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** 幹事用リンクで募集を読み、編集・締切を行う。 */
@RestController
@RequestMapping(path = "/api/manage/{organizerToken}", produces = MediaType.APPLICATION_JSON_VALUE)
class ManageEventController {
    private final EventStore store;

    ManageEventController(EventStore store) {
        this.store = store;
    }

    @GetMapping
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    Event getManagedEvent(@PathVariable String organizerToken) {
        return store.findManaged(organizerToken).orElseThrow(ManageEventController::notFound);
    }

    @PutMapping
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "400",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    Event editEvent(@PathVariable String organizerToken, @Valid @RequestBody EventDetails details) {
        return store.edit(organizerToken, details).orElseThrow(ManageEventController::notFound);
    }

    @PutMapping("/closure")
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    Event closeEvent(@PathVariable String organizerToken) {
        return store.close(organizerToken).orElseThrow(ManageEventController::notFound);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
