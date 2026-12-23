import Anthropic from "@anthropic-ai/sdk";
import { Env, HttpError } from "./util";

const nullable = (type: string) => ({ anyOf: [{ type }, { type: "null" }] });

export const WINE_TYPES = ["rood", "wit", "rosé", "mousserend", "oranje", "dessert", "versterkt"] as const;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "is_wine", "producer", "name", "vintage", "non_vintage", "wine_type", "country", "region",
    "appellation", "classification", "grapes", "grapes_on_label", "alcohol", "bottle_ml",
    "drink_from", "drink_until", "description", "confidence", "remarks",
  ],
  properties: {
    is_wine: { type: "boolean", description: "Staat er een wijnfles of wijnetiket op de foto?" },
    producer: nullable("string"),
    name: { ...nullable("string"), description: "Naam van de wijn/cuvée, zonder producent en jaartal" },
    vintage: nullable("integer"),
    non_vintage: { type: "boolean", description: "True bij een wijn zonder jaartal (NV)" },
    wine_type: { anyOf: [{ type: "string", enum: [...WINE_TYPES] }, { type: "null" }] },
    country: { ...nullable("string"), description: "Land in het Nederlands, bv. Frankrijk, Italië, Spanje" },
    region: { ...nullable("string"), description: "Wijnregio, bv. Bourgogne, Bordeaux, Rhône, Toscane, Piëmont, Rioja, Mosel" },
    appellation: { ...nullable("string"), description: "Appellation/herkomstbenaming, bv. Pommard, Chianti Classico DOCG" },
    classification: { ...nullable("string"), description: "Bv. Premier Cru, Grand Cru, Reserva, Spätlese" },
    grapes: { type: "array", items: { type: "string" }, description: "Druivenrassen in gangbare internationale spelling" },
    grapes_on_label: { type: "boolean", description: "True als de druiven letterlijk op het etiket staan" },
    alcohol: nullable("number"),
    bottle_ml: nullable("integer"),
    drink_from: nullable("integer"),
    drink_until: nullable("integer"),
    description: { ...nullable("string"), description: "1-2 zinnen achtergrond over deze wijn/producent, in het Nederlands" },
    confidence: { type: "string", enum: ["hoog", "middel", "laag"] },
    remarks: { ...nullable("string"), description: "Onzekerheden of wat niet leesbaar was, in het Nederlands" },
  },
} as const;

const SYSTEM = `Je bent een ervaren sommelier die wijnetiketten herkent op foto's.
Lees het etiket zo nauwkeurig mogelijk en vul de velden in.
Regels:
- Neem alleen gegevens op die op het etiket staan of die je met zekerheid weet over deze specifieke wijn. Verzin niets; gebruik null als iets onbekend is.
- Als de druiven niet op het etiket staan maar volgen uit de appellation (bv. rode Bourgogne = Pinot Noir), vul ze dan in en zet grapes_on_label op false.
- Landen in het Nederlands (Frankrijk, Italië, Spanje, Duitsland, Portugal, Oostenrijk, Zuid-Afrika, Verenigde Staten, Nieuw-Zeeland, Australië, Chili, Argentinië, Griekenland, Hongarije, Nederland).
- Regio's met hun gangbare naam: Bourgogne, Bordeaux, Rhône, Loire, Elzas, Champagne, Languedoc, Provence, Toscane, Piëmont, Veneto, Rioja, Ribera del Duero, Douro, Mosel, Pfalz, Wachau.
- Een drinkvenster (drink_from/drink_until, jaartallen) geef je alleen als je daar een goed onderbouwde inschatting van kunt maken; anders null.
- confidence: hoog als producent én wijn duidelijk leesbaar zijn, laag als je vooral gokt.
- Staat er geen wijn op de foto, zet is_wine op false en de rest op null/leeg.`;

export type Recognition = Record<string, unknown>;

export interface InputImage {
  data: string;
  media_type: string;
}

/** Herkent de wijn op 1 of 2 foto's: eerst de voorkant, optioneel daarna het achteretiket. */
export async function recognizeWine(env: Env, images: InputImage[]): Promise<Recognition> {
  if (images.length < 1 || images.length > 2) throw new HttpError(400, "Stuur 1 of 2 foto's");
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, "AI-herkenning is niet geconfigureerd (ANTHROPIC_API_KEY ontbreekt).");
  for (const img of images) {
    if (!["image/jpeg", "image/png", "image/webp"].includes(img.media_type)) throw new HttpError(400, "Niet-ondersteund afbeeldingsformaat");
    if (typeof img.data !== "string" || !img.data || img.data.length > 5_000_000) throw new HttpError(413, "Foto is te groot of leeg");
  }
  const labels = images.length === 2 ? ["Foto 1: voorkant (hoofdetiket).", "Foto 2: achterkant (achteretiket)."] : ["Foto: voorkant (hoofdetiket)."];
  const content: Anthropic.ContentBlockParam[] = [];
  images.forEach((img, i) => {
    content.push({ type: "text", text: labels[i] });
    content.push({ type: "image", source: { type: "base64", media_type: img.media_type as "image/jpeg", data: img.data } });
  });
  content.push({
    type: "text",
    text: images.length === 2
      ? "Herken deze wijn. Combineer de informatie van beide etiketten; het achteretiket vermeldt vaak druiven, alcohol, flesinhoud en producent."
      : "Herken deze wijn.",
  });

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const effort = (["low", "medium", "high"].includes(env.AI_EFFORT) ? env.AI_EFFORT : "low") as "low" | "medium" | "high";

  let response: Anthropic.Message;
  try {
    response = await client.messages.create({
      model: env.AI_MODEL || "claude-sonnet-5-6",
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort, format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content }],
    });
  } catch (error) {
    if (error instanceof Anthropic.AuthenticationError) throw new HttpError(502, "AI: ongeldige API-sleutel");
    if (error instanceof Anthropic.RateLimitError) throw new HttpError(429, "AI is even overbelast, probeer het zo opnieuw");
    if (error instanceof Anthropic.BadRequestError) throw new HttpError(502, `AI-verzoek geweigerd: ${error.message}`);
    if (error instanceof Anthropic.APIError) throw new HttpError(502, `AI-fout (${error.status ?? "netwerk"})`);
    throw error;
  }

  if (response.stop_reason === "refusal") throw new HttpError(422, "De AI kon deze foto niet verwerken");
  if (response.stop_reason === "max_tokens") throw new HttpError(502, "AI-antwoord was onvolledig");
  // Het antwoord past niet in het schema en kan halverwege zijn afgekapt: niet gebruiken.
  if ((response.stop_reason as string) === "schema_enforcement_failed") throw new HttpError(502, "AI-antwoord kon niet gelezen worden, probeer het opnieuw");
  const text = response.content.filter((b): b is Anthropic.TextBlock => b.type === "text").at(-1)?.text;
  if (!text) throw new HttpError(502, "Leeg AI-antwoord");
  try {
    return JSON.parse(text) as Recognition;
  } catch {
    throw new HttpError(502, "AI-antwoord kon niet gelezen worden");
  }
}
