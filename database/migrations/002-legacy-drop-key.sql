-- A tabela legada produtos usa drops(id_drop) como chave estrangeira.
ALTER TABLE drops ADD COLUMN id_drop INTEGER GENERATED ALWAYS AS (id) VIRTUAL;
CREATE UNIQUE INDEX drops_legacy_id ON drops (id_drop);
