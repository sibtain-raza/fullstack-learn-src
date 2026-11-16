// One request to OpenRouter, end to end. Run it with:
//   npm run ai:demo -- "Explain closures in two sentences."
//
// The API key is read from the OPENROUTER_API_KEY environment variable and is never written to a file.
// Keep this on the server or in a script: a key in browser code is visible to everyone who opens the site.
// Pick a different model with OPENROUTER_MODEL (any slug from https://openrouter.ai/models).
import { OpenRouter } from '@openrouter/sdk';
import { ConnectionError, HTTPClientError, OpenRouterError, RequestTimeoutError } from '@openrouter/sdk/models/errors';

const MODEL = process.env.OPENROUTER_MODEL ?? 'anthropic/claude-opus-5.5';
const prompt = process.argv.slice(2).join(' ').trim() || 'In two sentences, what is a closure in JavaScript?';

const apiKey = process.env.OPENROUTER_API_KEY;
if (!apiKey) {
  console.error('OPENROUTER_API_KEY is not set.');
  console.error('Create a key at https://openrouter.ai/keys, then run:  export OPENROUTER_API_KEY="your-key"');
  process.exit(1);
}

const client = new OpenRouter({ apiKey, appTitle: 'Fullstack Path' });

/** Turns an SDK error into one line that says what to do. */
function explain(error) {
  if (error instanceof OpenRouterError) {
    switch (error.statusCode) {
      case 400:
        return `The request was rejected (400). Check the model slug "${MODEL}" at https://openrouter.ai/models.`;
      case 401:
        return 'The API key was rejected (401). Check OPENROUTER_API_KEY at https://openrouter.ai/keys.';
      case 402:
        return 'Not enough credits (402). Add credits at https://openrouter.ai/settings/credits, or try a cheaper model.';
      case 404:
        return `Model or endpoint not found (404). Check the model slug "${MODEL}".`;
      case 429:
        return 'Rate limited (429). Wait a moment and try again.';
      default:
        return error.statusCode >= 500
          ? `OpenRouter or the model provider had a problem (${error.statusCode}). Try again shortly.`
          : `OpenRouter returned ${error.statusCode}: ${error.message}`;
    }
  }
  if (error instanceof RequestTimeoutError) return 'The request timed out. Try again.';
  if (error instanceof ConnectionError) return 'Could not reach openrouter.ai. Check your internet connection.';
  if (error instanceof HTTPClientError) return `Network error: ${error.message}`;
  return error instanceof Error ? error.message : String(error);
}

try {
  const response = await client.responses.send({
    responsesRequest: {
      model: MODEL,
      input: prompt,
      maxOutputTokens: 400, // a cap keeps a test request cheap
    },
  });

  if (!('output' in response)) throw new Error('Expected a non-streaming response.');
  if (response.status !== 'completed') {
    throw new Error(response.error?.message ?? `The response ended as "${response.status}".`);
  }

  const message = response.output.find((item) => item.type === 'message');
  const text = message?.content.find((part) => part.type === 'output_text')?.text;
  if (!text) throw new Error('The model returned no text.');

  console.log(text.trim());
  const usage = response.usage;
  if (usage) {
    const cost = typeof usage.cost === 'number' ? `, cost about $${usage.cost.toFixed(5)}` : '';
    console.error(`\n[${response.model ?? MODEL}] ${usage.inputTokens} tokens in, ${usage.outputTokens} out${cost}`);
  }
} catch (error) {
  console.error(`OpenRouter request failed: ${explain(error)}`);
  process.exit(1);
}
