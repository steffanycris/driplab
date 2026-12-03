-- Abre uma janela de 48 horas no Pink Rebellion ao aplicar esta atualização.
UPDATE drops
SET starts_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
    ends_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now', '+48 hours')
WHERE name = 'Pink Rebellion' AND active = 1;

CREATE TABLE demo_reviews (
  id INTEGER PRIMARY KEY,
  product_id INTEGER NOT NULL REFERENCES products(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL
);

INSERT INTO demo_reviews (product_id, rating, body)
SELECT p.id, sample.rating, sample.body
FROM products p
JOIN (
  SELECT '/assets/catalogo/pink-rebellion.webp' AS image, 5 AS rating,
         'A estampa se destaca na camiseta preta e o visual combina com peças básicas.' AS body
  UNION ALL SELECT '/assets/catalogo/pink-rebellion.webp', 5,
         'Gostei da proposta da coleção e do contraste da estampa.'
  UNION ALL SELECT '/assets/catalogo/pink-rush.webp', 5,
         'Os detalhes rosa dão personalidade ao tênis sem dificultar as combinações.'
  UNION ALL SELECT '/assets/catalogo/rebel-knit.webp', 4,
         'O bordado é o destaque. Uma boa peça para completar o look.'
  UNION ALL SELECT '/assets/catalogo/chaos-club.webp', 5,
         'A estampa rosa e branca ficou ótima na camiseta preta.'
) sample ON sample.image = p.image_url
WHERE p.active = 1;

CREATE TABLE demo_vote_totals (
  collection_name TEXT PRIMARY KEY,
  total INTEGER NOT NULL CHECK (total >= 0)
);

INSERT INTO demo_vote_totals VALUES ('Pink Rebellion', 48), ('Toxic Era', 26), ('Chaos Club', 17);

UPDATE badges SET description = 'Publique uma avaliação de produto.' WHERE name = 'Comentarista';
