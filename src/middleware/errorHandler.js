import { HttpError } from 'http-errors';
import multer from 'multer';

/**
 * @param {unknown} err
 * @param {unknown} req
 * @param {{
 *   headersSent: boolean,
 *   status(code: number): { json(body: { message: string }): void },
 * }} res
 * @param {(err: unknown) => void} next
 */
export function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  if (err instanceof HttpError) {
    return res.status(err.status).json({ message: err.message || err.name });
  }

  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ message: err.message });
  }

  res.status(500).json({ message: 'Internal Server Error' });
}
