import { readFile } from 'node:fs/promises';
import bcrypt from 'bcrypt';
import Handlebars from 'handlebars';
import createHttpError from 'http-errors';
import jwt from 'jsonwebtoken';
import { isObjectIdOrHexString } from 'mongoose';
import { Session } from '../models/session.js';
import { User } from '../models/user.js';
import {
  clearSessionCookies,
  createSession,
  setSessionCookies,
} from '../services/auth.js';
import { sendEmail } from '../utils/sendMail.js';

const SALT_ROUNDS = 10;
const RESET_TOKEN_ALGORITHM = 'HS256';
const RESET_TOKEN_AUDIENCE = 'password-reset';
const RESET_TOKEN_LIFETIME = '15m';
const RESET_REQUEST_MESSAGE = 'Password reset email sent successfully';
const dummyPasswordHash = await bcrypt.hash('', SALT_ROUNDS);
const renderResetEmail = Handlebars.compile(
  await readFile(
    new URL('../templates/reset-password-email.html', import.meta.url),
    'utf8',
  ),
);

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

export async function requestResetEmail(req, res) {
  const { email } = req.body;
  const user = await User.findOne({ email }).select('email username');

  if (!user) {
    return res.status(200).json({ message: RESET_REQUEST_MESSAGE });
  }

  const token = jwt.sign(
    { sub: user.id, email: user.email },
    process.env.JWT_SECRET,
    {
      algorithm: RESET_TOKEN_ALGORITHM,
      audience: RESET_TOKEN_AUDIENCE,
      expiresIn: RESET_TOKEN_LIFETIME,
    },
  );
  const resetLink = new URL('/reset-password', process.env.FRONTEND_DOMAIN);
  if (!['https:', 'http:'].includes(resetLink.protocol)) {
    throw new Error('FRONTEND_DOMAIN must use HTTP or HTTPS');
  }
  resetLink.searchParams.set('token', token);

  const html = renderResetEmail({
    name: user.username || user.email,
    resetLink: resetLink.href,
  });

  req.log?.info(
    { event: 'password_reset_smtp_started' },
    'Password reset email SMTP send started',
  );

  let delivery;
  try {
    delivery = await sendEmail({
      from: process.env.SMTP_FROM,
      to: user.email,
      subject: 'Reset your password',
      html,
    });
  } catch (error) {
    const { code, responseCode } = error ?? {};
    req.log?.warn(
      {
        event: 'password_reset_smtp_failed',
        code:
          typeof code === 'string' && /^[A-Z][A-Z0-9_]{0,31}$/.test(code)
            ? code
            : undefined,
        responseCode: Number.isInteger(responseCode) ? responseCode : undefined,
      },
      'Password reset email failed',
    );
    throw createHttpError(
      500,
      'Failed to send the email, please try again later.',
    );
  }

  const smtpReply =
    typeof delivery?.response === 'string'
      ? /^\s*([2-5]\d{2})(?:[\s-]|$)/.exec(delivery.response)
      : null;
  req.log?.info(
    {
      event: 'password_reset_smtp_completed',
      messageId:
        typeof delivery?.messageId === 'string'
          ? delivery.messageId
          : undefined,
      responseCode: smtpReply ? Number(smtpReply[1]) : undefined,
      acceptedCount: Array.isArray(delivery?.accepted)
        ? delivery.accepted.length
        : 0,
      rejectedCount: Array.isArray(delivery?.rejected)
        ? delivery.rejected.length
        : 0,
    },
    'Password reset email SMTP send completed',
  );

  res.status(200).json({ message: RESET_REQUEST_MESSAGE });
}

export async function resetPassword(req, res) {
  const { token, password } = req.body;
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is required for password reset');
  }

  let payload;
  try {
    payload = jwt.verify(token, secret, {
      algorithms: [RESET_TOKEN_ALGORITHM],
      audience: RESET_TOKEN_AUDIENCE,
      maxAge: RESET_TOKEN_LIFETIME,
    });
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError) {
      throw createHttpError(401, 'Invalid or expired token');
    }
    throw error;
  }

  if (
    typeof payload !== 'object' ||
    !payload ||
    typeof payload.sub !== 'string' ||
    !isObjectIdOrHexString(payload.sub) ||
    typeof payload.email !== 'string' ||
    !payload.email ||
    typeof payload.exp !== 'number'
  ) {
    throw createHttpError(401, 'Invalid or expired token');
  }

  const user = await User.findOne({ _id: payload.sub, email: payload.email });
  if (!user) {
    throw createHttpError(404, 'User not found');
  }

  user.password = await bcrypt.hash(password, SALT_ROUNDS);
  await user.save();
  await Session.deleteMany({ userId: user._id });

  res.status(200).json({ message: 'Password reset successfully' });
}
