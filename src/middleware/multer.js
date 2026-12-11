import createHttpError from 'http-errors';
import multer from 'multer';

const MAX_FILE_SIZE = 2 * 1024 * 1024;
export const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE,
    files: 1,
    fields: 4,
    fieldSize: 1024,
  },
  fileFilter(req, file, callback) {
    if (!file.mimetype.startsWith('image/')) {
      return callback(createHttpError(415, 'Only images allowed'));
    }
    callback(null, true);
  },
});
