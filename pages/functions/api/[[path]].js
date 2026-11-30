// Doorsturen naar de Worker "wijnapp-api" (service binding, gaat niet via het internet).
// Het IP-adres van de bezoeker gaat mee voor de inlogblokkade; een eventueel meegestuurde
// x-wijn-client-ip van de bezoeker zelf wordt hier altijd overschreven.
export async function onRequest(context) {
  const req = new Request(context.request);
  req.headers.set("x-wijn-client-ip", context.request.headers.get("cf-connecting-ip") || "");
  return context.env.API.fetch(req);
}
