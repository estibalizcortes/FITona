package es.fitona.app.wishes;

import jakarta.enterprise.context.ApplicationScoped;
import java.io.IOException;
import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.AlgorithmParameters;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.SecureRandom;
import java.security.Signature;
import java.security.interfaces.ECPrivateKey;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECFieldFp;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.ECParameterSpec;
import java.security.spec.ECPoint;
import java.security.spec.ECPrivateKeySpec;
import java.security.spec.ECPublicKeySpec;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.Optional;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.eclipse.microprofile.config.inject.ConfigProperty;
import org.jboss.logging.Logger;

/**
 * Envío de avisos al móvil con el estándar Web Push (cifrado RFC 8291 y firma VAPID RFC 8292), sin servicios intermedios de pago.
 * El contenido viaja cifrado: Apple o Google no pueden leerlo. Sus claves salen de la de Gemini: no hay nada que configurar.
 */
@ApplicationScoped
public class PushClient {

    public enum Result { SENT, GONE, FAILED }

    private static final Logger LOG = Logger.getLogger(PushClient.class);
    private static final Base64.Encoder B64 = Base64.getUrlEncoder().withoutPadding();

    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(8)).build();

    @ConfigProperty(name = "fitona.ai.gemini.api-key")
    Optional<String> geminiKey;

    private byte[][] derived;

    /** Clave pública para que el móvil se suscriba; null si el servidor no tiene la clave de Gemini. */
    public String publicKey() {
        byte[][] k = keys();
        return k == null ? null : B64.encodeToString(k[1]);
    }

    /**
     * {privada, pública}. Se sacan de la clave de Gemini, que ya es un secreto largo y aleatorio del servidor: así no hay que
     * crear ni guardar otra. El cálculo no se puede deshacer. Si se cambia la de Gemini, cada móvil tiene que volver a activar los avisos.
     */
    private synchronized byte[][] keys() {
        String secret = geminiKey == null ? null : geminiKey.map(String::strip).filter(s -> !s.isEmpty()).orElse(null);
        if (secret == null) return null;
        try {
            if (derived == null) {
                BigInteger n = curve().getOrder(), d = new BigInteger(1, hmac(utf8(secret), utf8("fitona avisos web push v1"))).mod(n.subtract(BigInteger.ONE)).add(BigInteger.ONE);
                byte[] priv = new byte[32];
                put(d, priv, 0);
                derived = new byte[][] {priv, publicOf(d)};
            }
            return derived;
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** Punto público de una clave privada (d·G en P-256): Java no ofrece este cálculo. */
    static byte[] publicOf(BigInteger d) throws GeneralSecurityException {
        ECParameterSpec c = curve();
        BigInteger p = ((ECFieldFp) c.getCurve().getField()).getP(), a = c.getCurve().getA();
        ECPoint sum = null;
        for (int i = d.bitLength() - 1; i >= 0; i--) {
            if (sum != null) sum = add(sum, sum, p, a);
            if (d.testBit(i)) sum = sum == null ? c.getGenerator() : add(sum, c.getGenerator(), p, a);
        }
        byte[] out = new byte[65];
        out[0] = 4;
        put(sum.getAffineX(), out, 1);
        put(sum.getAffineY(), out, 33);
        return out;
    }

    private static ECPoint add(ECPoint s, ECPoint t, BigInteger p, BigInteger a) {
        BigInteger x = s.getAffineX(), y = s.getAffineY(), dx = t.getAffineX().subtract(x);
        BigInteger m = s.equals(t) ? x.pow(2).multiply(BigInteger.valueOf(3)).add(a).multiply(y.shiftLeft(1).modInverse(p)) : t.getAffineY().subtract(y).multiply(dx.modInverse(p));
        BigInteger rx = m.pow(2).subtract(x).subtract(t.getAffineX()).mod(p);
        return new ECPoint(rx, m.multiply(x.subtract(rx)).subtract(y).mod(p));
    }

    /** Solo los servicios de avisos de los navegadores: la dirección la manda el móvil y no debe servir para llegar a otro sitio. */
    public static boolean validEndpoint(String endpoint) {
        return endpoint.matches("https://([a-z0-9-]+\\.)*(push\\.apple\\.com|fcm\\.googleapis\\.com|push\\.services\\.mozilla\\.com|notify\\.windows\\.com)/\\S+");
    }

    public static boolean validKeys(String p256dh, String auth) {
        try {
            byte[] p = decode(p256dh);
            return p.length == 65 && p[0] == 4 && decode(auth).length == 16;
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    public Result send(String endpoint, String p256dh, String auth, String json) {
        try {
            KeyPairGenerator g = KeyPairGenerator.getInstance("EC");
            g.initialize(new ECGenParameterSpec("secp256r1"));
            byte[] salt = new byte[16];
            new SecureRandom().nextBytes(salt);
            byte[] body = encrypt(json.getBytes(StandardCharsets.UTF_8), decode(p256dh), decode(auth), g.generateKeyPair(), salt);
            URI uri = URI.create(endpoint);
            HttpRequest req = HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(12))
                    .header("Authorization", "vapid t=" + jwt("https://" + uri.getHost()) + ", k=" + publicKey())
                    .header("Content-Encoding", "aes128gcm").header("Content-Type", "application/octet-stream").header("TTL", "172800").header("Urgency", "normal")
                    .POST(HttpRequest.BodyPublishers.ofByteArray(body)).build();
            int s = http.send(req, HttpResponse.BodyHandlers.discarding()).statusCode();
            if (s / 100 == 2) return Result.SENT;
            // Nunca se escribe la dirección del dispositivo: quien la tuviera podría identificarlo.
            LOG.warnf("%s respondió al aviso con el código %d", uri.getHost(), s);
            return s == 404 || s == 410 ? Result.GONE : Result.FAILED;
        } catch (IOException | GeneralSecurityException | IllegalArgumentException e) {
            LOG.warnf("No se pudo enviar el aviso (%s)", e.getClass().getSimpleName());
            return Result.FAILED;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return Result.FAILED;
        }
    }

    /** RFC 8291, un solo registro. La clave del servidor es nueva en cada envío. */
    static byte[] encrypt(byte[] plain, byte[] device, byte[] auth, KeyPair server, byte[] salt) throws GeneralSecurityException {
        byte[] own = raw((ECPublicKey) server.getPublic());
        KeyAgreement ka = KeyAgreement.getInstance("ECDH");
        ka.init(server.getPrivate());
        ka.doPhase(publicKey(device), true);
        byte[] ikm = hmac(hmac(auth, ka.generateSecret()), utf8("WebPush: info\0"), device, own, new byte[] {1});
        byte[] prk = hmac(salt, ikm);
        byte[] key = Arrays.copyOf(hmac(prk, utf8("Content-Encoding: aes128gcm\0"), new byte[] {1}), 16);
        byte[] nonce = Arrays.copyOf(hmac(prk, utf8("Content-Encoding: nonce\0"), new byte[] {1}), 12);
        Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(128, nonce));
        byte[] last = Arrays.copyOf(plain, plain.length + 1);
        last[plain.length] = 2;
        byte[] sealed = c.doFinal(last);
        return ByteBuffer.allocate(21 + own.length + sealed.length).put(salt).putInt(4096).put((byte) own.length).put(own).put(sealed).array();
    }

    String jwt(String audience) throws GeneralSecurityException {
        String head = B64.encodeToString(utf8("{\"typ\":\"JWT\",\"alg\":\"ES256\"}"));
        String claims = B64.encodeToString(utf8("{\"aud\":\"" + audience + "\",\"exp\":" + (System.currentTimeMillis() / 1000 + 12 * 3600) + ",\"sub\":\"https://fitona.onrender.com\"}"));
        Signature s = Signature.getInstance("SHA256withECDSAinP1363Format");
        s.initSign(privateKey(keys()[0]));
        s.update(utf8(head + "." + claims));
        return head + "." + claims + "." + B64.encodeToString(s.sign());
    }

    static ECPrivateKey privateKey(byte[] raw) throws GeneralSecurityException {
        return (ECPrivateKey) KeyFactory.getInstance("EC").generatePrivate(new ECPrivateKeySpec(new BigInteger(1, raw), curve()));
    }

    static ECPublicKey publicKey(byte[] raw) throws GeneralSecurityException {
        ECPoint p = new ECPoint(new BigInteger(1, Arrays.copyOfRange(raw, 1, 33)), new BigInteger(1, Arrays.copyOfRange(raw, 33, 65)));
        return (ECPublicKey) KeyFactory.getInstance("EC").generatePublic(new ECPublicKeySpec(p, curve()));
    }

    static byte[] decode(String s) {
        return Base64.getUrlDecoder().decode(s);
    }

    private static ECParameterSpec curve() throws GeneralSecurityException {
        AlgorithmParameters a = AlgorithmParameters.getInstance("EC");
        a.init(new ECGenParameterSpec("secp256r1"));
        return a.getParameterSpec(ECParameterSpec.class);
    }

    private static byte[] raw(ECPublicKey k) {
        byte[] out = new byte[65];
        out[0] = 4;
        put(k.getW().getAffineX(), out, 1);
        put(k.getW().getAffineY(), out, 33);
        return out;
    }

    /** 32 bytes exactos: BigInteger añade un byte de signo o se come los ceros de la izquierda. */
    private static void put(BigInteger n, byte[] out, int at) {
        byte[] b = n.toByteArray();
        int len = Math.min(32, b.length);
        System.arraycopy(b, b.length - len, out, at + 32 - len, len);
    }

    private static byte[] hmac(byte[] key, byte[]... parts) throws GeneralSecurityException {
        Mac m = Mac.getInstance("HmacSHA256");
        m.init(new SecretKeySpec(key, "HmacSHA256"));
        for (byte[] p : parts) m.update(p);
        return m.doFinal();
    }

    private static byte[] utf8(String s) {
        return s.getBytes(StandardCharsets.UTF_8);
    }
}
