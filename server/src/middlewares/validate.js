import { ApiError } from '../utils/ApiError.js';

const formatIssues = (issues, location) =>
  issues.map((issue) => ({
    location,
    path: issue.path.map(String).join('.'),
    message: issue.message,
    code: issue.code,
  }));

/**
 * Validates request parts with zod schemas: validate({ params, query, body }).
 * Parsed (coerced, stripped) values are placed on req.validated.{params,query,body};
 * req.body is also replaced by the parsed body. Controllers read from req.validated.
 */
export const validate = (schemas) => (req, _res, next) => {
  const validated = { ...(req.validated || {}) };
  const issues = [];

  for (const location of ['params', 'query', 'body']) {
    const schema = schemas[location];
    if (!schema) continue;
    const result = schema.safeParse(req[location]);
    if (result.success) {
      validated[location] = result.data;
    } else {
      issues.push(...formatIssues(result.error.issues, location));
    }
  }

  if (issues.length) {
    const first = issues[0];
    const message = first.path ? `${first.path}: ${first.message}` : first.message;
    return next(ApiError.badRequest(message, issues));
  }

  req.validated = validated;
  if (validated.body !== undefined) req.body = validated.body;
  return next();
};
