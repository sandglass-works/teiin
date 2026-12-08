package teiin.entry;

import io.swagger.v3.oas.annotations.media.Content;
import io.swagger.v3.oas.annotations.media.Schema;
import io.swagger.v3.oas.annotations.responses.ApiResponse;
import jakarta.validation.Valid;
import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

/** 申し込む・辞退する・参加表の並びを出す。 */
@RestController
@RequestMapping(path = "/api", produces = MediaType.APPLICATION_JSON_VALUE)
class EntryController {

    private final EntryStore store;

    EntryController(EntryStore store) {
        this.store = store;
    }

    @GetMapping("/events/{eventId}/entries")
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    Roster getRoster(@PathVariable String eventId) {
        return store.roster(eventId).orElseThrow(EntryController::notFound);
    }

    @PostMapping("/events/{eventId}/entries")
    @ApiResponse(responseCode = "201")
    @ApiResponse(
            responseCode = "400",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    @ApiResponse(
            responseCode = "409",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    ResponseEntity<Entry> createEntry(@PathVariable String eventId, @Valid @RequestBody NewEntry draft) {
        Entry entry = store.create(eventId, draft).orElseThrow(EntryController::notFound);
        return ResponseEntity.created(URI.create("/api/entries/" + entry.token()))
                .body(entry);
    }

    @GetMapping("/entries/{entryToken}")
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    Entry getEntry(@PathVariable String entryToken) {
        return store.find(entryToken).orElseThrow(EntryController::notFound);
    }

    @GetMapping("/entries/{entryToken}/view")
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    EntryView getEntryView(@PathVariable String entryToken) {
        return store.findView(entryToken).orElseThrow(EntryController::notFound);
    }

    /** 辞退する。何度送っても結果は同じ（PUT）。 */
    @PutMapping("/entries/{entryToken}/withdrawal")
    @ApiResponse(responseCode = "200")
    @ApiResponse(
            responseCode = "404",
            content =
                    @Content(
                            mediaType = MediaType.APPLICATION_PROBLEM_JSON_VALUE,
                            schema = @Schema(implementation = ProblemDetail.class)))
    Entry withdraw(@PathVariable String entryToken) {
        return store.withdraw(entryToken).orElseThrow(EntryController::notFound);
    }

    @ExceptionHandler(EntryRequestConflict.class)
    ProblemDetail conflictingRequest() {
        return ProblemDetail.forStatus(HttpStatus.CONFLICT);
    }

    private static ResponseStatusException notFound() {
        return new ResponseStatusException(HttpStatus.NOT_FOUND);
    }
}
