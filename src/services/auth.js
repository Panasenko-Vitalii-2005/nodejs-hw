import { randomBytes } from 'node:crypto';
import { FIFTEEN_MINUTES, ONE_DAY } from '../constants/time.js';
import { Session } from '../models/session.js';

const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'none',
};

export async function createSession(userId) {
  const now = Date.now();

  return Session.create({
    userId,
    accessToken: randomBytes(32).toString('hex'),
    refreshToken: randomBytes(32).toString('hex'),
    accessTokenValidUntil: new Date(now + FIFTEEN_MINUTES),
    refreshTokenValidUntil: new Date(now + ONE_DAY),
  });
}

export function setSessionCookies(res, session) {
  res.cookie('accessToken', session.accessToken, {
    ...sessionCookieOptions,
    maxAge: FIFTEEN_MINUTES,
  });
  res.cookie('refreshToken', session.refreshToken, {
    ...sessionCookieOptions,
    maxAge: ONE_DAY,
  });
  res.cookie('sessionId', session._id.toString(), {
    ...sessionCookieOptions,
    maxAge: ONE_DAY,
  });
}

export function clearSessionCookies(res) {
  res.clearCookie('accessToken', sessionCookieOptions);
  res.clearCookie('refreshToken', sessionCookieOptions);
  res.clearCookie('sessionId', sessionCookieOptions);
}
