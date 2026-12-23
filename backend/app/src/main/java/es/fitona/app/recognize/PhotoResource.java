package es.fitona.app.recognize;

import es.fitona.app.api.ProblemMapper;
import jakarta.inject.Inject;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import jakarta.ws.rs.Consumes;
import jakarta.ws.rs.DELETE;
import jakarta.ws.rs.GET;
import jakarta.ws.rs.NotFoundException;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.PathParam;
import jakarta.ws.rs.Produces;
import jakarta.ws.rs.core.MediaType;
import jakarta.ws.rs.core.Response;
import java.util.List;
import java.util.Locale;

/**
 * Lectura de fotos y capturas para todos los módulos. PROPONE datos y no guarda nada: ni las imágenes ni lo leído. La persona revisa,
 * corrige y confirma, y el alta la hace el módulo de siempre. Cada categoría de datos tiene su propio permiso.
 */
@Path("/api/v1/photos/{kind}")
@Produces(MediaType.APPLICATION_JSON)
@Consumes(MediaType.APPLICATION_JSON)
public class PhotoResource {

    private static final String CONSENT_VERSION = "photo-2";

    public record ImageReq(@NotBlank @Size(max = 4_100_000) String data, @NotNull @Pattern(regexp = "image/(jpeg|png|webp)|application/pdf") String mimeType) {}

    public record Request(@NotNull @Size(min = 1, max = 4) @Valid List<ImageReq> images) {}

    public record Status(boolean available, boolean consent) {}

    @Inject
    GeminiClient gemini;

    @Inject
    AiGate gate;

    @GET
    @Path("/status")
    public Status status(@PathParam("kind") String kind) {
        return new Status(gemini.enabled(), gate.consent(kind(kind).consentCode));
    }

    @POST
    @Path("/consent")
    public Status grant(@PathParam("kind") String kind) {
        gate.setConsent(kind(kind).consentCode, CONSENT_VERSION, true);
        return status(kind);
    }

    @DELETE
    @Path("/consent")
    public Status withdraw(@PathParam("kind") String kind) {
        gate.setConsent(kind(kind).consentCode, CONSENT_VERSION, false);
        return status(kind);
    }

    @POST
    public Response read(@PathParam("kind") String kindName, @Valid @NotNull Request req) {
        PhotoKind kind = kind(kindName);
        if (!gemini.enabled()) return ProblemMapper.problem(409, "Lectura de fotos no disponible", "La lectura de fotos no está activada en este servidor. Puedes escribirlo a mano.");
        if (!gate.consent(kind.consentCode)) return ProblemMapper.problem(403, "Falta tu permiso", "Antes de enviar imágenes a Google (Gemini) tienes que dar tu permiso.");
        List<PhotoReader.Image> images = req.images().stream().map(i -> new PhotoReader.Image(AiGate.decode(i.data(), i.mimeType()), i.mimeType())).toList();
        if (!gate.allowCall()) return ProblemMapper.problem(429, "Demasiadas consultas", "Has llegado al límite de consultas de IA por hora. Escríbelo a mano o inténtalo más tarde.");
        try {
            return Response.ok(gemini.read(kind, images)).build();
        } catch (GeminiClient.AiException e) {
            return ProblemMapper.problem(e.status, "La IA no ha podido ayudar", e.getMessage());
        }
    }

    private static PhotoKind kind(String s) {
        try {
            return PhotoKind.valueOf(s.toUpperCase(Locale.ROOT));
        } catch (IllegalArgumentException e) {
            throw new NotFoundException();
        }
    }
}
