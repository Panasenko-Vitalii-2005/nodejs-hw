import bcrypt from 'bcrypt';
import createHttpError from 'http-errors';
import { isObjectIdOrHexString } from 'mongoose';
import { Session } from '../models/session.js';
import { User } from '../models/user.js';
import {
  clearSessionCookies,
  createSession,
  setSessionCookies,
} from '../services/auth.js';

const SALT_ROUNDS = 10;
const dummyPasswordHash = await bcrypt.hash('', SALT_ROUNDS);

export async function registerUser(req, res) {
  const { email, password } = req.body;

  if (await User.exists({ email })) {
    throw createHttpError(400, 'Email in use');
  }

  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  const user = new User({ email, password: passwordHash });

  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) {
      throw createHttpError(400, 'Email in use');
    }

    throw error;
  }

  const session = await createSession(user._id);
  setSessionCookies(res, session);
  res.status(201).json(user);
}

export async function loginUser(req, res) {
  const { email, password } = req.body;
  const user = await User.findOne({ email }).select('+password');
  const validPassword = await bcrypt.compare(
    password,
    user?.password ?? dummyPasswordHash,
  );

  if (!user || !validPassword) {
    throw createHttpError(401, 'Invalid credentials');
  }

  await Session.deleteMany({ userId: user._id });
  const session = await createSession(user._id);
  setSessionCookies(res, session);
  res.status(200).json(user);
}

export async function refreshUserSession(req, res) {
  const { sessionId, refreshToken } = req.cookies;

  if (
    typeof sessionId !== 'string' ||
    !isObjectIdOrHexString(sessionId) ||
    typeof refreshToken !== 'string'
  ) {
    throw createHttpError(401, 'Session not found');
  }

  const filter = { _id: sessionId, refreshToken };
  const session = await Session.findOne(filter);

  if (!session) {
    throw createHttpError(401, 'Session not found');
  }

  if (session.refreshTokenValidUntil.getTime() <= Date.now()) {
    await Session.deleteOne(filter);
    clearSessionCookies(res);
    throw createHttpError(401, 'Session token expired');
  }

  const { deletedCount } = await Session.deleteOne(filter);

  if (deletedCount === 0) {
    throw createHttpError(401, 'Session not found');
  }

  const newSession = await createSession(session.userId);
  setSessionCookies(res, newSession);
  res.status(200).json({ message: 'Session refreshed' });
}

export async function logoutUser(req, res) {
  const { sessionId } = req.cookies;

  if (typeof sessionId === 'string' && isObjectIdOrHexString(sessionId)) {
    await Session.deleteOne({ _id: sessionId });
  }

  clearSessionCookies(res);
  res.status(204).end();
}
