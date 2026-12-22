/**
 * Wraps an async Express handler so rejected promises reach the error middleware.
 * (Express 5 already forwards rejections, but keeping this makes intent explicit and
 * keeps controllers portable.)
 */
export const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};
