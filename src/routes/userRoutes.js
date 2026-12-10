import { Router } from 'express';
import { updateUserAvatar } from '../controllers/userController.js';
import { authenticate } from '../middleware/authenticate.js';
import { uploadAvatar } from '../middleware/multer.js';

const userRoutes = Router();

userRoutes.patch(
  '/users/me/avatar',
  authenticate,
  uploadAvatar,
  updateUserAvatar,
);

export default userRoutes;
