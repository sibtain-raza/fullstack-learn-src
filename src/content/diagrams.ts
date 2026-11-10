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
};
