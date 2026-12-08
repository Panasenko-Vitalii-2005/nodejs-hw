import pinoHttp from 'pino-http';

export const logger = pinoHttp({
  redact: {
    paths: ['req.headers.cookie', 'res.headers["set-cookie"]'],
    remove: true,
  },
});
