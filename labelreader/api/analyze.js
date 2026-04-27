// Vercel Function: receives image from frontend, calls Anthropic API with secret key.
// Endpoint: POST /api/analyze
// Body: { image: <base64 data URL>, password: <string> }
// Response: { result: <parsed JSON from Claude>, cost: <number> }

const PROMPT = `You are reading a yellow tape label written by a rope-access worker for a defect survey. The label uses this format:

Line 1: D{drop}.L{level}.N{issue}
Line 2: {repair_code}.{measurement}

Where:
- drop = number 1-20
- level = number 1-20
- issue = number 1-30
- repair_code = one of: CR (Concrete Repair), JR (Joint Replacement), RS (Rusty Spots), RR (Render Repair), BS (Brick Substitution)
- measurement = number(s) in mm. Format depends:
  - Single number: linear measurement (e.g. "1000")
  - Two numbers with x: area W×H (e.g. "200x300")
  - Three numbers with x: volume W×H×D (e.g. "100x50x20")

Look at the photo and read the YELLOW TAPE LABEL only (ignore any digital watermark text overlaid on the photo). Return ONLY this JSON inside a code block:

{
  "drop": { "value": <number or null>, "confidence": "high"|"medium"|"low", "alternatives": [<other possible numbers>], "reason": "<short reason if not high confidence>" },
  "level": { "value": <number or null>, "confidence": "...", "alternatives": [...], "reason": "..." },
  "issue": { "value": <number or null>, "confidence": "...", "alternatives": [...], "reason": "..." },
  "repair": { "value": "<CR|JR|RS|RR|BS or null>", "confidence": "...", "alternatives": [...], "reason": "..." },
  "measurement": {
    "format": "linear"|"area"|"volume"|"qty",
    "values": [<numbers>],
    "confidence": "...",
    "alternatives": [],
    "reason": "..."
  },
  "labelText": "<exact text you read on the yellow tape, both lines>",
  "notes": "<1-2 sentences: what the defect looks like and any visible context>"
}

Confidence guide:
- "high" = you are 100% certain about what is written
- "medium" = readable but a digit could be confused (e.g. "1" vs "7", or "0" vs "6")
- "low" = ambiguous / partly obscured / could be multiple things

For low/medium confidence, populate "alternatives" with the other possible values and "reason" with why (e.g. "Single vertical stroke could be 1, 4 or 7"). Be conservative — when in doubt, mark as medium and list alternatives.`;

export default async function handler(req, res) {
  // CORS — allow same-origin only (Vercel serves both)
  res.setHeader('Content-Type', 'application/json');

  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  // 1. Validate password
  const expectedPassword = process.env.APP_PASSWORD;
  if (!expectedPassword) {
    return res.status(500).json({ error: 'Server not configured: APP_PASSWORD missing' });
  }

  let body;
  try {
    body = req.body;
    // Vercel automatically parses JSON body when content-type is application/json
    if (typeof body === 'string') body = JSON.parse(body);
  } catch (e) {
    return res.status(400).json({ error: 'Invalid request body' });
  }

  if (!body || body.password !== expectedPassword) {
    return res.status(401).json({ error: 'Invalid password' });
  }

  // 2. Validate image
  if (!body.image || typeof body.image !== 'string') {
    return res.status(400).json({ error: 'Missing image' });
  }

  // Parse data URL
  const m = body.image.match(/^data:([^;]+);base64,(.+)$/);
  if (!m) {
    return res.status(400).json({ error: 'Invalid image format (must be data URL)' });
  }
  const mediaType = m[1];
  const imageData = m[2];

  // 3. Call Anthropic
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: 'Server not configured: ANTHROPIC_API_KEY missing' });
  }

  try {
    const apiResponse = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1024,
        messages: [{
          role: 'user',
          content: [
            { type: 'image', source: { type: 'base64', media_type: mediaType, data: imageData } },
            { type: 'text', text: PROMPT }
          ]
        }]
      })
    });

    if (!apiResponse.ok) {
      const errText = await apiResponse.text();
      let errMsg = `API error ${apiResponse.status}`;
      try {
        const errJson = JSON.parse(errText);
        if (errJson.error?.message) errMsg += ': ' + errJson.error.message;
      } catch {}
      return res.status(apiResponse.status).json({ error: errMsg });
    }

    const json = await apiResponse.json();

    // Extract text content and parse JSON
    const textContent = json.content?.find(c => c.type === 'text')?.text || '';
    let parsed;
    const codeBlockMatch = textContent.match(/```(?:json)?\s*([\s\S]*?)```/);
    const jsonStr = codeBlockMatch ? codeBlockMatch[1].trim()
      : textContent.match(/\{[\s\S]*\}/)?.[0] || textContent;

    try {
      parsed = JSON.parse(jsonStr);
    } catch (e) {
      return res.status(502).json({
        error: 'AI returned invalid JSON',
        raw: textContent.slice(0, 500)
      });
    }

    // Estimate cost from token usage if available
    const usage = json.usage || {};
    // Haiku 4.5 pricing: ~$1/M input, ~$5/M output
    const inputCost = (usage.input_tokens || 0) * 1 / 1_000_000;
    const outputCost = (usage.output_tokens || 0) * 5 / 1_000_000;
    const cost = inputCost + outputCost;

    return res.status(200).json({ result: parsed, cost: cost });

  } catch (err) {
    console.error('Analyze error:', err);
    return res.status(500).json({ error: 'Server error: ' + (err.message || 'unknown') });
  }
}

// Vercel config: increase request body size for images
export const config = {
  api: {
    bodyParser: {
      sizeLimit: '10mb'
    }
  }
};
