export type NodeKind = 'client' | 'edge' | 'service' | 'store' | 'queue';

export interface DiagramNode {
  id: string;
  label: string;
  /** Grid position: column and row. */
  col: number;
  row: number;
  kind: NodeKind;
}

export interface DiagramStep {
  caption: string;
  /** Node ids that are active in this step. */
  nodes: string[];
  /** Arrows [from, to] drawn highlighted in this step. */
  edges: [string, string][];
}

export interface Diagram {
  /** Heading shown above the diagram. Defaults to the architecture wording. */
  title?: string;
  /** Show parts that do not exist yet as faint ghosts and draw only the arrows that exist in the current step. */
  reveal?: boolean;
  nodes: DiagramNode[];
  edges: [string, string][];
  steps: DiagramStep[];
}

const n = (id: string, label: string, col: number, row: number, kind: NodeKind): DiagramNode => ({
  id,
  label,
  col,
  row,
  kind,
});

/** Step-through architecture diagrams, keyed by lesson id. */
export const diagrams: Record<string, Diagram> = {
  'aip-embeddings-rag': {
    title: 'A question through RAG',
    nodes: [
      n('user', 'Question', 0, 0, 'client'),
      n('emb', 'Embed question', 1, 0, 'service'),
      n('vec', 'Vector index', 2, 0, 'store'),
      n('ctx', 'Top chunks', 3, 0, 'edge'),
      n('llm', 'LLM', 2, 1, 'service'),
      n('ans', 'Answer + cites', 3, 1, 'client'),
    ],
    edges: [['user', 'emb'], ['emb', 'vec'], ['vec', 'ctx'], ['ctx', 'llm'], ['llm', 'ans']],
    steps: [
      { caption: 'The user asks a question in plain words.', nodes: ['user', 'emb'], edges: [['user', 'emb']] },
      { caption: 'The same embedding model that indexed the documents turns the question into a vector.', nodes: ['emb', 'vec'], edges: [['emb', 'vec']] },
      { caption: 'The index returns the chunks whose vectors are closest to the question vector.', nodes: ['vec', 'ctx'], edges: [['vec', 'ctx']] },
      { caption: 'The chunks and the question go into the prompt, with an instruction to answer only from them.', nodes: ['ctx', 'llm'], edges: [['ctx', 'llm']] },
      { caption: 'The model answers from the retrieved text and cites the chunks it used, so a reader can check.', nodes: ['llm', 'ans'], edges: [['llm', 'ans']] },
    ],
  },
  'aip-vector-search': {
    title: 'An approximate search, step by step',
    nodes: [
      n('q', 'Query', 0, 0, 'client'),
      n('emb', 'Embed query', 1, 0, 'service'),
      n('cen', 'Centroids', 2, 0, 'store'),
      n('cl', 'Probed clusters', 3, 0, 'store'),
      n('re', 'Rescore', 2, 1, 'service'),
      n('out', 'Top-k chunks', 3, 1, 'edge'),
    ],
    edges: [['q', 'emb'], ['emb', 'cen'], ['cen', 'cl'], ['cl', 're'], ['re', 'out']],
    steps: [
      { caption: 'A query arrives and is embedded with the same model used for the documents.', nodes: ['q', 'emb'], edges: [['q', 'emb']] },
      { caption: 'Compare the query with the cluster centroids only: a few thousand comparisons instead of millions.', nodes: ['emb', 'cen'], edges: [['emb', 'cen']] },
      { caption: 'Pick the closest nprobe clusters. More clusters means higher recall and more work.', nodes: ['cen', 'cl'], edges: [['cen', 'cl']] },
      { caption: 'Score only the vectors inside those clusters, often with their full-precision values.', nodes: ['cl', 're'], edges: [['cl', 're']] },
      { caption: 'Return the best k. Measured against exact search, this is the recall you tuned.', nodes: ['re', 'out'], edges: [['re', 'out']] },
    ],
  },
  'aip-multimodal-docs': {
    title: 'A document through the pipeline',
    nodes: [
      n('pdf', 'PDF pages', 0, 0, 'client'),
      n('route', 'Route each page', 1, 0, 'edge'),
      n('text', 'Text layer', 2, 0, 'service'),
      n('ocr', 'OCR or vision model', 2, 1, 'service'),
      n('chunk', 'Chunk + page', 3, 0, 'service'),
      n('idx', 'Vector index', 3, 1, 'store'),
    ],
    edges: [['pdf', 'route'], ['route', 'text'], ['route', 'ocr'], ['text', 'chunk'], ['ocr', 'chunk'], ['chunk', 'idx']],
    steps: [
      { caption: 'Every page is looked at on its own, because one file can mix digital and scanned pages.', nodes: ['pdf', 'route'], edges: [['pdf', 'route']] },
      { caption: 'A page with a real text layer takes the cheap, accurate path: extract the text.', nodes: ['route', 'text'], edges: [['route', 'text']] },
      { caption: 'A page with almost no text is a scan, so it goes to OCR or a vision model instead.', nodes: ['route', 'ocr'], edges: [['route', 'ocr']] },
      { caption: 'Both paths produce chunks that remember their file, page and method, so answers can cite pages.', nodes: ['text', 'ocr', 'chunk'], edges: [['text', 'chunk'], ['ocr', 'chunk']] },
      { caption: 'Chunks are embedded and indexed. Quality is reported per method, so a weak OCR path cannot hide.', nodes: ['chunk', 'idx'], edges: [['chunk', 'idx']] },
    ],
  },
  'aip-data-pipelines': {
    title: 'From raw data to a dataset you can trust',
    nodes: [
      n('raw', 'Raw data', 0, 0, 'client'),
      n('norm', 'Normalise', 1, 0, 'service'),
      n('dedup', 'Deduplicate', 2, 0, 'service'),
      n('scrub', 'Scrub PII', 3, 0, 'service'),
      n('split', 'Split by group', 2, 1, 'edge'),
      n('ver', 'Versioned dataset', 3, 1, 'store'),
    ],
    edges: [['raw', 'norm'], ['norm', 'dedup'], ['dedup', 'scrub'], ['scrub', 'split'], ['split', 'ver']],
    steps: [
      { caption: 'Raw items arrive from several sources. Record where each came from and how many there are.', nodes: ['raw', 'norm'], edges: [['raw', 'norm']] },
      { caption: 'Normalise Unicode and whitespace so later steps compare like with like.', nodes: ['norm', 'dedup'], edges: [['norm', 'dedup']] },
      { caption: 'Remove exact duplicates by hash and near duplicates by shingle overlap. Log how many each step dropped.', nodes: ['dedup', 'scrub'], edges: [['dedup', 'scrub']] },
      { caption: 'Scrub emails, phone numbers and other personal data, then review a sample by hand.', nodes: ['scrub', 'split'], edges: [['scrub', 'split']] },
      { caption: 'Split by customer or time, and check that no test item is a copy of a training item.', nodes: ['split', 'ver'], edges: [['split', 'ver']] },
      { caption: 'Save the splits with a manifest of counts and hashes, so any result can be reproduced.', nodes: ['ver'], edges: [] },
    ],
  },
  'aip-tools-mcp': {
    title: 'The tool-calling loop',
    nodes: [
      n('user', 'User message', 0, 0, 'client'),
      n('llm', 'Model', 1, 0, 'service'),
      n('tool', 'Tool call', 2, 0, 'edge'),
      n('code', 'Your code', 3, 0, 'service'),
      n('res', 'Tool result', 2, 1, 'store'),
    ],
    edges: [['user', 'llm'], ['llm', 'tool'], ['tool', 'code'], ['code', 'res'], ['res', 'llm']],
    steps: [
      { caption: 'The user asks something the model cannot answer from memory, such as an order status.', nodes: ['user', 'llm'], edges: [['user', 'llm']] },
      { caption: 'The model does not run anything. It proposes a tool call with arguments, as structured text.', nodes: ['llm', 'tool'], edges: [['llm', 'tool']] },
      { caption: 'Your code validates the call, checks permissions and runs it. The model proposes; your code disposes.', nodes: ['tool', 'code'], edges: [['tool', 'code']] },
      { caption: 'The result is trimmed to what is needed and sent back as a message.', nodes: ['code', 'res'], edges: [['code', 'res']] },
      { caption: 'The model reads the result and either calls another tool or answers. A step limit stops runaway loops.', nodes: ['res', 'llm'], edges: [['res', 'llm']] },
    ],
  },
  'aip-python-services': {
    title: 'One request through the service',
    nodes: [
      n('client', 'Caller', 0, 0, 'client'),
      n('auth', 'API key check', 1, 0, 'edge'),
      n('val', 'Validation', 2, 0, 'service'),
      n('llm', 'Model dependency', 3, 0, 'service'),
      n('prov', 'Model provider', 3, 1, 'store'),
      n('health', '/healthz', 1, 1, 'edge'),
    ],
    edges: [['client', 'auth'], ['auth', 'val'], ['val', 'llm'], ['llm', 'prov'], ['client', 'health']],
    steps: [
      { caption: 'A request arrives with an API key header. A missing or wrong key stops here with a 401.', nodes: ['client', 'auth'], edges: [['client', 'auth']] },
      { caption: 'Pydantic validates the body. An empty or oversized question is rejected before it costs tokens.', nodes: ['auth', 'val'], edges: [['auth', 'val']] },
      { caption: 'The handler gets its model client by dependency injection. Tests swap in a fake here.', nodes: ['val', 'llm'], edges: [['val', 'llm']] },
      { caption: 'One pooled client calls the provider. A timeout becomes a 504, other failures a 502.', nodes: ['llm', 'prov'], edges: [['llm', 'prov']] },
      { caption: 'Separately, the platform polls /healthz, which answers without calling the model.', nodes: ['client', 'health'], edges: [['client', 'health']] },
    ],
  },
  'aip-agent-evals': {
    title: 'One task through the eval harness',
    nodes: [
      n('task', 'Task + start state', 0, 0, 'client'),
      n('copy', 'Fresh copy', 1, 0, 'service'),
      n('agent', 'Agent run', 2, 0, 'service'),
      n('env', 'Final state', 3, 0, 'store'),
      n('grade', 'Graders', 2, 1, 'edge'),
      n('report', 'pass@k, pass^k', 3, 1, 'client'),
    ],
    edges: [['task', 'copy'], ['copy', 'agent'], ['agent', 'env'], ['env', 'grade'], ['grade', 'report']],
    steps: [
      { caption: 'A task is a starting situation, a user message and a check on the final state.', nodes: ['task', 'copy'], edges: [['task', 'copy']] },
      { caption: 'Every trial starts from a fresh deep copy, so no trial can leak state into another.', nodes: ['copy', 'agent'], edges: [['copy', 'agent']] },
      { caption: 'The agent calls tools and changes the environment. Its tool calls are recorded as the transcript.', nodes: ['agent', 'env'], edges: [['agent', 'env']] },
      { caption: 'Graders look at the final state, not the message, and at forbidden actions in the transcript.', nodes: ['env', 'grade'], edges: [['env', 'grade']] },
      { caption: 'Eight trials per task give a pass rate, pass@k and pass^k: capable, and reliable.', nodes: ['grade', 'report'], edges: [['grade', 'report']] },
    ],
  },
  'aip-durable-agents': {
    title: 'A durable run that survives a crash',
    nodes: [
      n('run', 'Run starts', 0, 0, 'client'),
      n('step', 'Next step', 1, 0, 'service'),
      n('side', 'Side effect + key', 2, 0, 'queue'),
      n('ck', 'Checkpoint', 3, 0, 'store'),
      n('appr', 'Approval gate', 1, 1, 'edge'),
      n('human', 'Reviewer', 2, 1, 'client'),
    ],
    edges: [['run', 'step'], ['step', 'side'], ['side', 'ck'], ['step', 'appr'], ['appr', 'human']],
    steps: [
      { caption: 'On start, load the checkpoint and continue from the next unfinished step.', nodes: ['run', 'step'], edges: [['run', 'step']] },
      { caption: 'A risky step computes its exact action and stops at the gate. The pending action is saved, nothing runs.', nodes: ['step', 'appr'], edges: [['step', 'appr']] },
      { caption: 'A reviewer approves a digest of that exact action, minutes or days later. A changed action needs a new approval.', nodes: ['appr', 'human'], edges: [['appr', 'human']] },
      { caption: 'The step runs its side effect with an idempotency key, so a repeat after a crash does nothing.', nodes: ['step', 'side'], edges: [['step', 'side']] },
      { caption: 'The checkpoint is written atomically. A crash before this point just reruns the step safely.', nodes: ['side', 'ck'], edges: [['side', 'ck']] },
    ],
  },
  'aip-deploy-models': {
    title: 'Serving a model on your own GPUs',
    nodes: [
      n('client', 'Clients', 0, 0, 'client'),
      n('gw', 'Gateway', 1, 0, 'edge'),
      n('q', 'Requests in flight', 2, 0, 'queue'),
      n('rep', 'GPU replicas', 3, 0, 'service'),
      n('scaler', 'Autoscaler', 2, 1, 'service'),
      n('store', 'Model store', 3, 1, 'store'),
    ],
    edges: [['client', 'gw'], ['gw', 'q'], ['q', 'rep'], ['q', 'scaler'], ['scaler', 'rep'], ['store', 'rep']],
    steps: [
      { caption: 'Requests reach a gateway that authenticates, rate-limits and routes them.', nodes: ['client', 'gw'], edges: [['client', 'gw']] },
      { caption: 'The number of requests in flight is the real load signal. CPU use is not.', nodes: ['gw', 'q'], edges: [['gw', 'q']] },
      { caption: 'Replicas hold the model in GPU memory and serve a measured number of concurrent requests each.', nodes: ['q', 'rep'], edges: [['q', 'rep']] },
      { caption: 'The autoscaler divides work in flight by per-replica capacity, within a minimum and a maximum.', nodes: ['q', 'scaler'], edges: [['q', 'scaler']] },
      { caption: 'A new replica pulls weights from the model store and takes minutes to be ready, so scale-down waits.', nodes: ['store', 'rep', 'scaler'], edges: [['store', 'rep'], ['scaler', 'rep']] },
    ],
  },
  'design-url-shortener': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('lb', 'Load balancer', 1, 0, 'edge'),
      n('api', 'API servers', 2, 0, 'service'),
      n('cache', 'Cache (Redis)', 3, 0, 'store'),
      n('idgen', 'ID generator', 2, 1, 'service'),
      n('db', 'Database', 3, 1, 'store'),
    ],
    edges: [['client', 'lb'], ['lb', 'api'], ['api', 'cache'], ['api', 'idgen'], ['api', 'db']],
    steps: [
      { caption: 'Create: the client sends the long URL to POST /links through the load balancer.', nodes: ['client', 'lb', 'api'], edges: [['client', 'lb'], ['lb', 'api']] },
      { caption: 'The server asks for a unique id (a counter or a reserved range) and encodes it in base62 to get the short code. Unique ids mean two servers can never produce the same code.', nodes: ['api', 'idgen'], edges: [['api', 'idgen']] },
      { caption: 'The code and long URL are stored in the database. Writes are rare compared with reads.', nodes: ['api', 'db'], edges: [['api', 'db']] },
      { caption: 'Redirect: GET /abc reaches an API server, which checks the cache first. Popular links are served here.', nodes: ['client', 'lb', 'api', 'cache'], edges: [['client', 'lb'], ['lb', 'api'], ['api', 'cache']] },
      { caption: 'On a cache miss the server reads the database, fills the cache and answers with a 302 redirect.', nodes: ['api', 'db', 'cache'], edges: [['api', 'db'], ['api', 'cache']] },
    ],
  },
  'design-pastebin': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('lb', 'Load balancer', 1, 0, 'edge'),
      n('write', 'Write API', 2, 0, 'service'),
      n('meta', 'Metadata DB', 3, 0, 'store'),
      n('read', 'Read API', 2, 1, 'service'),
      n('store', 'Object storage', 3, 1, 'store'),
      n('cdn', 'CDN / cache', 1, 1, 'edge'),
    ],
    edges: [['client', 'lb'], ['lb', 'write'], ['write', 'meta'], ['write', 'store'], ['lb', 'read'], ['read', 'meta'], ['read', 'store'], ['client', 'cdn']],
    steps: [
      { caption: 'Create: the client posts the text to the Write API.', nodes: ['client', 'lb', 'write'], edges: [['client', 'lb'], ['lb', 'write']] },
      { caption: 'The paste content goes to cheap object storage. A small record (key, expiry, owner, storage path) goes to the database.', nodes: ['write', 'meta', 'store'], edges: [['write', 'meta'], ['write', 'store']] },
      { caption: 'Read: popular pastes are immutable, so the CDN or cache can serve them without touching the servers.', nodes: ['client', 'cdn'], edges: [['client', 'cdn']] },
      { caption: 'On a miss the Read API looks up the metadata, checks the expiry and streams the content from object storage.', nodes: ['lb', 'read', 'meta', 'store'], edges: [['lb', 'read'], ['read', 'meta'], ['read', 'store']] },
    ],
  },
  'design-twitter-timeline': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('write', 'Write API', 1, 0, 'service'),
      n('fanout', 'Fan-out service', 2, 0, 'queue'),
      n('timeline', 'Timeline cache', 3, 0, 'store'),
      n('read', 'Read API', 1, 1, 'service'),
      n('posts', 'Posts DB', 2, 1, 'store'),
    ],
    edges: [['client', 'write'], ['write', 'posts'], ['write', 'fanout'], ['fanout', 'timeline'], ['client', 'read'], ['read', 'timeline'], ['read', 'posts']],
    steps: [
      { caption: 'A user posts. The Write API stores the post in the posts database.', nodes: ['client', 'write', 'posts'], edges: [['client', 'write'], ['write', 'posts']] },
      { caption: 'The post is sent to the fan-out service, which runs asynchronously so the user does not wait.', nodes: ['write', 'fanout'], edges: [['write', 'fanout']] },
      { caption: 'Fan-out on write: the post id is pushed into each follower\'s cached timeline. Reading later is a single cache lookup.', nodes: ['fanout', 'timeline'], edges: [['fanout', 'timeline']] },
      { caption: 'Read: the client asks for its timeline and the Read API returns the precomputed list from the cache.', nodes: ['client', 'read', 'timeline'], edges: [['client', 'read'], ['read', 'timeline']] },
      { caption: 'Hybrid: for accounts with millions of followers, skip the fan-out and merge their recent posts from the database at read time.', nodes: ['read', 'posts', 'timeline'], edges: [['read', 'posts'], ['read', 'timeline']] },
    ],
  },
  'design-web-crawler': {
    nodes: [
      n('seed', 'Seed URLs', 0, 0, 'client'),
      n('frontier', 'URL frontier', 1, 0, 'queue'),
      n('fetch', 'Fetchers', 2, 0, 'service'),
      n('parse', 'Parser', 3, 0, 'service'),
      n('seen', 'Seen filter', 3, 1, 'store'),
      n('store', 'Page store', 2, 1, 'store'),
      n('dns', 'DNS cache', 1, 1, 'edge'),
    ],
    edges: [['seed', 'frontier'], ['frontier', 'fetch'], ['fetch', 'dns'], ['fetch', 'parse'], ['parse', 'seen'], ['parse', 'store'], ['seen', 'frontier']],
    steps: [
      { caption: 'Start with seed URLs in the frontier, a queue with one lane per host so each site can be fetched politely.', nodes: ['seed', 'frontier'], edges: [['seed', 'frontier']] },
      { caption: 'Fetchers take a URL, respect robots.txt and per-host delays, and resolve the host through a DNS cache.', nodes: ['frontier', 'fetch', 'dns'], edges: [['frontier', 'fetch'], ['fetch', 'dns']] },
      { caption: 'The parser extracts text and links. The page content is saved to the page store.', nodes: ['fetch', 'parse', 'store'], edges: [['fetch', 'parse'], ['parse', 'store']] },
      { caption: 'Each link is normalised and checked against the seen filter (a set or Bloom filter) so no page is queued twice.', nodes: ['parse', 'seen'], edges: [['parse', 'seen']] },
      { caption: 'New links go back to the frontier and the loop continues.', nodes: ['seen', 'frontier'], edges: [['seen', 'frontier']] },
    ],
  },
  'design-mint': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('api', 'API', 1, 0, 'service'),
      n('queue', 'Task queue', 2, 0, 'queue'),
      n('worker', 'Account workers', 3, 0, 'service'),
      n('bank', 'Bank APIs', 3, 1, 'edge'),
      n('db', 'Transactions DB', 2, 1, 'store'),
      n('analyze', 'Categorise and budgets', 1, 1, 'service'),
    ],
    edges: [['client', 'api'], ['api', 'queue'], ['queue', 'worker'], ['worker', 'bank'], ['worker', 'db'], ['db', 'analyze'], ['analyze', 'api']],
    steps: [
      { caption: 'The user links an account. The API puts an extraction task on a queue and returns straight away.', nodes: ['client', 'api', 'queue'], edges: [['client', 'api'], ['api', 'queue']] },
      { caption: 'A worker picks up the task and calls the bank API. Failures retry with backoff, and the task is safe to repeat.', nodes: ['queue', 'worker', 'bank'], edges: [['queue', 'worker'], ['worker', 'bank']] },
      { caption: 'Transactions are upserted by their external id, so a re-sync never creates duplicates. The table is sharded by user id.', nodes: ['worker', 'db'], edges: [['worker', 'db']] },
      { caption: 'A separate step categorises transactions and recomputes budgets from the stored data.', nodes: ['db', 'analyze'], edges: [['db', 'analyze']] },
      { caption: 'The API reads the precomputed results for the user\'s dashboard.', nodes: ['analyze', 'api', 'client'], edges: [['analyze', 'api'], ['client', 'api']] },
    ],
  },
  'design-social-graph': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('api', 'Search API', 1, 0, 'service'),
      n('lookup', 'Lookup service', 2, 0, 'service'),
      n('a', 'Person server A', 3, 0, 'store'),
      n('b', 'Person server B', 3, 1, 'store'),
    ],
    edges: [['client', 'api'], ['api', 'lookup'], ['lookup', 'a'], ['lookup', 'b']],
    steps: [
      { caption: 'A user asks for the shortest path between two people.', nodes: ['client', 'api'], edges: [['client', 'api']] },
      { caption: 'The API runs a breadth-first search, keeping a visited set so it never loops through the same person.', nodes: ['api', 'lookup'], edges: [['api', 'lookup']] },
      { caption: 'The lookup service maps each person id to the server that holds their friend list.', nodes: ['lookup', 'a', 'b'], edges: [['lookup', 'a'], ['lookup', 'b']] },
      { caption: 'Searching from both people at once and meeting in the middle visits far fewer nodes than one long search.', nodes: ['api', 'a', 'b'], edges: [['lookup', 'a'], ['lookup', 'b']] },
    ],
  },
  'design-query-cache': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('api', 'Query API', 1, 0, 'service'),
      n('ring', 'Cache cluster (consistent hashing)', 2, 0, 'store'),
      n('search', 'Search backend', 2, 1, 'service'),
      n('index', 'Index', 3, 1, 'store'),
    ],
    edges: [['client', 'api'], ['api', 'ring'], ['api', 'search'], ['search', 'index']],
    steps: [
      { caption: 'A query arrives at the Query API.', nodes: ['client', 'api'], edges: [['client', 'api']] },
      { caption: 'The API hashes the query to pick one cache node on the ring. Adding or removing nodes moves only a small share of keys.', nodes: ['api', 'ring'], edges: [['api', 'ring']] },
      { caption: 'Hit: popular queries are answered from the cache. Query popularity is heavily skewed, so a small cache serves a large share.', nodes: ['ring', 'api', 'client'], edges: [['api', 'ring'], ['client', 'api']] },
      { caption: 'Miss: run the search against the index, then store the result with a TTL matched to how fast the index changes.', nodes: ['api', 'search', 'index', 'ring'], edges: [['api', 'search'], ['search', 'index'], ['api', 'ring']] },
    ],
  },
  'design-sales-rank': {
    nodes: [
      n('events', 'Sales events', 0, 0, 'client'),
      n('log', 'Raw log store', 1, 0, 'store'),
      n('batch', 'Batch job (map-reduce)', 2, 0, 'service'),
      n('serving', 'Serving table', 3, 0, 'store'),
      n('api', 'Read API', 3, 1, 'service'),
      n('client', 'Client', 2, 1, 'client'),
    ],
    edges: [['events', 'log'], ['log', 'batch'], ['batch', 'serving'], ['api', 'serving'], ['client', 'api']],
    steps: [
      { caption: 'Every purchase is appended to a raw log. Appending is cheap and never blocks the sale.', nodes: ['events', 'log'], edges: [['events', 'log']] },
      { caption: 'Periodically a batch job reads the log. The map step emits (category, product, 1) for each sale.', nodes: ['log', 'batch'], edges: [['log', 'batch']] },
      { caption: 'The reduce step sums sales per product and sorts within each category to produce ranks.', nodes: ['batch'], edges: [] },
      { caption: 'Results are written to a serving table so reads are a simple indexed lookup.', nodes: ['batch', 'serving'], edges: [['batch', 'serving']] },
      { caption: 'The Read API answers rank requests from the serving table. Ranks may be a few minutes stale, which is acceptable.', nodes: ['client', 'api', 'serving'], edges: [['client', 'api'], ['api', 'serving']] },
    ],
  },
  'design-scale-aws': {
    nodes: [
      n('user', 'Users', 0, 0, 'client'),
      n('dns', 'DNS (Route 53)', 1, 0, 'edge'),
      n('cdn', 'CDN + static storage', 2, 0, 'edge'),
      n('alb', 'Load balancer', 3, 0, 'edge'),
      n('web', 'Auto-scaled web servers', 3, 1, 'service'),
      n('cache', 'Cache', 2, 1, 'store'),
      n('db', 'Database primary + replicas', 1, 1, 'store'),
      n('queue', 'Queue + workers', 0, 1, 'queue'),
    ],
    edges: [['user', 'dns'], ['dns', 'cdn'], ['dns', 'alb'], ['alb', 'web'], ['web', 'cache'], ['web', 'db'], ['web', 'queue']],
    steps: [
      { caption: 'One user, one server: everything on a single box. Fine at first, but it is a single point of failure.', nodes: ['user', 'web'], edges: [] },
      { caption: 'Split the tiers: a separate database, and DNS pointing at the app.', nodes: ['user', 'dns', 'web', 'db'], edges: [['user', 'dns'], ['web', 'db']] },
      { caption: 'Serve static files from a CDN so servers only handle dynamic work.', nodes: ['dns', 'cdn'], edges: [['dns', 'cdn']] },
      { caption: 'Make the web tier stateless, add a load balancer and let it auto scale.', nodes: ['dns', 'alb', 'web'], edges: [['dns', 'alb'], ['alb', 'web']] },
      { caption: 'Add a cache for hot reads and read replicas for the database.', nodes: ['web', 'cache', 'db'], edges: [['web', 'cache'], ['web', 'db']] },
      { caption: 'Move slow work to a queue with workers, so requests stay fast under load.', nodes: ['web', 'queue'], edges: [['web', 'queue']] },
    ],
  },
  'http-web': {
    nodes: [
      n('browser', 'Browser', 0, 0, 'client'),
      n('dns', 'DNS', 1, 0, 'edge'),
      n('proxy', 'Proxy / load balancer', 2, 0, 'edge'),
      n('app', 'Spring Boot app', 3, 0, 'service'),
      n('db', 'Database', 3, 1, 'store'),
    ],
    edges: [['browser', 'dns'], ['browser', 'proxy'], ['proxy', 'app'], ['app', 'db']],
    steps: [
      { caption: 'The browser needs an address for example.com, so it asks DNS and gets an IP.', nodes: ['browser', 'dns'], edges: [['browser', 'dns']] },
      { caption: 'It opens a connection (TCP, then TLS) and sends an HTTP request: a method, a path, headers and maybe a body.', nodes: ['browser', 'proxy'], edges: [['browser', 'proxy']] },
      { caption: 'The proxy or load balancer ends TLS and forwards the request to one healthy application instance.', nodes: ['proxy', 'app'], edges: [['proxy', 'app']] },
      { caption: 'Your code runs: it validates the request, queries the database and builds a response.', nodes: ['app', 'db'], edges: [['app', 'db']] },
      { caption: 'The response (a status code, headers, a body) travels back the same way. Status codes tell the client what happened.', nodes: ['browser', 'proxy', 'app'], edges: [['app', 'proxy'], ['proxy', 'browser']] },
    ],
  },
  'di-ioc': {
    nodes: [
      n('config', 'Annotations / config', 0, 0, 'edge'),
      n('container', 'Spring container', 1, 0, 'service'),
      n('repo', 'OrderRepository bean', 2, 0, 'store'),
      n('svc', 'OrderService bean', 2, 1, 'service'),
      n('ctrl', 'OrderController bean', 1, 1, 'service'),
    ],
    edges: [['config', 'container'], ['container', 'repo'], ['container', 'svc'], ['container', 'ctrl'], ['repo', 'svc'], ['svc', 'ctrl']],
    steps: [
      { caption: 'At startup Spring scans for classes marked @Component, @Service, @Repository and @Controller and records them as bean definitions.', nodes: ['config', 'container'], edges: [['config', 'container']] },
      { caption: 'It creates beans in dependency order. The repository has no dependencies, so it is created first.', nodes: ['container', 'repo'], edges: [['container', 'repo']] },
      { caption: 'The service needs a repository in its constructor, so the container passes in the repository bean it already built.', nodes: ['repo', 'svc'], edges: [['repo', 'svc']] },
      { caption: 'The controller receives the service the same way. You never call new: the container wires the graph.', nodes: ['svc', 'ctrl'], edges: [['svc', 'ctrl']] },
      { caption: 'If a dependency is missing or ambiguous, startup fails with a message naming the bean. That is the common error to read first.', nodes: ['container'], edges: [] },
    ],
  },
  'rest-api': {
    nodes: [
      n('client', 'HTTP client', 0, 0, 'client'),
      n('servlet', 'DispatcherServlet', 1, 0, 'edge'),
      n('mapping', 'Handler mapping', 2, 0, 'service'),
      n('ctrl', 'Controller method', 3, 0, 'service'),
      n('conv', 'Message converter (JSON)', 2, 1, 'service'),
      n('svc', 'Service layer', 3, 1, 'service'),
    ],
    edges: [['client', 'servlet'], ['servlet', 'mapping'], ['servlet', 'ctrl'], ['ctrl', 'svc'], ['servlet', 'conv']],
    steps: [
      { caption: 'Every request enters one front controller, the DispatcherServlet.', nodes: ['client', 'servlet'], edges: [['client', 'servlet']] },
      { caption: 'It asks the handler mapping which controller method matches the HTTP method and path.', nodes: ['servlet', 'mapping'], edges: [['servlet', 'mapping']] },
      { caption: 'Arguments are prepared: path variables, query parameters and the JSON body converted into your Java object and validated.', nodes: ['servlet', 'conv'], edges: [['servlet', 'conv']] },
      { caption: 'The controller method runs and delegates to the service layer. It should stay thin.', nodes: ['servlet', 'ctrl', 'svc'], edges: [['servlet', 'ctrl'], ['ctrl', 'svc']] },
      { caption: 'The returned object is converted to JSON and sent with a status code. Exceptions are mapped to error responses by @ControllerAdvice.', nodes: ['servlet', 'conv', 'client'], edges: [['servlet', 'conv'], ['servlet', 'client']] },
    ],
  },
  'transactions': {
    nodes: [
      n('caller', 'Caller', 0, 0, 'client'),
      n('proxy', 'Transactional proxy', 1, 0, 'edge'),
      n('bean', 'OrderService.place()', 2, 0, 'service'),
      n('repo', 'Repositories', 3, 0, 'service'),
      n('db', 'Database', 3, 1, 'store'),
    ],
    edges: [['caller', 'proxy'], ['proxy', 'bean'], ['bean', 'repo'], ['repo', 'db']],
    steps: [
      { caption: 'The caller does not hold your bean, it holds a proxy that Spring wrapped around it.', nodes: ['caller', 'proxy'], edges: [['caller', 'proxy']] },
      { caption: 'The proxy begins a transaction (borrows a connection, turns off auto-commit) and then calls your method.', nodes: ['proxy', 'bean'], edges: [['proxy', 'bean']] },
      { caption: 'All repository calls inside the method use the same connection, so they belong to one transaction.', nodes: ['bean', 'repo', 'db'], edges: [['bean', 'repo'], ['repo', 'db']] },
      { caption: 'If the method returns normally the proxy commits; on a RuntimeException it rolls everything back (checked exceptions commit by default).', nodes: ['proxy', 'db'], edges: [['proxy', 'db']] },
      { caption: 'A call from one method to another method of the same class bypasses the proxy, so its @Transactional is ignored: the self-invocation trap.', nodes: ['bean'], edges: [] },
    ],
  },
  'jpa-fetching': {
    nodes: [
      n('app', 'Your code', 0, 0, 'client'),
      n('em', 'Persistence context', 1, 0, 'service'),
      n('db', 'Database', 2, 0, 'store'),
    ],
    edges: [['app', 'em'], ['em', 'db']],
    steps: [
      { caption: 'findAll() on 100 orders runs one query: select * from orders. That is query number 1.', nodes: ['app', 'em', 'db'], edges: [['app', 'em'], ['em', 'db']] },
      { caption: 'The loop calls order.getCustomer().getName(). Customer is lazy, so Hibernate loads it on first access.', nodes: ['app', 'em'], edges: [['app', 'em']] },
      { caption: 'Each of the 100 orders triggers its own select from customers where id = ?. That is 100 more queries: the N+1 problem.', nodes: ['em', 'db'], edges: [['em', 'db']] },
      { caption: 'Fix: tell the query what you need, with a fetch join or an entity graph, so the orders and customers arrive in one query.', nodes: ['app', 'em', 'db'], edges: [['app', 'em'], ['em', 'db']] },
      { caption: 'Always count the queries when you test a list endpoint. The SQL log shows the pattern at once.', nodes: ['db'], edges: [] },
    ],
  },
  'auth-methods': {
    nodes: [
      n('user', 'User (browser)', 0, 0, 'client'),
      n('app', 'Your app (client)', 1, 0, 'service'),
      n('idp', 'Identity provider', 2, 0, 'edge'),
      n('api', 'Resource API', 3, 0, 'service'),
    ],
    edges: [['user', 'app'], ['user', 'idp'], ['app', 'idp'], ['app', 'api']],
    steps: [
      { caption: 'The user clicks Sign in. The app redirects the browser to the identity provider with a client id, scopes and a PKCE challenge.', nodes: ['user', 'app', 'idp'], edges: [['user', 'app'], ['user', 'idp']] },
      { caption: 'The user logs in at the provider and approves the requested access. Your app never sees the password.', nodes: ['user', 'idp'], edges: [['user', 'idp']] },
      { caption: 'The provider redirects back to your app with a short-lived authorisation code.', nodes: ['user', 'app'], edges: [['user', 'app']] },
      { caption: 'Your app exchanges the code (plus the PKCE verifier) for an access token directly with the provider.', nodes: ['app', 'idp'], edges: [['app', 'idp']] },
      { caption: 'The app calls the API with the access token. The API validates it and checks the scopes before answering.', nodes: ['app', 'api'], edges: [['app', 'api']] },
    ],
  },
  'security-jwt': {
    nodes: [
      n('client', 'Client', 0, 0, 'client'),
      n('filter', 'JWT filter', 1, 0, 'edge'),
      n('ctx', 'SecurityContext', 2, 0, 'store'),
      n('authz', 'Authorisation rules', 3, 0, 'edge'),
      n('ctrl', 'Controller', 3, 1, 'service'),
    ],
    edges: [['client', 'filter'], ['filter', 'ctx'], ['ctx', 'authz'], ['authz', 'ctrl']],
    steps: [
      { caption: 'The request arrives with Authorization: Bearer <token>. It passes through the security filter chain before any controller.', nodes: ['client', 'filter'], edges: [['client', 'filter']] },
      { caption: 'The filter verifies the signature, the expiry, the issuer and the audience. Any failure ends the request with 401.', nodes: ['filter'], edges: [] },
      { caption: 'On success it builds an Authentication (user and authorities) and stores it in the SecurityContext for this request.', nodes: ['filter', 'ctx'], edges: [['filter', 'ctx']] },
      { caption: 'Authorisation rules (URL patterns, @PreAuthorize) read the authorities. A missing authority gives 403.', nodes: ['ctx', 'authz'], edges: [['ctx', 'authz']] },
      { caption: 'Only now does the controller run, and it can read the current user from the context.', nodes: ['authz', 'ctrl'], edges: [['authz', 'ctrl']] },
    ],
  },
  'caching': {
    nodes: [
      n('app', 'Service', 0, 0, 'service'),
      n('cache', 'Cache', 1, 0, 'store'),
      n('db', 'Database', 2, 0, 'store'),
    ],
    edges: [['app', 'cache'], ['app', 'db']],
    steps: [
      { caption: 'Read: the service checks the cache first with the key.', nodes: ['app', 'cache'], edges: [['app', 'cache']] },
      { caption: 'Hit: the value is returned at once and the database is not touched.', nodes: ['app', 'cache'], edges: [['app', 'cache']] },
      { caption: 'Miss: the service reads the database, the source of truth.', nodes: ['app', 'db'], edges: [['app', 'db']] },
      { caption: 'It stores the result in the cache with a TTL, then returns it. The next read is a hit.', nodes: ['app', 'cache'], edges: [['app', 'cache']] },
      { caption: 'Write: update the database first, then delete the cache entry so the next read reloads fresh data.', nodes: ['app', 'db', 'cache'], edges: [['app', 'db'], ['app', 'cache']] },
    ],
  },
  'messaging-kafka': {
    nodes: [
      n('prod', 'Producer', 0, 0, 'service'),
      n('p0', 'Partition 0', 1, 0, 'queue'),
      n('p1', 'Partition 1', 1, 1, 'queue'),
      n('c0', 'Consumer A (group g1)', 2, 0, 'service'),
      n('c1', 'Consumer B (group g1)', 2, 1, 'service'),
    ],
    edges: [['prod', 'p0'], ['prod', 'p1'], ['p0', 'c0'], ['p1', 'c1']],
    steps: [
      { caption: 'A topic is split into partitions. The producer picks the partition from the message key, so all events for one key stay in order.', nodes: ['prod', 'p0', 'p1'], edges: [['prod', 'p0'], ['prod', 'p1']] },
      { caption: 'Each partition is an append-only log. Messages get increasing offsets and are kept for the retention period, not deleted when read.', nodes: ['p0', 'p1'], edges: [] },
      { caption: 'Consumers in the same group split the partitions: each partition is read by exactly one consumer of the group.', nodes: ['p0', 'c0', 'p1', 'c1'], edges: [['p0', 'c0'], ['p1', 'c1']] },
      { caption: 'Each consumer commits the offset it has processed. After a restart it continues from the committed offset.', nodes: ['c0', 'c1'], edges: [] },
      { caption: 'Another group gets its own copy of the stream. More consumers than partitions leaves some idle.', nodes: ['p0', 'p1'], edges: [] },
    ],
  },
  'kafka-delivery': {
    nodes: [
      n('svc', 'Order service', 0, 0, 'service'),
      n('db', 'DB: orders + outbox', 1, 0, 'store'),
      n('relay', 'Outbox relay', 2, 0, 'service'),
      n('topic', 'Kafka topic', 3, 0, 'queue'),
      n('cons', 'Idempotent consumer', 3, 1, 'service'),
    ],
    edges: [['svc', 'db'], ['db', 'relay'], ['relay', 'topic'], ['topic', 'cons']],
    steps: [
      { caption: 'Problem: saving an order and publishing an event are two systems, so one can succeed while the other fails.', nodes: ['svc', 'db', 'topic'], edges: [] },
      { caption: 'Outbox: in ONE database transaction, write the order row and an outbox row describing the event.', nodes: ['svc', 'db'], edges: [['svc', 'db']] },
      { caption: 'A relay reads unsent outbox rows and publishes them to Kafka, then marks them sent. A crash means a re-publish, never a loss.', nodes: ['db', 'relay', 'topic'], edges: [['db', 'relay'], ['relay', 'topic']] },
      { caption: 'Delivery is therefore at-least-once: the same event can arrive twice.', nodes: ['topic', 'cons'], edges: [['topic', 'cons']] },
      { caption: 'The consumer records processed event ids (or uses an idempotent write), so duplicates are harmless.', nodes: ['cons'], edges: [] },
    ],
  },
  'resilience': {
    nodes: [
      n('caller', 'Caller', 0, 0, 'client'),
      n('breaker', 'Circuit breaker', 1, 0, 'edge'),
      n('dep', 'Remote dependency', 2, 0, 'service'),
      n('fallback', 'Fallback', 1, 1, 'service'),
    ],
    edges: [['caller', 'breaker'], ['breaker', 'dep'], ['breaker', 'fallback']],
    steps: [
      { caption: 'Closed: calls pass through to the dependency and the breaker counts failures.', nodes: ['caller', 'breaker', 'dep'], edges: [['caller', 'breaker'], ['breaker', 'dep']] },
      { caption: 'The dependency starts timing out. Failures reach the threshold, so the breaker opens.', nodes: ['breaker', 'dep'], edges: [['breaker', 'dep']] },
      { caption: 'Open: calls fail immediately and the fallback answers. No threads wait and the dependency gets room to recover.', nodes: ['caller', 'breaker', 'fallback'], edges: [['caller', 'breaker'], ['breaker', 'fallback']] },
      { caption: 'After a cool-down the breaker goes half-open and lets one trial call through.', nodes: ['breaker', 'dep'], edges: [['breaker', 'dep']] },
      { caption: 'If the trial succeeds the breaker closes; if it fails the breaker opens again for another cool-down.', nodes: ['caller', 'breaker'], edges: [['caller', 'breaker']] },
    ],
  },
  'ci-cd-pipelines': {
    nodes: [
      n('dev', 'Push / pull request', 0, 0, 'client'),
      n('build', 'Build + unit tests', 1, 0, 'service'),
      n('image', 'Image registry', 2, 0, 'store'),
      n('stage', 'Staging', 3, 0, 'service'),
      n('prod', 'Production', 3, 1, 'service'),
    ],
    edges: [['dev', 'build'], ['build', 'image'], ['image', 'stage'], ['stage', 'prod']],
    steps: [
      { caption: 'Every push triggers the pipeline. The build compiles and runs the fast tests; a failure stops everything.', nodes: ['dev', 'build'], edges: [['dev', 'build']] },
      { caption: 'The build produces one immutable artefact (a container image tagged with the commit) and pushes it to the registry.', nodes: ['build', 'image'], edges: [['build', 'image']] },
      { caption: 'The same image is deployed to staging, where integration and smoke tests run against it.', nodes: ['image', 'stage'], edges: [['image', 'stage']] },
      { caption: 'Promotion to production deploys that exact image, often gradually (rolling or canary) with health checks.', nodes: ['stage', 'prod'], edges: [['stage', 'prod']] },
      { caption: 'If health checks or error rates degrade, roll back to the previous image. Secrets come from the platform, never from the repository.', nodes: ['prod'], edges: [] },
    ],
  },
};

