package com.clipstream.user.controller;

import com.clipstream.user.application.RegistrationService;
import com.clipstream.user.domain.PublicProfile;
import jakarta.validation.Valid;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

@RestController
public class RegistrationController {

    private static final String CORRELATION_ID = RegistrationController.class.getName() + ".correlationId";
    private final RegistrationService registration;

    public RegistrationController(RegistrationService registration) {
        this.registration = registration;
    }

    @PostMapping(path = "/api/auth/register", consumes = MediaType.APPLICATION_JSON_VALUE)
    public ResponseEntity<PublicProfile> register(@Valid @RequestBody RegisterRequest request,
                                                  HttpServletRequest httpRequest) {
        var correlationId = UUID.randomUUID();
        httpRequest.setAttribute(CORRELATION_ID, correlationId);
        var profile = registration.register(request.username(), request.email(), request.password(), correlationId);
        return ResponseEntity.status(HttpStatus.CREATED).body(profile);
    }

    @ExceptionHandler(DuplicateKeyException.class)
    ProblemDetail conflict(HttpServletRequest request) {
        return problem(HttpStatus.CONFLICT, "ACCOUNT_EXISTS", "The username or email is already registered.", request);
    }

    @ExceptionHandler(RegistrationService.InvalidPassword.class)
    ProblemDetail password(HttpServletRequest request) {
        var problem = problem(HttpStatus.BAD_REQUEST, "INVALID_PASSWORD", "Use a password of at most 72 UTF-8 bytes with no null characters.", request);
        return problem;
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    ProblemDetail validation(MethodArgumentNotValidException error, HttpServletRequest request) {
        var problem = problem(HttpStatus.BAD_REQUEST, "INVALID_REGISTRATION", "Check the registration fields.", request);
        problem.setProperty("fieldErrors", error.getFieldErrors().stream()
                .map(field -> new ValidationError(field.getField(), field.getDefaultMessage())).toList());
        return problem;
    }

    private ProblemDetail problem(HttpStatus status, String code, String detail, HttpServletRequest request) {
        var result = ProblemDetail.forStatusAndDetail(status, detail);
        Object correlationId = request.getAttribute(CORRELATION_ID);
        result.setProperty("correlationId", correlationId == null ? UUID.randomUUID() : correlationId);
        result.setProperty("code", code);
        return result;
    }

    record RegisterRequest(@NotBlank @Pattern(regexp = "[A-Za-z0-9_]{3,24}") String username,
                           @NotBlank @Email @Size(max = 254) String email,
                           @NotBlank @Size(min = 8, max = 72) String password) {}

    record ValidationError(String field, String message) {}
}
