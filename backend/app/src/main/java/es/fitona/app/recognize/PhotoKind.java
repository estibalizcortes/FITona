package es.fitona.app.recognize;

import java.math.BigDecimal;
import java.util.List;

/**
 * Qué se puede leer en una foto, módulo a módulo: el permiso que hace falta, las instrucciones y los campos admitidos con sus límites.
 * Añadir un tipo = añadir una entrada; la petición a la IA y la validación de su respuesta salen de aquí.
 */
public enum PhotoKind {

    SPORT("AI_SHARE_ACTIVITY", 8,
            "Son capturas de una aplicación deportiva (Garmin Connect, Strava u otra). Devuelve un elemento por entrenamiento; varias capturas "
                    + "del mismo entrenamiento son un solo elemento. type: RUN correr, WALK caminar o senderismo, STRENGTH fuerza o pesas, BACHATA baile, "
                    + "CUSTOM el resto (con el nombre de la actividad en label). seconds es el tiempo de actividad en segundos.",
            Field.date("date", false), Field.pick("type", "RUN", "WALK", "STRENGTH", "BACHATA", "CUSTOM"), Field.text("label", 80),
            Field.num("seconds", 30, 120_000, 0), Field.num("distanceKm", 0.01, 1000, 2), Field.num("avgHr", 30, 250, 0),
            Field.num("maxHr", 30, 250, 0), Field.num("kcal", 1, 20_000, 0), Field.num("elevationM", 0, 15_000, 0), Field.num("steps", 1, 200_000, 0)),

    MONEY("AI_SHARE_MONEY", 40,
            "Son tiques, facturas o capturas de movimientos bancarios de España. Un tique o factura es UN solo gasto con el total pagado (nunca sus líneas). "
                    + "En una lista de movimientos, un elemento por movimiento. kind: EXPENSE gasto, INCOME ingreso, TRANSFER traspaso entre cuentas "
                    + "propias (solo si se ve claramente que las dos cuentas son de la misma persona). amount siempre positivo. No incluyas saldos, "
                    + "números de cuenta ni de tarjeta, ni datos de otras personas.",
            Field.pick("kind", "EXPENSE", "INCOME", "TRANSFER"), Field.date("date", false), Field.num("amount", 0.01, 9_999_999, 2),
            Field.text("title", 120),
            Field.pick("category", "Alimentación", "Restaurantes", "Transporte", "Combustible", "Vivienda", "Facturas", "Telefonía e Internet",
                    "Suscripciones", "Ropa", "Salud", "Deporte", "Cuidado personal", "Ocio", "Viajes", "Regalos", "Trabajo", "Caprichos", "Nómina",
                    "Ingresos adicionales", "Devoluciones", "Otros")),

    CARE("AI_SHARE_CARE", 6,
            "Son fotos de envases de cosmética o higiene. Delante, detrás y lateral del mismo envase son UN solo elemento. name es el nombre comercial "
                    + "sin la marca. size es el contenido impreso (por ejemplo «50 ml»). paoMonths es el número del símbolo del bote abierto («12M»). "
                    + "expiresOn solo si la caducidad está impresa.",
            Field.text("name", 120), Field.text("brand", 80),
            Field.pick("category", "Limpiador facial", "Sérum", "Hidratante", "Protector solar", "Tratamiento", "Contorno de ojos", "Cuidado corporal",
                    "Cuidado capilar", "Otros"),
            Field.text("size", 40), Field.num("paoMonths", 1, 120, 0), Field.date("expiresOn", true)),

    HEALTH("AI_SHARE_HEALTH", 12,
            "Son capturas o fotos de sueño, básculas, termómetros, tensiómetros o pulsómetros. Un elemento por dato. kind: SLEEP sueño (bed y wake, horas de "
                    + "acostarse y levantarse; date es el día en que se levanta), WEIGHT peso en kg, TEMPERATURE temperatura en °C, HEART_RATE pulso en "
                    + "reposo en lpm, BLOOD_PRESSURE tensión en mmHg (value sistólica, value2 diastólica), CUSTOM otra medida (label y unit). "
                    + "No interpretes ni valores los resultados.",
            Field.pick("kind", "SLEEP", "WEIGHT", "TEMPERATURE", "HEART_RATE", "BLOOD_PRESSURE", "CUSTOM"), Field.date("date", false),
            Field.text("label", 60), Field.num("value", 0, 99_999, 2), Field.num("value2", 0, 99_999, 2), Field.text("unit", 16),
            Field.time("bed"), Field.time("wake"), Field.num("awakenings", 0, 30, 0)),

