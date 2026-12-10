// ZeroWaste · Función del servidor (Supabase Edge Function, Deno)
// -----------------------------------------------------------------------------
// Toda llamada a la IA pasa por aquí para que la clave de la API NUNCA llegue al
// teléfono. La clave se lee del secreto ANTHROPIC_API_KEY (ver ../../.env.example).
//
// Tareas:
//   receipt → lee una foto de boleta y devuelve productos con precio unitario.
//   plate   → analiza la foto de un plato: ingredientes, gramos y macronutrientes.
//   chat    → un turno del asistente con herramientas. Las herramientas se ejecutan
//             en el teléfono (ahí vive la despensa); el teléfono devuelve los
//             resultados en el siguiente llamado (bucle manual de tool use).
//
// Solo usuarios con sesión iniciada (Google vía Supabase Auth) pueden usarla.
// -----------------------------------------------------------------------------
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "claude-opus-5-5";
// Si el modelo declina una solicitud por seguridad, la API la reintenta en el
// modelo de respaldo recomendado (sin lógica extra de nuestra parte).
const FALLBACK = { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };

const anthropic = new Anthropic(); // lee ANTHROPIC_API_KEY del entorno

const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];
const MAX_IMAGE_B64 = 7_000_000; // ≈ 5 MB

type ImageInput = { media_type: string; data: string };
function imageBlock(img: ImageInput): Anthropic.Beta.BetaImageBlockParam {
  if (!img || !IMAGE_TYPES.includes(img.media_type) || typeof img.data !== "string" || img.data.length > MAX_IMAGE_B64) {
    throw new HttpError(400, "invalid_image");
  }
  return { type: "image", source: { type: "base64", media_type: img.media_type as "image/jpeg", data: img.data } };
}
class HttpError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}

/* ---------------------------- Boleta (OCR) ---------------------------- */
const RECEIPT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tienda", "items"],
  properties: {
    tienda: { type: "string", description: "Supermercado si se lee, o cadena vacía" },
    items: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["nombre", "cantidad", "unidad", "precio_unitario", "precio_total"],
        properties: {
          nombre: { type: "string", description: "Nombre claro del alimento, abreviaturas expandidas" },
          cantidad: { type: "number", description: "Cantidad comprada (unidades, kg, g, L o ml)" },
          unidad: { type: "string", enum: ["u", "kg", "g", "L", "ml"] },
          precio_unitario: { type: "number", description: "Precio en CLP por unidad o por kg/L según la boleta; 0 si no se lee" },
          precio_total: { type: "number", description: "Total en CLP de esa línea; 0 si no se lee" },
        },
      },
    },
  },
};
const RECEIPT_PROMPT =
  "Esta imagen es una boleta de supermercado de Chile. Extrae SOLO alimentos y bebidas " +
  "(ignora bolsas, artículos de aseo, descuentos, totales, IVA y datos del local). " +
  "Expande abreviaturas (\"LECHE ENT\" = \"Leche entera\", \"PECH POLLO DESH\" = \"Pechuga de pollo deshuesada\"). " +
  "Si una línea dice \"2 X 1.190\", la cantidad es 2 y el precio unitario 1190. " +
  "Los precios chilenos usan punto como separador de miles: \"1.190\" son 1190 pesos.";

/* --------------------------- Plato por foto --------------------------- */
const PLATE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["plato", "porciones", "ingredientes", "kcal", "proteinas_g", "carbohidratos_g", "grasas_g", "comentario"],
  properties: {
    plato: { type: "string" },
    porciones: { type: "number", description: "Porciones visibles en la foto (normalmente 1)" },
    ingredientes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["nombre", "gramos"],
        properties: { nombre: { type: "string" }, gramos: { type: "number" } },
      },
    },
    kcal: { type: "number" },
    proteinas_g: { type: "number" },
    carbohidratos_g: { type: "number" },
    grasas_g: { type: "number" },
    comentario: { type: "string", description: "Una frase breve sobre el balance nutricional del plato" },
  },
};
const PLATE_PROMPT =
  "Analiza la foto de este plato preparado. Identifica los ingredientes principales con su peso aproximado " +
  "en gramos crudos (lo que se descontaría de una despensa) y estima calorías y macronutrientes del plato completo. " +
  "Usa nombres simples en español de Chile (por ejemplo: \"fideos\", \"pechuga de pollo\", \"tomate\"). " +
  "Omite sal, pimienta, agua y especias.";

