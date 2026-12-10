import createHttpError from 'http-errors';
import multer from 'multer';

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const receiveAvatar = multer({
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
}).single('avatar');

export function uploadAvatar(req, res, next) {
  receiveAvatar(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      const status = error.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
      return next(createHttpError(status, error.message));
    }
    next(error);
  });
}
