package es.fitona.app.wishes;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.math.BigDecimal;
import java.net.InetAddress;
import java.util.List;
import org.junit.jupiter.api.Test;

class PriceReaderTest {

    private static String ld(String json) {
        return "<html><head><script type=\"application/ld+json\">" + json + "</script></head></html>";
    }

    private static final String SIZES = ld("""
            {"@context":"https://schema.org","@type":"ProductGroup","name":"Zapatillas Uno &amp; Dos","hasVariant":[
              {"@type":"Product","size":"42","offers":{"@type":"Offer","price":"79.00","priceCurrency":"EUR","availability":"https://schema.org/InStock"}},
              {"@type":"Product","size":"EU 43","offers":{"@type":"Offer","price":89,"priceCurrency":"EUR","availability":"https://schema.org/OutOfStock"}},
              {"@type":"Product","size":"43 1/3","offers":{"@type":"Offer","price":"120,00","priceCurrency":"EUR","availability":"InStock"}}]}""");

    @Test
    void readsThePriceOfTheChosenSizeOnly() {
        PriceReader.Reading r = PriceReader.read(SIZES, "Talla 43");
        assertEquals("Zapatillas Uno & Dos", r.title());
        assertEquals(new BigDecimal("89.00"), r.price());
        assertEquals(false, r.inStock());
        assertTrue(r.variantFound());
        assertEquals(List.of("42", "EU 43", "43 1/3"), r.variants());
    }

    @Test
    void anUnlistedSizeIsNeverPresentedAsFound() {
        PriceReader.Reading r = PriceReader.read(SIZES, "47");
        assertFalse(r.variantFound());
        assertEquals(new BigDecimal("79.00"), r.price());
    }

    @Test
    void sizeInTheVariantNameAndGraphWrapper() {
        PriceReader.Reading r = PriceReader.read(ld("""
                {"@graph":[{"@type":"BreadcrumbList"},{"@type":["Product"],"name":"Tabla","offers":[
                  {"@type":"Offer","name":"Negro / 43","price":"1299.90","priceCurrency":"EUR","availability":"http://schema.org/InStock"},
                  {"@type":"Offer","name":"Negro / 44","price":"999","priceCurrency":"EUR"}]}]}"""), "43");
        assertEquals(new BigDecimal("1299.90"), r.price());
        assertTrue(r.variantFound() && r.inStock());
    }

    @Test
    void metaTagsAndUnknowns() {
        String meta = "<meta property=\"og:title\" content=\"Botas\"><meta content='59,95' property='product:price:amount'><meta property=\"product:price:currency\" content=\"EUR\">";
        assertEquals(new BigDecimal("59.95"), PriceReader.read(meta, null).price());
        assertNull(PriceReader.read(meta.replace("EUR", "USD"), null).price());
        assertNull(PriceReader.read("<p>Solo 20 € al mes</p>", null).price());
        assertNull(PriceReader.read(ld("{\"@type\":\"Product\",\"offers\":{\"price\":\"0\",\"priceCurrency\":\"EUR\"}}"), null).price());
        assertNull(PriceReader.read(ld("{roto"), null).price());
        assertNull(PriceReader.price("1.299"));
        assertEquals(new BigDecimal("1299.00"), PriceReader.price("1.299,00 €"));
        assertNull(PriceReader.price("9999999999999999"));
    }

    @Test
    void onlyPublicHttpsAddresses() throws Exception {
        for (String bad : List.of("http://tienda.es/x", "https://127.0.0.1/", "https://localhost/", "https://2130706433/", "https://[::1]/", "https://a:b@tienda.es/", "https://tienda.es:8443/",
                "file:///etc/passwd", "https://www.mercadona.es/x", "no es un enlace")) {
            assertThrows(IllegalArgumentException.class, () -> ShopClient.check(bad), bad);
        }
        ShopClient.check("https://www.tienda.es/zapatillas?talla=43");
        for (String bad : List.of("127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1", "2002:7f00:1::")) {
            assertFalse(ShopClient.isPublic(InetAddress.getByName(bad)), bad);
        }
        assertTrue(ShopClient.isPublic(InetAddress.getByName("93.184.216.34")) && ShopClient.isPublic(InetAddress.getByName("2606:4700::1")));
    }
}
