const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.static('.'));

app.get('/api/check-key', (req, res) => {
  res.json({ hasEnvKey: !!process.env.ANTHROPIC_API_KEY });
});

app.post('/api/claude', async (req, res) => {
  const apiKey = req.headers['x-api-key'] || process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'ANTHROPIC_API_KEY niet ingesteld. Start de server met: ANTHROPIC_API_KEY=sk-ant-... node server.js' });
  }

  try {
    const resp = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify(req.body)
    });

    const data = await resp.json();
    res.status(resp.status).json(data);
  } catch (err) {
    console.error('API proxy fout:', err);
    res.status(502).json({ error: 'Kan geen verbinding maken met de Anthropic API: ' + err.message });
  }
});

app.listen(PORT, () => {
  console.log(`
  ┌─────────────────────────────────────────────┐
  │  Meridian · Portfolio Intelligence           │
  │  Server draait op http://localhost:${PORT}      │
  │                                             │
  │  Open in je browser:                        │
  │  http://localhost:${PORT}/portfolio-advisor.html │
  └─────────────────────────────────────────────┘
  `);
});
