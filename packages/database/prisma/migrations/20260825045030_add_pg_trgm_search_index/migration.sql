-- Hand-written (not diffed from schema.prisma): Prisma doesn't model
-- extensions or functional/expression indexes declaratively in a way that
-- survives `prisma migrate dev`'s diffing cleanly, so this migration is
-- authored by hand rather than generated. Enables fuzzy admin search
-- ("Users" screen search-by-name at scale) via a trigram GIN index on the
-- lowercased display name.
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE INDEX IF NOT EXISTS accounts_display_name_trgm_idx ON accounts USING gin (lower(display_name) gin_trgm_ops);
