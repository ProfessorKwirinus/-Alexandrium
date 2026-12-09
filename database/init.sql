CREATE TABLE IF NOT EXISTS items (
    id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,

    name VARCHAR(255) NOT NULL
        CHECK (btrim(name) <> ''),

    description TEXT,

    photo_filename TEXT UNIQUE,

    photo_mime VARCHAR(50),

    CHECK (
        (photo_filename IS NULL AND photo_mime IS NULL)
        OR
        (photo_filename IS NOT NULL AND photo_mime IS NOT NULL)
    )
);