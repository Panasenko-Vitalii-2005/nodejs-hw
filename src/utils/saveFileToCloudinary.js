import { randomUUID } from 'node:crypto';
import { v2 as cloudinary } from 'cloudinary';

export function saveFileToCloudinary(buffer, userId) {
  const {
    CLOUDINARY_CLOUD_NAME: cloudName,
    CLOUDINARY_API_KEY: apiKey,
    CLOUDINARY_API_SECRET: apiSecret,
  } = process.env;

  if (!cloudName || !apiKey || !apiSecret) {
    throw new Error('Cloudinary configuration is incomplete');
  }

  cloudinary.config({
    cloud_name: cloudName,
    api_key: apiKey,
    api_secret: apiSecret,
    secure: true,
  });

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        resource_type: 'image',
        folder: 'avatars',
        public_id: `${userId}-${randomUUID()}`,
        timeout: 15_000,
        disable_promise: true,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }
        if (!result?.secure_url?.startsWith('https://')) {
          return reject(new Error('Cloudinary did not return an HTTPS URL'));
        }
        resolve(result.secure_url);
      },
    );

    stream.once('error', reject);
    stream.end(buffer);
  });
}
