// Adres van de API. Leeg ("") = hetzelfde adres als de app (zo draait het op Cloudflare Pages;
// de uitrol overschrijft dit bestand). Hieronder de waarde voor lokaal ontwikkelen met een losse Worker.
window.WIJN_CONFIG = {
  apiUrl: "http://127.0.0.1:8787",
};
