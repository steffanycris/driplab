ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin'));
ALTER TABLE products ADD COLUMN drop_id INTEGER REFERENCES drops(id);
ALTER TABLE products ADD COLUMN sale_price REAL CHECK (sale_price > 0 AND sale_price < price);
ALTER TABLE drops ADD COLUMN required_points INTEGER NOT NULL DEFAULT 0 CHECK (required_points >= 0);
ALTER TABLE order_items ADD COLUMN product_name TEXT;
ALTER TABLE order_items ADD COLUMN image_url TEXT;

DELETE FROM votes WHERE collection_name NOT IN ('Pink Rebellion', 'Toxic Era', 'Chaos Club');
DELETE FROM votes WHERE id NOT IN (SELECT MIN(id) FROM votes GROUP BY user_id);
CREATE UNIQUE INDEX votes_one_per_user ON votes (user_id);
CREATE TRIGGER vote_points AFTER INSERT ON votes
BEGIN
  UPDATE users SET points = points + 100, level = MAX(level, 1 + (points + 100) / 500) WHERE id = NEW.user_id;
END;

CREATE TABLE review_rewards (
  user_id INTEGER NOT NULL REFERENCES users(id),
  product_id INTEGER NOT NULL REFERENCES products(id),
  PRIMARY KEY (user_id, product_id)
);
INSERT OR IGNORE INTO review_rewards SELECT user_id, product_id FROM comments;
CREATE TRIGGER review_reward_points AFTER INSERT ON review_rewards
BEGIN
  UPDATE users SET points = points + 50, level = MAX(level, 1 + (points + 50) / 500) WHERE id = NEW.user_id;
END;
CREATE TRIGGER review_points AFTER INSERT ON product_reviews
BEGIN
  INSERT OR IGNORE INTO review_rewards VALUES (NEW.user_id, NEW.product_id);
END;
CREATE TRIGGER comment_points AFTER INSERT ON comments
BEGIN
  INSERT OR IGNORE INTO review_rewards VALUES (NEW.user_id, NEW.product_id);
END;

UPDATE drops SET required_points = 100 WHERE name = 'Pink Rebellion';
UPDATE products
SET drop_id = (SELECT MIN(id) FROM drops WHERE name = 'Pink Rebellion'),
    sale_price = ROUND(price * 0.85, 2)
WHERE image_url IN ('/assets/catalogo/pink-rebellion.webp', '/assets/catalogo/pink-rush.webp', '/assets/catalogo/rebel-knit.webp');

ALTER TABLE orders ADD COLUMN request_id TEXT;
CREATE UNIQUE INDEX orders_one_request_per_user ON orders (user_id, request_id);
ALTER TABLE order_items ADD COLUMN drop_id INTEGER REFERENCES drops(id);
UPDATE order_items SET drop_id = (SELECT drop_id FROM products WHERE id = order_items.product_id);

CREATE TRIGGER vote_badge AFTER INSERT ON votes
BEGIN
  INSERT OR IGNORE INTO user_badges (user_id, badge_id)
  SELECT NEW.user_id, id FROM badges WHERE name = 'Votante';
END;
CREATE TRIGGER review_badge AFTER INSERT ON review_rewards
BEGIN
  INSERT OR IGNORE INTO user_badges (user_id, badge_id)
  SELECT NEW.user_id, id FROM badges WHERE name = 'Comentarista';
END;
CREATE TRIGGER order_badges AFTER INSERT ON order_items
BEGIN
  INSERT OR IGNORE INTO user_badges (user_id, badge_id)
  SELECT o.user_id, b.id FROM badges b JOIN orders o ON o.id = NEW.order_id
  WHERE b.name = 'Primeira Compra'
  OR (b.name = 'Colecionador' AND 5 <= (
    SELECT COUNT(DISTINCT i.product_id) FROM order_items i JOIN orders history ON history.id = i.order_id
    WHERE history.user_id = o.user_id
  ))
  OR (b.name = 'Drop Hunter' AND 3 <= (
    SELECT COUNT(DISTINCT i.drop_id) FROM order_items i JOIN orders history ON history.id = i.order_id
    WHERE history.user_id = o.user_id
  ));
END;
CREATE TRIGGER level_badge AFTER UPDATE OF level ON users WHEN NEW.level >= 5
BEGIN
  INSERT OR IGNORE INTO user_badges (user_id, badge_id)
  SELECT NEW.id, id FROM badges WHERE name = 'Nível 5';
END;

UPDATE order_items SET
  product_name = (SELECT name FROM products WHERE id = order_items.product_id),
  image_url = (SELECT image_url FROM products WHERE id = order_items.product_id);
INSERT OR IGNORE INTO user_badges (user_id, badge_id)
SELECT DISTINCT v.user_id, b.id FROM votes v JOIN badges b ON b.name = 'Votante';
INSERT OR IGNORE INTO user_badges (user_id, badge_id)
SELECT DISTINCT r.user_id, b.id FROM review_rewards r JOIN badges b ON b.name = 'Comentarista';
INSERT OR IGNORE INTO user_badges (user_id, badge_id)
SELECT DISTINCT o.user_id, b.id FROM orders o JOIN badges b ON b.name = 'Primeira Compra'
WHERE EXISTS (SELECT 1 FROM order_items oi WHERE oi.order_id = o.id);
INSERT OR IGNORE INTO user_badges (user_id, badge_id)
SELECT u.id, b.id FROM users u JOIN badges b ON b.name = 'DripLab OG'
WHERE u.id <= 100;
CREATE TRIGGER early_user_badge AFTER INSERT ON users WHEN NEW.id <= 100
BEGIN
  INSERT OR IGNORE INTO user_badges (user_id, badge_id)
  SELECT NEW.id, id FROM badges WHERE name = 'DripLab OG';
END;
