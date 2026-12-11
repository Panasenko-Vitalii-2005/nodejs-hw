import createHttpError from 'http-errors';
import { User } from '../models/user.js';
import { saveFileToCloudinary } from '../utils/saveFileToCloudinary.js';

export async function updateUserAvatar(req, res) {
  if (!req.file) {
    throw createHttpError(400, 'No file');
  }

  const userId = req.user._id;
  let result;
  try {
    result = await saveFileToCloudinary(req.file.buffer, userId);
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      throw createHttpError(504, 'Avatar upload timed out');
    }
    throw createHttpError(502, 'Failed to upload avatar');
  }

  const user = await User.findByIdAndUpdate(
    userId,
    { $set: { avatar: result.secure_url } },
    { returnDocument: 'after' },
  );
  if (!user) {
    throw createHttpError(404, 'User not found');
  }

  res.status(200).json({ avatar: user.avatar });
}
