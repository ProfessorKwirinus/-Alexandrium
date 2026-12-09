class HttpError extends Error {
    constructor(status, code, message) {
        super(message);

        this.status = status;
        this.code = code;
    }
}

function errorHandler(error, req, res, next) {
    if (res.headersSent) {
        return next(error);
    }

    if (
        error.type === 'entity.parse.failed' ||
        error.type === 'request.aborted' ||
        error.type === 'request.size.invalid' ||
        error instanceof URIError
    ) {
        error = new HttpError(
            400,
            'INVALID_INPUT',
            'Invalid request data.'
        );
    }

    if (error.type === 'entity.too.large') {
        error = new HttpError(
            413,
            'PAYLOAD_TOO_LARGE',
            'Request body exceeds the size limit.'
        );
    }

    if (
        error.type === 'charset.unsupported' ||
        error.type === 'encoding.unsupported'
    ) {
        error = new HttpError(
            415,
            'UNSUPPORTED_MEDIA_TYPE',
            'Unsupported request encoding.'
        );
    }

    if (error instanceof HttpError) {
        return res.status(error.status).json({
            error: {
                code: error.code,
                message: error.message
            }
        });
    }

    console.error(error);

    return res.status(500).json({
        error: {
            code: 'INTERNAL_ERROR',
            message: 'Internal server error.'
        }
    });
}

module.exports = {
    HttpError,
    errorHandler
};