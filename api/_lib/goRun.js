// Runs a small Go program on the public Go Playground (the service behind go.dev/play and the Tour of Go).
// The Playground does not allow calls from other sites' pages, so the site calls this function and it calls go.dev.
// Only a fixed URL is ever contacted, the size is capped, and nothing is stored.
const PLAYGROUND = 'https://go.dev/_/compile';
const MAX_BYTES = 64 * 1024;

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BYTES + 1024) throw new Error('too large');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

export async function goRunHandler(req, res) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  let code;
  try {
    ({ code } = await readJson(req));
  } catch {
    return send(res, 400, { error: 'Send JSON like {"code": "package main ..."}' });
  }
  if (typeof code !== 'string' || code.length === 0 || Buffer.byteLength(code) > MAX_BYTES) {
    return send(res, 400, { error: 'The program is empty or longer than 64 KB.' });
  }
  try {
    const form = new URLSearchParams({ version: '2', body: code, withVet: 'true' });
    const reply = await fetch(PLAYGROUND, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
      signal: AbortSignal.timeout(20000),
    });
    if (!reply.ok) return send(res, 502, { error: `The Go Playground answered ${reply.status}.` });
    const data = await reply.json();
    const output = (data.Events ?? []).map((event) => event.Message).join('');
    return send(res, 200, { errors: data.Errors ?? '', output, vet: data.VetErrors ?? '' });
  } catch {
    return send(res, 502, { error: 'Could not reach the Go Playground. Try again in a moment.' });
  }
}
