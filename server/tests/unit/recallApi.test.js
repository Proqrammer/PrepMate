import './helpers/setEnv.js';
import { describe } from 'node:test';
import { recallCases } from '../helpers/recallCases.js';

process.env.ADMIN_EMAILS = 'recall.admin@example.com';

describe('recall API with the models in memory', () => {
  recallCases(async () => {
    const [{ default: request }, { app }, models, { useMemoryStore }, tokens] = await Promise.all([
      import('supertest'),
      import('../../src/app.js'),
      import('../../src/models/index.js'),
      import('./helpers/recallStore.js'),
      import('../../src/services/token.service.js'),
    ]);
    useMemoryStore();
    const user = async (name, role = 'user') => {
      const doc = await models.User.create({ name, email: `recall.${name}@example.com`, passwordHash: 'x'.repeat(60), role, emailVerified: true });
      return { id: doc.id, auth: `Bearer ${tokens.signAccessToken(doc.id)}` };
    };
    return { app, request, models, alice: await user('alice'), bob: await user('bob'), admin: await user('admin', 'admin') };
  });
});
