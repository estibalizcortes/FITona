package es.fitona.app.wishes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.Signature;
import java.util.Base64;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class PushClientTest {

    // Claves de ejemplo publicadas en el RFC 8291 (apéndice A): no son de ningún servidor.
    private static final String PUBLIC = "BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8";
    private static final String PRIVATE = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw";
    private static final String DEVICE = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4";
    private static final String AUTH = "BTBZMqHH6r4Tts7J_aSIgg";

    @Test
    void encryptsExactlyLikeTheStandardExample() throws Exception {
        KeyPair server = new KeyPair(PushClient.publicKey(PushClient.decode(PUBLIC)), PushClient.privateKey(PushClient.decode(PRIVATE)));
        byte[] out = PushClient.encrypt("When I grow up, I want to be a watermelon".getBytes(StandardCharsets.UTF_8), PushClient.decode(DEVICE), PushClient.decode(AUTH), server,
                PushClient.decode("DGv6ra1nlYgDCS1FRnbzlw"));
        assertEquals("DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN",
                Base64.getUrlEncoder().withoutPadding().encodeToString(out));
    }

    @Test
    void theKeysComeFromTheGeminiOneAndSign() throws Exception {
        assertEquals(PUBLIC, Base64.getUrlEncoder().withoutPadding().encodeToString(PushClient.publicOf(new BigInteger(1, PushClient.decode(PRIVATE)))));
        PushClient p = new PushClient(), same = new PushClient();
        p.geminiKey = same.geminiKey = Optional.of("clave-de-prueba");
        assertEquals(p.publicKey(), same.publicKey());
        String[] t = p.jwt("https://web.push.apple.com").split("\\.");
        Signature s = Signature.getInstance("SHA256withECDSAinP1363Format");
        s.initVerify(PushClient.publicKey(PushClient.decode(p.publicKey())));
        s.update((t[0] + "." + t[1]).getBytes(StandardCharsets.UTF_8));
        assertTrue(s.verify(PushClient.decode(t[2])));
        assertTrue(new String(PushClient.decode(t[1]), StandardCharsets.UTF_8).contains("\"aud\":\"https://web.push.apple.com\""));
        assertNull(new PushClient().publicKey());
    }

    @Test
    void onlyBrowserPushServices() {
        assertTrue(PushClient.validEndpoint("https://web.push.apple.com/abc"));
        assertTrue(PushClient.validEndpoint("https://fcm.googleapis.com/fcm/send/abc"));
        assertFalse(PushClient.validEndpoint("https://push.apple.com.malo.es/abc"));
        assertFalse(PushClient.validEndpoint("https://malo.es/push.apple.com/abc"));
        assertTrue(PushClient.validKeys(DEVICE, AUTH));
        assertFalse(PushClient.validKeys("corta", AUTH));
    }
}
