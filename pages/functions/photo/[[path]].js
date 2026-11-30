// Doorsturen naar de Worker "wijnapp-api" (service binding, gaat niet via het internet).
export const onRequest = (context) => context.env.API.fetch(context.request);
