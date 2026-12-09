const multer = require('multer');
const { HttpError } = require('./errors');

const MAX_PHOTO_SIZE = 5 * 1024 * 1024;
const MAX_FIELD_SIZE = 64 * 1024;

const upload = multer({
    storage: multer.memoryStorage(),

    limits: {
        fileSize: MAX_PHOTO_SIZE + 1,
        fieldSize: MAX_FIELD_SIZE + 1,
        fields: 3,
        files: 2,
        parts: 4
    }
});

function requireMediaType(expectedType) {
    return function (req, res, next) {
        const contentType = (
            req.get('Content-Type') || ''
        ).split(';')[0].trim().toLowerCase();

        if (contentType !== expectedType) {
            return next(new HttpError(
                415,
                'UNSUPPORTED_MEDIA_TYPE',
                `Expected ${expectedType}.`
            ));
        }

        next();
    };
}

function uploadPhoto(req, res, next) {
    upload.single('photo')(req, res, (error) => {
        if (error) {
            if (
                error.code === 'LIMIT_FILE_SIZE' ||
                error.code === 'LIMIT_FIELD_VALUE'
            ) {
                return next(new HttpError(
                    413,
                    'PAYLOAD_TOO_LARGE',
                    'Uploaded data exceeds the size limit.'
                ));
            }

            return next(new HttpError(
                400,
                'INVALID_INPUT',
                'Invalid multipart form data.'
            ));
        }

        if (req.file && req.file.size > MAX_PHOTO_SIZE) {
            return next(new HttpError(
                413,
                'PAYLOAD_TOO_LARGE',
                'Photo must not exceed 5 MiB.'
            ));
        }

        next();
    });
}

function detectPhotoType(file) {
    if (!file || !file.buffer.length) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Invalid photograph.'
        );
    }

    const buffer = file.buffer;

    const jpegSignature = Buffer.from([
        0xff, 0xd8, 0xff
    ]);

    const pngSignature = Buffer.from([
        0x89, 0x50, 0x4e, 0x47,
        0x0d, 0x0a, 0x1a, 0x0a
    ]);

    if (buffer.subarray(0, 3).equals(jpegSignature)) {
        return {
            extension: '.jpg',
            mime: 'image/jpeg'
        };
    }

    if (buffer.subarray(0, 8).equals(pngSignature)) {
        return {
            extension: '.png',
            mime: 'image/png'
        };
    }

    if (
        buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP'
    ) {
        return {
            extension: '.webp',
            mime: 'image/webp'
        };
    }

    throw new HttpError(
        400,
        'INVALID_INPUT',
        'Only JPEG, PNG and WebP photographs are supported.'
    );
}

module.exports = {
    MAX_FIELD_SIZE,
    requireMediaType,
    uploadPhoto,
    detectPhotoType
};