// Imported first by every unit test so config/env.js sees a deterministic, offline configuration.
process.env.NODE_ENV = 'test';
process.env.AI_PROVIDER = 'mock';
process.env.AI_REQUEST_TIMEOUT_MS = '300';
process.env.AI_CONCURRENCY = '2';
