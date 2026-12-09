const express = require('express');
const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const { HttpError } = require('../middleware/errors');

const {
    MAX_FIELD_SIZE,
    requireMediaType,
    uploadPhoto,
    detectPhotoType
} = require('../middleware/upload');

const router = express.Router();
const parseJson = express.json({
    limit: '100kb',
    strict: true,

    verify: (req, res, buffer, encoding) => {
        req.rawJson = new TextDecoder(encoding)
            .decode(buffer);
    }
});
const parseForm = express.urlencoded({
    extended: false,
    limit: '64kb',
    parameterLimit: 65537
});

function toItem(row) {
    return {
        id: row.id,
        name: row.name,
        description: row.description,

        photoUrl: row.photo_filename
            ? `/items/${row.id}/photo`
            : null
    };
}

function validateTextFields(body, allowedFields) {
    for (const [key, value] of Object.entries(body)) {
        if (!allowedFields.includes(key)) {
            throw new HttpError(
                400,
                'INVALID_INPUT',
                `Unknown field: ${key}.`
            );
        }

        if (typeof value !== 'string') {
            throw new HttpError(
                400,
                'INVALID_INPUT',
                `Invalid or repeated field: ${key}.`
            );
        }

        if (Buffer.byteLength(value, 'utf8') > MAX_FIELD_SIZE) {
            throw new HttpError(
                413,
                'PAYLOAD_TOO_LARGE',
                'Text field exceeds the size limit.'
            );
        }

        if (value.includes('\0')) {
            throw new HttpError(
                400,
                'INVALID_INPUT',
                `Invalid characters in field: ${key}.`
            );
        }
    }
}

function validateName(value) {
    if (
        typeof value !== 'string' ||
        !value.trim()
    ) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Item name is required.'
        );
    }

    const name = value.trim();

    if (Array.from(name).length > 255) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Item name must not exceed 255 characters.'
        );
    }

    return name;
}

function validateDescription(value) {
    if (value === undefined || value === null) {
        return null;
    }

    if (
        typeof value !== 'string' ||
        Array.from(value).length > 10000
    ) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Description must not exceed 10000 characters.'
        );
    }

    return value;
}

router.post(
    '/register',

    requireMediaType('multipart/form-data'),

    uploadPhoto,

    async (req, res) => {
        const pool = req.app.locals.pool;
        const photoDirectory =
            req.app.locals.photoDirectory;

        const body = req.body || {};

        validateTextFields(body, [
            'inventory_name',
            'description'
        ]);

        const name = validateName(
            body.inventory_name
        );

        const description = validateDescription(
            body.description
        );

        let photoFilename = null;
        let photoMime = null;
        let photoPath = null;

        if (req.file) {
            const photoType = detectPhotoType(
                req.file
            );

            photoFilename =
                randomUUID() + photoType.extension;

            photoMime = photoType.mime;

            photoPath = path.join(
                photoDirectory,
                photoFilename
            );

            await fs.writeFile(
                photoPath,
                req.file.buffer,
                { flag: 'wx' }
            );
        }

        let result;

        try {
            result = await pool.query(
                `INSERT INTO items
                    (
                        name,
                        description,
                        photo_filename,
                        photo_mime
                    )
                 VALUES ($1, $2, $3, $4)
                 RETURNING *`,

                [
                    name,
                    description,
                    photoFilename,
                    photoMime
                ]
            );

        } catch (error) {
            if (photoPath) {
                await fs.rm(photoPath, {
                    force: true
                }).catch(console.error);
            }

            throw error;
        }

        const item = toItem(result.rows[0]);

        return res
            .location(`/items/${item.id}`)
            .status(201)
            .json(item);
    }
);
router.get('/items', async (req, res) => {
    const pool = req.app.locals.pool;

    const result = await pool.query(
        `SELECT *
         FROM items
         ORDER BY id ASC`
    );

    const items = result.rows.map(toItem);

    return res.status(200).json(items);
});
function validateId(value) {
    if (
        typeof value !== 'string' ||
        !/^[0-9]+$/.test(value)
    ) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Item ID must be a positive integer.'
        );
    }

    const id = Number(value);

    if (
        !Number.isInteger(id) ||
        id < 1 ||
        id > 2147483647
    ) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Item ID is outside the allowed range.'
        );
    }

    return id;
}

