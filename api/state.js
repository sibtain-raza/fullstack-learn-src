import { createStateHandler, defaultDeps } from './_lib/handlers.js';

// Reads and writes the synced data, only for a signed-in session.
export default createStateHandler(defaultDeps());
