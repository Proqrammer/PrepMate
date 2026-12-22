/**
 * Mongoose plugin: expose `id` instead of `_id`, drop `__v`, and remove any paths
 * marked with `private: true` in the schema definition.
 */
export const toJSONPlugin = (schema) => {
  const privatePaths = Object.entries(schema.paths)
    .filter(([, schemaType]) => schemaType.options?.private)
    .map(([pathName]) => pathName);

  const transform = (_doc, ret) => {
    if (ret._id !== undefined) {
      ret.id = String(ret._id);
      delete ret._id;
    }
    delete ret.__v;
    for (const pathName of privatePaths) {
      delete ret[pathName];
    }
    return ret;
  };

  schema.set('toJSON', { virtuals: false, transform });
  schema.set('toObject', { virtuals: false });
};