async function findItem(pool, id) {
    const result = await pool.query(
        `SELECT *
         FROM items
         WHERE id = $1`,
        [id]
    );

    if (result.rows.length === 0) {
        throw new HttpError(
            404,
            'ITEM_NOT_FOUND',
            'Inventory item not found.'
        );
    }

    return result.rows[0];
}
router.get('/items/:id', async (req, res) => {
    const pool = req.app.locals.pool;

    const id = validateId(req.params.id);

    const row = await findItem(pool, id);

    return res.status(200).json(toItem(row));
});
function validateJsonFields(req) {
    const body = req.body;

    if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body)
    ) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'A JSON object is required.'
        );
    }

    const allowedFields = [
        'name',
        'description'
    ];

    const fields = Object.keys(body);

    if (fields.length === 0) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'At least one field must be provided.'
        );
    }

    for (const field of fields) {
        if (!allowedFields.includes(field)) {
            throw new HttpError(
                400,
                'INVALID_INPUT',
                `Unknown or read-only field: ${field}.`
            );
        }

        if (
            typeof body[field] === 'string' &&
            body[field].includes('\0')
        ) {
            throw new HttpError(
                400,
                'INVALID_INPUT',
                `Invalid characters in field: ${field}.`
            );
        }
    }

    const seenFields = new Set();

    const raw = req.rawJson || '';

    const tokens = raw.matchAll(
        /"(?:[^"\\]|\\[\s\S])*"/g
    );

    for (const token of tokens) {
        const remaining = raw.slice(
            token.index + token[0].length
        );

        if (/^\s*:/.test(remaining)) {
            const field = JSON.parse(token[0]);

            if (seenFields.has(field)) {
                throw new HttpError(
                    400,
                    'INVALID_INPUT',
                    `Repeated JSON field: ${field}.`
                );
            }

            seenFields.add(field);
        }
    }
}
router.patch(
    '/items/:id',

    requireMediaType('application/json'),

    parseJson,

    async (req, res) => {
        const pool = req.app.locals.pool;

        const id = validateId(req.params.id);

        validateJsonFields(req);

        const body = req.body;

        const hasName = Object.hasOwn(
            body,
            'name'
        );

        const hasDescription = Object.hasOwn(
            body,
            'description'
        );

        const name = hasName
            ? validateName(body.name)
            : null;

        const description = hasDescription
            ? validateDescription(body.description)
            : null;

        const result = await pool.query(
            `UPDATE items
             SET
                 name = CASE
                     WHEN $2::boolean
                     THEN $3::varchar
                     ELSE name
                 END,

                 description = CASE
                     WHEN $4::boolean
                     THEN $5::text
                     ELSE description
                 END

             WHERE id = $1

             RETURNING *`,

            [
                id,
                hasName,
                name,
                hasDescription,
                description
            ]
        );

        if (result.rows.length === 0) {
            throw new HttpError(
                404,
                'ITEM_NOT_FOUND',
                'Inventory item not found.'
            );
        }

        return res
            .status(200)
            .json(toItem(result.rows[0]));
    }
);
router.get('/items/:id/photo', async (req, res) => {
    const pool = req.app.locals.pool;
    const photoDirectory = req.app.locals.photoDirectory;

    const id = validateId(req.params.id);

    const client = await pool.connect();

    let photo;
    let photoMime;

    try {
        await client.query('BEGIN');

        const result = await client.query(
            `SELECT *
             FROM items
             WHERE id = $1
             FOR SHARE`,
            [id]
        );

        if (result.rows.length === 0) {
            throw new HttpError(
                404,
                'ITEM_NOT_FOUND',
                'Inventory item not found.'
            );
        }

        const item = result.rows[0];

        if (!item.photo_filename) {
            throw new HttpError(
                404,
                'PHOTO_NOT_FOUND',
                'Photograph does not exist.'
            );
        }

        const photoPath = path.join(
            photoDirectory,
            item.photo_filename
        );

        try {
            photo = await fs.readFile(photoPath);
        } catch (error) {
            if (error.code === 'ENOENT') {
                throw new HttpError(
                    404,
                    'PHOTO_NOT_FOUND',
                    'Photograph does not exist.'
                );
            }

            throw error;
        }

        photoMime = item.photo_mime;

        await client.query('COMMIT');

    } catch (error) {
        await client.query('ROLLBACK').catch(console.error);
        throw error;

    } finally {
        client.release();
    }

    return res.status(200).set({
        'Content-Type': photoMime,
        'Content-Disposition': 'inline',
        'Content-Length': String(photo.length),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff'
    }).end(photo);
});
router.put(
    '/items/:id/photo',

    requireMediaType('multipart/form-data'),

    uploadPhoto,

    async (req, res) => {
        const pool = req.app.locals.pool;
        const photoDirectory =
            req.app.locals.photoDirectory;

        const id = validateId(req.params.id);

        validateTextFields(req.body || {}, []);

        if (!req.file) {
            throw new HttpError(
                400,
                'INVALID_INPUT',
                'Photograph is required.'
            );
        }

        const photoType = detectPhotoType(req.file);

        const newFilename =
            randomUUID() + photoType.extension;

        const newPhotoPath = path.join(
            photoDirectory,
            newFilename
        );

        const client = await pool.connect();

        let oldFilename = null;
        let newFileCreated = false;
        let commitStarted = false;

        try {
            await client.query('BEGIN');

            const result = await client.query(
                `SELECT *
                 FROM items
                 WHERE id = $1
                 FOR UPDATE`,
                [id]
            );

            if (result.rows.length === 0) {
                throw new HttpError(
                    404,
                    'ITEM_NOT_FOUND',
                    'Inventory item not found.'
                );
            }

            oldFilename =
                result.rows[0].photo_filename;

            const fileHandle = await fs.open(
                newPhotoPath,
                'wx'
            );

            newFileCreated = true;

            try {
                await fileHandle.writeFile(
                    req.file.buffer
                );
            } finally {
                await fileHandle.close();
            }

            await client.query(
                `UPDATE items
                 SET
                     photo_filename = $2,
                     photo_mime = $3
                 WHERE id = $1`,
                [
                    id,
                    newFilename,
                    photoType.mime
                ]
            );

            commitStarted = true;

            await client.query('COMMIT');

        } catch (error) {
            await client.query('ROLLBACK')
                .catch(console.error);

            if (newFileCreated && !commitStarted) {
                await fs.rm(newPhotoPath, {
                    force: true
                }).catch(console.error);
            }

            throw error;

        } finally {
            client.release();
        }

        if (oldFilename) {
            const oldPhotoPath = path.join(
                photoDirectory,
                oldFilename
            );

            await fs.rm(oldPhotoPath, {
                force: true
            });
        }

        return res.status(204).end();
    }
);
router.delete('/items/:id', async (req, res) => {
    const pool = req.app.locals.pool;
    const photoDirectory =
        req.app.locals.photoDirectory;

    const id = validateId(req.params.id);

    const result = await pool.query(
        `DELETE FROM items
         WHERE id = $1
         RETURNING photo_filename`,
        [id]
    );

    if (result.rows.length === 0) {
        throw new HttpError(
            404,
            'ITEM_NOT_FOUND',
            'Inventory item not found.'
        );
    }

    const photoFilename =
        result.rows[0].photo_filename;

    if (photoFilename) {
        const photoPath = path.join(
            photoDirectory,
            photoFilename
        );

        await fs.rm(photoPath, {
            force: true
        });
    }

    return res.status(204).end();
});
function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}
function renderSearchResult(item, includePhoto) {
    let photoSection = '';

    if (includePhoto) {
        if (item.photo_filename) {
            photoSection = `
                <p>
                    <a href="/items/${item.id}/photo">
                        View photograph
                    </a>
                </p>
            `;
        } else {
            photoSection = `
                <p>Photograph is not available.</p>
            `;
        }
    }

    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>Alexandrium - Search Result</title>
</head>
<body>

    <h1>Alexandrium</h1>

    <h2>Inventory Search Result</h2>

    <p>
        <strong>ID:</strong>
        ${item.id}
    </p>

    <p>
        <strong>Name:</strong>
        ${escapeHtml(item.name)}
    </p>

    <p>
        <strong>Description:</strong>
        ${escapeHtml(
            item.description ?? 'No description.'
        )}
    </p>

    ${photoSection}

    <hr>

    <p>
        <a href="/search-form">Back to search</a>
    </p>

    <p>
        <a href="/register">Register another item</a>
    </p>

</body>
</html>`;
}
async function handleSearch(req, res) {
    const pool = req.app.locals.pool;

    const input = req.method === 'POST'
        ? (req.body || {})
        : req.query;

    validateTextFields(input, [
        'id',
        'includePhoto'
    ]);

    const id = validateId(input.id);

    if (
        Object.hasOwn(input, 'includePhoto') &&
        input.includePhoto !== 'on'
    ) {
        throw new HttpError(
            400,
            'INVALID_INPUT',
            'Invalid includePhoto value.'
        );
    }

    const includePhoto =
        input.includePhoto === 'on';

    const item = await findItem(pool, id);

    const html = renderSearchResult(
        item,
        includePhoto
    );

    return res
        .status(200)
        .type('html')
        .send(html);
}
router.get(
    '/search',
    handleSearch
);

router.post(
    '/search',

    requireMediaType(
        'application/x-www-form-urlencoded'
    ),

    parseForm,

    handleSearch
);
module.exports = router;