    MEDICINE("AI_SHARE_HEALTH", 6,
            "Son fotos de cajas de medicamentos, prospectos o recetas. Un elemento por medicamento. name es el nombre impreso con su concentración. "
                    + "dose, frequency y times SOLO si están escritos para esta persona en una receta o etiqueta de farmacia: un prospecto da pautas "
                    + "generales y NO sirve. times son horas HH:MM separadas por comas, solo si hay horas escritas; no las deduzcas de «cada 8 horas». "
                    + "quote es la frase literal de la que sale la pauta. No des consejos.",
            Field.text("name", 120), Field.text("dose", 120), Field.text("frequency", 120), Field.times("times"), Field.text("quote", 200)),

    WORK("AI_SHARE_WORK", 15,
            "Son capturas, fotos de una libreta o pizarra, o documentos de trabajo. Devuelve las tareas, reuniones, incidencias y notas que aparecen. "
                    + "kind: TASK algo por hacer, INCIDENT problema por resolver, MEETING reunión con fecha, NOTE información. title breve; body con el "
                    + "detalle que se lee. No incluyas contraseñas, claves ni datos personales de terceros.",
            Field.pick("kind", "TASK", "INCIDENT", "MEETING", "NOTE"), Field.text("title", 160), Field.text("body", 1000), Field.date("date", true),
            Field.time("time"), Field.pick("priority", "LOW", "NORMAL", "HIGH")),

    WISH("AI_SHARE_WISHES", 1,
            "Es la captura de un producto en una tienda en línea. Un solo elemento. title es la marca y el modelo. variant es la talla, número o modelo "
                    + "ELEGIDO, no las opciones disponibles. price es el precio actual en euros, nunca el tachado ni una cuota.",
            Field.text("title", 160), Field.text("variant", 40), Field.num("price", 0.01, 99_999_999, 2)),

    LABEL("AI_SHARE_PHOTOS", 1,
            "Es la etiqueta de un alimento envasado (delante y tabla nutricional). Un solo elemento con los valores POR 100 g o 100 ml, nunca por ración. "
                    + "kj solo si no aparece kcal. servingG son los gramos de una ración si se indican.",
            Field.text("name", 120), Field.text("brand", 80), Field.num("kcal", 0, 950, 1), Field.num("kj", 0, 4000, 0), Field.num("protein", 0, 100, 2),
            Field.num("carbs", 0, 100, 2), Field.num("sugars", 0, 100, 2), Field.num("fat", 0, 100, 2), Field.num("satFat", 0, 100, 2),
            Field.num("fiber", 0, 100, 2), Field.num("salt", 0, 100, 3), Field.num("servingG", 1, 2000, 1));

    enum Type { TEXT, NUM, DATE, TIME, TIMES, PICK }

    /** Un campo y sus límites. {@code future}: la fecha puede ser posterior a hoy. */
    record Field(String name, Type type, int max, BigDecimal lo, BigDecimal hi, int scale, boolean future, List<String> options) {
        static Field text(String n, int max) { return new Field(n, Type.TEXT, max, null, null, 0, false, List.of()); }

        static Field num(String n, double lo, double hi, int scale) {
            return new Field(n, Type.NUM, 0, BigDecimal.valueOf(lo), BigDecimal.valueOf(hi), scale, false, List.of());
        }

        static Field date(String n, boolean future) { return new Field(n, Type.DATE, 0, null, null, 0, future, List.of()); }

        static Field time(String n) { return new Field(n, Type.TIME, 0, null, null, 0, false, List.of()); }

        static Field times(String n) { return new Field(n, Type.TIMES, 0, null, null, 0, false, List.of()); }

        static Field pick(String n, String... options) { return new Field(n, Type.PICK, 0, null, null, 0, false, List.of(options)); }
    }

    final String consentCode;
    final int maxItems;
    final String prompt;
    final List<Field> fields;

    PhotoKind(String consentCode, int maxItems, String prompt, Field... fields) {
        this.consentCode = consentCode;
        this.maxItems = maxItems;
        this.prompt = prompt;
        this.fields = List.of(fields);
    }
}
