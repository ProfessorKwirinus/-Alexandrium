const express = require('express');
const { Command } = require('commander');
const fs = require('node:fs/promises');
const path = require('node:path');
const { once } = require('node:events');

const { createPool } = require('./db');
const inventoryRouter = require('./routes/inventory');

const {
    errorHandler
} = require('./middleware/errors');

require('dotenv').config();

const program = new Command();

program
    .name('alexandrium')
    .description('Rare book inventory service')
    .requiredOption(
        '--host <host>',
        'Server address'
    )
    .requiredOption(
        '--port <port>',
        'Server port'
    )
    .requiredOption(
        '--photo-dir <directory>',
        'Directory for storing photos'
    );

program.parse(process.argv);

const options = program.opts();

const port = Number(options.port);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Error: port must be between 1 and 65535');
    process.exit(1);
}

const photoDirectory = path.resolve(options.photoDir);

const app = express();
app.use(inventoryRouter);

app.use(errorHandler);

let pool;

async function start() {
    try {
        await fs.mkdir(photoDirectory, {
            recursive: true
        });

        console.log(
            `Photo directory: ${photoDirectory}`
        );

        pool = createPool();
        pool.on('error', (error) => {
    console.error('PostgreSQL pool error:', error.message);
});

        await pool.query('SELECT 1');

        console.log(
            'PostgreSQL connection established'
        );

        app.locals.pool = pool;
        app.locals.photoDirectory = photoDirectory;

        const server = app.listen(port, options.host);

        await once(server, 'listening');

        console.log(
            `Alexandrium is running at http://${options.host}:${port}`
        );

    } catch (error) {
        console.error(
            'Server startup error:',
            error.message
        );

        if (pool) {
            await pool.end();
        }

        process.exit(1);
    }
}

start();