/**
 * The Marketplace as it grows, one step per phase. Nodes that exist so far are lit; the arrows lit are the calls
 * that exist at that point (a later phase replaces some, such as the client calling the monolith directly).
 */
function growth(): Diagram {
  const nodes: DiagramNode[] = [
    n('client', 'Browser and apps', 0, 1, 'client'),
    n('nginx', 'nginx edge', 1, 1, 'edge'),
    n('gateway', 'Gateway', 2, 1, 'edge'),
    n('market', 'Marketplace monolith', 3, 1, 'service'),
    n('payments', 'Payments service', 4, 0, 'service'),
    n('psp', 'Payment provider', 5, 0, 'client'),
    n('idp', 'Sign-in provider', 3, 0, 'client'),
    n('k8s', 'CI/CD and Kubernetes', 1, 0, 'edge'),
    n('pg', 'PostgreSQL', 3, 2, 'store'),
    n('search', 'Search index', 2, 2, 'store'),
    n('redis', 'Redis cache', 4, 2, 'store'),
    n('mongo', 'MongoDB reviews', 2, 3, 'store'),
    n('kafka', 'Kafka events', 4, 3, 'queue'),
    n('rabbit', 'RabbitMQ jobs', 5, 3, 'queue'),
    n('worker', 'Workers', 5, 2, 'service'),
    n('s3', 'Object storage', 0, 3, 'store'),
    n('lambda', 'Thumbnail function', 1, 3, 'service'),
    n('obs', 'Metrics, traces, alerts', 3, 4, 'edge'),
  ];
  type E = [string, string];
  const phases: { caption: string; add: string[]; edges: E[]; drop?: E[] }[] = [
    { caption: 'Phase 0, kickoff: one Go program, a domain model, config, logging and clean shutdown. Everything lives in one process.', add: ['client', 'market'], edges: [['client', 'market']] },
    { caption: 'Phase 1, identity: sign-up, login, roles and a sign-in provider. Still one program; the users now need a database.', add: ['idp'], edges: [['market', 'idp']] },
    { caption: 'Phase 2, catalog: PostgreSQL holds products and users, with migrations, constraints and a GraphQL view.', add: ['pg'], edges: [['market', 'pg']] },
    { caption: 'Phase 3, search and cache: a search index for ranked results, Redis for hot reads, MongoDB for reviews.', add: ['search', 'redis', 'mongo'], edges: [['market', 'search'], ['market', 'redis'], ['market', 'mongo']] },
    { caption: 'Phase 4, cart and orders: transactions, locks and idempotency keys make checkout safe. No new box; the rules live in PostgreSQL.', add: [], edges: [['market', 'pg']] },
    { caption: 'Phase 5, payments: a provider is called with idempotent requests, answers by signed webhook, and an outbox keeps the change and its event together.', add: ['psp'], edges: [['market', 'psp']] },
    { caption: 'Phase 6, events: order events go to Kafka, jobs to RabbitMQ, and workers send mail and reserve stock.', add: ['kafka', 'rabbit', 'worker'], edges: [['market', 'kafka'], ['market', 'rabbit'], ['rabbit', 'worker'], ['kafka', 'worker']] },
    { caption: 'Phase 7, realtime and files: order tracking streams over SSE, and sellers upload images straight to object storage.', add: ['s3'], edges: [['client', 's3'], ['market', 's3']] },
    { caption: 'Phase 8, scale: nginx balances several instances, with rate limits, timeouts and a breaker around the provider.', add: ['nginx'], edges: [['client', 'nginx'], ['nginx', 'market']], drop: [['client', 'market']] },
    { caption: 'Phase 9, services: payments is split out behind gRPC, a gateway fronts everything, and services prove identity with mTLS.', add: ['gateway', 'payments'], edges: [['nginx', 'gateway'], ['gateway', 'market'], ['gateway', 'payments'], ['payments', 'psp']], drop: [['nginx', 'market'], ['market', 'psp']] },
    { caption: 'Phase 10, observability: structured logs, metrics, traces across both services, and alerts on the SLO burn rate.', add: ['obs'], edges: [['market', 'obs']] },
    { caption: 'Phase 11, ship it: a locked-down image, a pipeline, Kubernetes with safe rollouts, Terraform, flags and a serverless thumbnailer.', add: ['k8s', 'lambda'], edges: [['k8s', 'market'], ['s3', 'lambda']] },
  ];
  const active = new Set<string>();
  const live = new Map<string, E>();
  const key = (e: E) => `${e[0]}>${e[1]}`;
  const all = new Map<string, E>();
  const steps: DiagramStep[] = phases.map((phase) => {
    phase.add.forEach((id) => active.add(id));
    phase.drop?.forEach((e) => live.delete(key(e)));
    phase.edges.forEach((e) => {
      live.set(key(e), e);
      all.set(key(e), e);
    });
    phase.drop?.forEach((e) => all.set(key(e), e));
    return { caption: phase.caption, nodes: [...active], edges: [...live.values()] };
  });
  return { title: 'The system grows, phase by phase', reveal: true, nodes, edges: [...all.values()], steps };
}

export const marketArchitecture: Diagram = growth();
