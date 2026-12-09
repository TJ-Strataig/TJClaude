# Meridian · Portfolio Intelligence

AI-gestuurde portfolio-tracker voor aandelen, ETF's, grondstoffen, crypto, certificaten en spaarrekeningen.

## Starten

Vereist Node.js 20 of hoger.

```bash
npm install
ANTHROPIC_API_KEY=sk-ant-... npm start
```

Open daarna http://localhost:3000.

Zonder `ANTHROPIC_API_KEY` op de server kun je ook een eigen key invoeren onder **API Configuratie** in de app.

## Configuratie

| Variabele | Doel |
|---|---|
| `ANTHROPIC_API_KEY` | API-key voor Claude (server-side) |
| `PORT` | Poort (standaard 3000) |
| `APP_PASSWORD` | Zet dit als de app online staat: de hele site vraagt dan om een wachtwoord |
| `TRUST_PROXY=1` | Zet dit achter een reverse proxy, zodat rate limiting het echte IP-adres ziet |

Zie [ROADMAP.md](ROADMAP.md) voor de plannen: accounts, versleutelde sync, PWA en nieuwe features.