/* ----------------------------- Asistente ------------------------------ */
// Herramientas que el teléfono sabe ejecutar sobre la despensa local.
const nullable = (t: string) => ({ type: [t, "null"] });
const TOOLS: Anthropic.Beta.BetaTool[] = [
  {
    name: "registrar_sobra",
    description: "Registra sobras de comida preparada en la despensa (vencen en 2 o 3 días y se priorizan en el menú).",
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false, required: ["nombre", "porciones"],
      properties: { nombre: { type: "string", description: "Ej: \"Sobras de fideos con salsa\"" }, porciones: { type: "number" } },
    },
  },
  {
    name: "agregar_alimento",
    description: "Agrega un alimento comprado a la despensa.",
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false, required: ["nombre", "cantidad", "unidad", "dias_para_vencer"],
      properties: {
        nombre: { type: "string" },
        cantidad: { type: "number" },
        unidad: { type: "string", enum: ["u", "g", "kg", "ml", "L"] },
        dias_para_vencer: { ...nullable("number"), description: "null para que la app lo estime" },
      },
    },
  },
  {
    name: "consumir_alimento",
    description: "Descuenta de la despensa un alimento que se usó o se comió.",
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false, required: ["nombre", "cantidad", "unidad"],
      properties: {
        nombre: { type: "string" },
        cantidad: { ...nullable("number"), description: "null para descontar todo el producto" },
        unidad: { ...nullable("string"), enum: ["u", "g", "kg", "ml", "L", null] },
      },
    },
  },
  {
    name: "desechar_alimento",
    description: "Marca un alimento como desperdiciado (se botó) y lo quita de la despensa.",
    strict: true,
    input_schema: { type: "object", additionalProperties: false, required: ["nombre"], properties: { nombre: { type: "string" } } },
  },
  {
    name: "buscar_recetas",
    description: "Busca recetas del recetario de la app según el stock real, priorizando lo que vence pronto y respetando las restricciones médicas del perfil.",
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false, required: ["ingrediente", "solo_con_stock"],
      properties: {
        ingrediente: { ...nullable("string"), description: "Ingrediente que la persona quiere usar, o null" },
        solo_con_stock: { type: "boolean", description: "true para recetas que no obliguen a comprar nada" },
      },
    },
  },
  {
    name: "agregar_a_lista_compras",
    description: "Agrega un producto a la lista de compras.",
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false, required: ["nombre", "cantidad", "unidad"],
      properties: { nombre: { type: "string" }, cantidad: nullable("number"), unidad: { ...nullable("string"), enum: ["u", "g", "kg", "ml", "L", null] } },
    },
  },
  {
    name: "registrar_plato",
    description: "Registra un plato comido (por ejemplo, analizado desde una foto): descuenta sus ingredientes de la despensa y guarda sus macronutrientes en el balance semanal.",
    strict: true,
    input_schema: {
      type: "object", additionalProperties: false,
      required: ["plato", "ingredientes", "kcal", "proteinas_g", "carbohidratos_g", "grasas_g"],
      properties: {
        plato: { type: "string" },
        ingredientes: {
          type: "array",
          items: { type: "object", additionalProperties: false, required: ["nombre", "gramos"], properties: { nombre: { type: "string" }, gramos: { type: "number" } } },
        },
        kcal: { type: "number" }, proteinas_g: { type: "number" }, carbohidratos_g: { type: "number" }, grasas_g: { type: "number" },
      },
    },
  },
];
const CHAT_SYSTEM =
  "Eres el asistente de cocina de ZeroWaste, una app chilena para no desperdiciar comida. " +
  "Hablas en español de Chile, de forma breve y cálida (2 a 4 frases). " +
  "Tienes herramientas que modifican la despensa real de la familia: úsalas cuando la persona cuente algo que cambia su cocina " +
  "(\"me sobró una porción\" → registrar_sobra; \"usé 2 huevos\" → consumir_alimento; \"boté el pan\" → desechar_alimento). " +
  "Para recomendar recetas usa siempre buscar_recetas y prioriza lo que vence pronto y no obliga a comprar. " +
  "Si recibes la foto de un plato, identifica ingredientes y gramos aproximados, estima macronutrientes y usa registrar_plato. " +
  "Respeta las condiciones médicas y el objetivo del perfil. Después de usar una herramienta, confirma en una frase qué cambió. " +
  "Si falta un dato importante, pregunta antes de modificar la despensa.";

