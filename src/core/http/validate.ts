import { z } from 'zod';
import { HttpError } from './http-error.js';
import { zodFieldErrorCodes } from './field-errors.js';

/**
 * Parses request input with a zod schema, throwing a 400 with field errors on failure:
 * `details = { formErrors, fieldErrors, fieldErrorCodes }` (English reason + a code per field, same keys).
 */
export const parse = <T extends z.ZodType>(schema: T, input: unknown): z.infer<T> => {
  const result = schema.safeParse(input);
  if (!result.success) {
    const codes = zodFieldErrorCodes(result.error);
    throw HttpError.badRequest('Validation failed', {
      ...z.flattenError(result.error),
      ...(Object.keys(codes).length > 0 ? { fieldErrorCodes: codes } : {}),
    });
  }
  return result.data;
};
