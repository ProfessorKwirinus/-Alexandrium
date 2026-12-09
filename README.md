# Alexandrium

## About

Alexandrium is a web-based inventory service
for rare books, manuscripts and historical documents.

The project is developed as part of
Laboratory Work No. 7 — Inventory Service.

## Technologies

- Node.js 22
- Express.js 5
- PostgreSQL 16
- Docker and Docker Compose
- Commander
- dotenv
- Git

## Requirements

- Docker
- Docker Compose
- Git

## Configuration

Create a local environment configuration file:

```bash
cp .env.sample .env
```

Open the .env file and replace POSTGRES_PASSWORD
with your own local database password.

Do not commit the .env file to Git.

## Running the project

Start the application:

```bash
docker compose up
```

The server is available at:

http://localhost:3000

## Stopping the project

```bash
docker compose down
```

Database records and uploaded photos are stored
in persistent Docker volumes:

- db_data — PostgreSQL database;
- photos_data — uploaded photographs.

Do not use docker compose down --volumes
unless you intend to delete stored data.

## Command-line arguments

The application requires three arguments:

| Argument | Description |
|----------|-------------|
| --host | Server address |
| --port | Server port |
| --photo-dir | Directory for photographs |

All three arguments are mandatory.

Docker Compose passes their values from the .env file.

## Project structure

- src/server.js — Express server and CLI configuration.
- src/db.js — PostgreSQL connection pool.
- database/init.sql — database initialization.
- Dockerfile — application container configuration.
- compose.yaml — Docker Compose configuration.
- .env.sample — environment configuration example.
- .gitignore — Git exclusion rules.
- .dockerignore — Docker build exclusion rules.
- package.json — npm project configuration.
- package-lock.json — locked dependency versions.

## Database

The items table contains the following fields:

- id — automatically generated primary key;
- name — required item name;
- description — optional item description;
- photo_filename — stored photograph filename;
- photo_mime — photograph media type.

Photographs are stored as files, not as database binaries.

## Development status

Part 1 — Project initialization.

The inventory API will be designed before
the implementation of its routes.