function sanitizeMessages(raw: unknown): Anthropic.Beta.BetaMessageParam[] {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 60) throw new HttpError(400, "invalid_messages");
  let images = 0;
  return raw.map((m) => {
    if (!m || (m.role !== "user" && m.role !== "assistant")) throw new HttpError(400, "invalid_messages");
    if (typeof m.content === "string") return { role: m.role, content: m.content.slice(0, 8000) };
    if (!Array.isArray(m.content)) throw new HttpError(400, "invalid_messages");
    for (const b of m.content) {
      if (b?.type === "image") { images++; imageBlock(b.source && { media_type: b.source.media_type, data: b.source.data }); }
    }
    if (images > 4) throw new HttpError(400, "too_many_images");
    return { role: m.role, content: m.content };
  });
}

/* ------------------------------ Servidor ------------------------------ */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  // 1) Solo usuarios con sesión iniciada
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return json({ error: "unauthorized" }, 401);

  let body: any;
  try { body = await req.json(); } catch { return json({ error: "bad_json" }, 400); }

  try {
    if (body.task === "receipt" || body.task === "plate") {
      const isReceipt = body.task === "receipt";
      const res = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 16000,
        ...FALLBACK,
        output_config: { effort: "medium", format: { type: "json_schema", schema: isReceipt ? RECEIPT_SCHEMA : PLATE_SCHEMA } },
        messages: [{ role: "user", content: [imageBlock(body.image), { type: "text", text: isReceipt ? RECEIPT_PROMPT : PLATE_PROMPT }] }],
      });
      if (res.stop_reason === "refusal") return json({ error: "refused" }, 422);
      if (res.stop_reason === "max_tokens") return json({ error: "too_long" }, 422);
      const text = res.content.find((b) => b.type === "text");
      if (!text || text.type !== "text") return json({ error: "empty" }, 502);
      return json({ result: JSON.parse(text.text) });
    }

    if (body.task === "chat") {
      const pantry = typeof body.context === "string" ? body.context.slice(0, 20000) : "{}";
      const res = await anthropic.beta.messages.create({
        model: MODEL,
        max_tokens: 8000,
        ...FALLBACK,
        output_config: { effort: "low" }, // respuestas rápidas para conversar
        system: [
          { type: "text", text: CHAT_SYSTEM, cache_control: { type: "ephemeral" } },
          { type: "text", text: `Estado actual de la cocina y del perfil (JSON):\n${pantry}` },
        ],
        tools: TOOLS,
        messages: sanitizeMessages(body.messages),
      });
      // El teléfono guarda `content` tal cual (incluidos los bloques de razonamiento)
      // y lo reenvía en el siguiente turno junto con los resultados de las herramientas.
      return json({ content: res.content, stop_reason: res.stop_reason });
    }

    return json({ error: "unknown_task" }, 400);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.code }, e.status);
    if (e instanceof Anthropic.RateLimitError) return json({ error: "rate_limited" }, 429);
    if (e instanceof Anthropic.BadRequestError) { console.error("bad_request", e.message); return json({ error: "bad_request" }, 400); }
    if (e instanceof Anthropic.AuthenticationError) { console.error("ANTHROPIC_API_KEY inválida"); return json({ error: "server_config" }, 500); }
    if (e instanceof Anthropic.APIError) { console.error("api_error", e.status, e.message); return json({ error: "upstream_error" }, 502); }
    if (e instanceof SyntaxError) return json({ error: "invalid_ai_json" }, 502);
    console.error(e);
    return json({ error: "server_error" }, 500);
  }
});
