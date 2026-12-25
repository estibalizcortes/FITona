package es.fitona.app.wishes;

import es.fitona.app.ideas.IdeaResource;
import es.fitona.app.infra.Db;
import jakarta.inject.Inject;
import jakarta.ws.rs.POST;
import jakarta.ws.rs.Path;
import jakarta.ws.rs.core.Response;

/**
 * La llama cada día .github/workflows/deseos.yml, que de paso despierta al servidor. Es pública a propósito: solo revisa lo que ya tocaba
 * (cada deseo, una vez cada dos días), no admite parámetros y no devuelve nada, así que llamarla de más no hace nada.
 */
@Path("/api/v1/jobs/wishes")
public class WishJobResource {

    @Inject
    WishService service;

    @Inject
    Db db;

    @POST
    public Response run() {
        service.checkAllDue();
        // De paso, lo que YouTube no deja conservar más de 30 días.
        IdeaResource.purge(db);
        return Response.noContent().build();
    }
}
