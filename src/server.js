// src/server.js
// Backend API para plataforma DripLab — e‑commerce streetwear
// Banco embutido SQLite (sem servidor externo).
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const path = require('path');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { registerAdminProducts } = require('./admin-products');
const { randomBytes } = require('crypto');
const { query, initDatabase, transaction } = require('./db');

const app = express();
const port = process.env.PORT || 3000;
const secret = process.env.JWT_SECRET || randomBytes(48).toString('hex');
const collections = ['Pink Rebellion', 'Toxic Era', 'Chaos Club'];
const accountFields = 'id, name, email, role, points, level, created_at';

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function route(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res)).catch(next);
}

const adminOnly = (req, res, next) => {
  return query('SELECT role FROM users WHERE id = ?', [req.user.id]).then(([user]) => {
    if (user?.role !== 'admin') return res.status(403).json({ error: 'Acesso restrito à equipe DripLab.' });
    next();
  }).catch(next);
};

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '..', 'public')));

// ==================== Middleware JWT ====================
function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Token não informado.' });
  try {
    req.user = jwt.verify(token, secret);
    next();
  } catch {
    res.status(401).json({ error: 'Token inválido.' });
  }
}

registerAdminProducts(app, { authMiddleware, adminOnly, route, fail, query, transaction });

// ==================== Health Check ====================
app.get('/api/health', async (_req, res) => {
  try {
    await query('SELECT 1');
    res.json({ status: 'ok', database: 'sqlite-embutido' });
  } catch (e) {
    res.status(500).json({ status: 'error', message: e.message });
  }
});

// ==================== Produtos ====================
function normalizeSearch(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

app.get('/api/products', async (req, res) => {
  try {
    const { category, search = '' } = req.query;
    if (typeof search !== 'string' || (category !== undefined && typeof category !== 'string')) {
      return res.status(400).json({ error: 'Filtros de produto inválidos.' });
    }
    const terms = normalizeSearch(search).trim().split(/\s+/).filter(Boolean);
    const rows = await query(`
      SELECT p.id, p.name, c.slug AS category, COALESCE(p.sale_price, p.price) AS price, p.sale_price AS salePrice,
             p.price AS regularPrice, p.drop_id AS dropId, p.image_url AS image, p.description, p.limited_edition AS limitedEdition,
             c.name AS category_name, COALESCE(sales.units, 0) AS unitsSold
      FROM products p
      JOIN categories c ON p.category_id = c.id
      LEFT JOIN (
        SELECT product_id, SUM(quantity) AS units
        FROM order_items
        GROUP BY product_id
      ) sales ON sales.product_id = p.id
      WHERE p.active = 1 ${category ? 'AND c.slug = ?' : ''}
      ORDER BY p.id`, category ? [category] : []);
    const products = [];
    for (const { category_name, ...product } of rows) {
      const searchable = normalizeSearch(`${product.name} ${category_name} ${product.description || ''}`);
      if (!terms.every((term) => searchable.includes(term))) continue;
      const sizes = await query('SELECT size FROM product_sizes WHERE product_id = ? AND stock > 0 ORDER BY id', [product.id]);
      products.push({ ...product, sizes: sizes.map(({ size }) => size) });
    }
    res.json(products);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/products/:id', async (req, res) => {
  try {
    const rows = await query(`
      SELECT p.id, p.name, c.slug AS category, COALESCE(p.sale_price, p.price) AS price, p.sale_price AS salePrice,
             p.price AS regularPrice, p.drop_id AS dropId, p.image_url AS image, p.description, p.limited_edition AS limitedEdition
      FROM products p
      JOIN categories c ON p.category_id = c.id
      WHERE p.id = ? AND p.active = 1`, [req.params.id]);
    const product = rows[0];
    if (!product) return res.status(404).json({ error: 'Produto não encontrado.' });
    const sizes = await query('SELECT size FROM product_sizes WHERE product_id = ? AND stock > 0 ORDER BY id', [product.id]);
    product.sizes = sizes.map(s => s.size);
    res.json(product);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ==================== Drops ====================
app.get('/api/drops', async (_req, res) => {
  try {
    const drops = await query('SELECT * FROM drops WHERE active = 1 ORDER BY id');
    res.json(drops);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/drops', authMiddleware, adminOnly, route(async (_req, res) => {
  res.json(await query('SELECT * FROM drops ORDER BY active DESC, id'));
}));

function dropValues(body, previous = {}) {
  const name = body.name ?? previous.name;
  const startsAt = body.startsAt ?? body.starts_at ?? previous.starts_at;
  const endsAt = Object.hasOwn(body, 'ends_at') ? body.ends_at : previous.ends_at;
  const limit = Number(body.limit ?? body.item_limit ?? previous.item_limit);
  const level = Number(body.accessLevel ?? body.access_level ?? previous.access_level ?? 1);
  const points = Number(body.required_points ?? previous.required_points ?? 0);
  const active = Number(body.active ?? previous.active ?? 1);
  if (typeof name !== 'string' || !name.trim() || name.length > 100 ||
      !Number.isFinite(Date.parse(startsAt)) ||
      (endsAt != null && (!Number.isFinite(Date.parse(endsAt)) || Date.parse(endsAt) <= Date.parse(startsAt))) ||
      !Number.isSafeInteger(limit) || limit < 1 || !Number.isSafeInteger(points) || points < 0 ||
      !Number.isSafeInteger(level) || level < 1 || ![0, 1].includes(active)) {
    fail(400, 'Confira nome, período, limite, pontos e nível do drop.');
  }
  return [name.trim(), new Date(startsAt).toISOString(), endsAt == null ? null : new Date(endsAt).toISOString(),
    limit, level, points, active];
}

app.post('/api/drops', authMiddleware, adminOnly, route(async (req, res) => {
  const [result] = await query(`INSERT INTO drops (name, starts_at, ends_at, item_limit, access_level, required_points, active)
    VALUES (?, ?, ?, ?, ?, ?, ?)`, dropValues(req.body));
  const [drop] = await query('SELECT * FROM drops WHERE id = ?', [result.id]);
  res.status(201).json(drop);
}));

app.put('/api/drops/:id', authMiddleware, adminOnly, route(async (req, res) => {
  const drop = await transaction(async (db) => {
    const previous = await db.get('SELECT * FROM drops WHERE id = ?', [req.params.id]);
    if (!previous) fail(404, 'Drop não encontrado.');
    const values = dropValues(req.body, previous);
    const { sold } = await db.get('SELECT COALESCE(SUM(quantity), 0) AS sold FROM order_items WHERE drop_id = ?', [previous.id]);
    if (values[3] < sold) fail(409, 'O limite não pode ficar abaixo das unidades já vendidas.');
    await db.run(`UPDATE drops SET name = ?, starts_at = ?, ends_at = ?, item_limit = ?, access_level = ?,
      required_points = ?, active = ? WHERE id = ?`, [...values, previous.id]);
    return db.get('SELECT * FROM drops WHERE id = ?', [previous.id]);
  });
  res.json(drop);
}));

app.delete('/api/drops/:id', authMiddleware, adminOnly, route(async (req, res) => {
  const [result] = await query('UPDATE drops SET active = 0 WHERE id = ?', [req.params.id]);
  if (!result.changes) fail(404, 'Drop não encontrado.');
  res.status(204).end();
}));

// ==================== Autenticação ====================
function accountData(body) {
  const name = String(body.name || '').trim();
  const email = String(body.email || '').trim().toLowerCase();
  if (!name || name.length > 100 || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    fail(400, 'Informe um nome e um e-mail válidos.');
  }
  return [name, email];
}

function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 6 || Buffer.byteLength(password) > 72) {
    fail(400, 'A senha deve ter pelo menos 6 caracteres e até 72 bytes.');
  }
}

app.post('/api/auth/register', route(async (req, res) => {
  const [name, email] = accountData(req.body);
  validatePassword(req.body.password);
  const hash = await bcrypt.hash(req.body.password, 10);
  await transaction(async (db) => {
    if (await db.get('SELECT id FROM users WHERE lower(email) = ?', [email])) fail(409, 'E-mail já cadastrado.');
    await db.run('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [name, email, hash]);
  });
  res.status(201).json({ message: 'Conta criada com sucesso.' });
}));

app.post('/api/auth/login', route(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = req.body.password;
  const [user] = await query('SELECT * FROM users WHERE lower(email) = ? ORDER BY email = ? DESC, id', [email, email]);
  if (!user || typeof password !== 'string' || !await bcrypt.compare(password, user.password_hash)) {
    fail(401, 'E-mail ou senha inválidos.');
  }
  await query(`INSERT OR IGNORE INTO user_badges (user_id, badge_id)
    SELECT ?, id FROM badges WHERE name = 'Primeiro Login'`, [user.id]);
  const token = jwt.sign({ id: user.id }, secret, { expiresIn: '8h' });
  const { password_hash, ...profile } = user;
  res.json({ token, user: profile });
}));

app.put('/api/profile', authMiddleware, route(async (req, res) => {
  const [name, email] = accountData(req.body);
  const { currentPassword, password } = req.body;
  const [user] = await query('SELECT * FROM users WHERE id = ?', [req.user.id]);
  if (!user) fail(404, 'Usuário não encontrado.');
  if (typeof currentPassword !== 'string' || !await bcrypt.compare(currentPassword, user.password_hash)) {
    fail(403, 'Confirme sua senha atual.');
  }
  if (password) validatePassword(password);
  const hash = password ? await bcrypt.hash(password, 10) : user.password_hash;
  const profile = await transaction(async (db) => {
    if (await db.get('SELECT id FROM users WHERE lower(email) = ? AND id <> ?', [email, user.id])) {
      fail(409, 'E-mail já cadastrado.');
    }
    const result = await db.run('UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = ? AND password_hash = ?',
      [name, email, hash, user.id, user.password_hash]);
    if (!result.changes) fail(409, 'A conta mudou. Recarregue e tente novamente.');
    return db.get(`SELECT ${accountFields} FROM users WHERE id = ?`, [user.id]);
  });
  res.json(profile);
}));

// ==================== Pedidos ====================
const orderItemsSQL = `
  SELECT oi.id, oi.product_id AS productId, oi.size, oi.quantity, oi.unit_price AS unitPrice,
         COALESCE(oi.product_name, p.name) AS name, COALESCE(oi.image_url, p.image_url) AS image,
         c.slug AS category
  FROM order_items oi
  JOIN products p ON p.id = oi.product_id
  JOIN categories c ON c.id = p.category_id
  WHERE oi.order_id = ?
  ORDER BY oi.id`;

app.get('/api/orders', authMiddleware, route(async (req, res) => {
  const orders = await query('SELECT * FROM orders WHERE user_id = ? ORDER BY id DESC', [req.user.id]);
  for (const order of orders) order.items = await query(orderItemsSQL, [order.id]);
  res.json(orders);
}));

app.get('/api/admin/orders', authMiddleware, adminOnly, route(async (_req, res) => {
  const orders = await query(`SELECT o.id, o.status, o.total, o.created_at, u.name AS customer
    FROM orders o JOIN users u ON o.user_id = u.id ORDER BY o.id DESC`);
  for (const order of orders) order.items = await query(orderItemsSQL, [order.id]);
  res.json(orders);
}));

app.put('/api/admin/orders/:id', authMiddleware, adminOnly, route(async (req, res) => {
  const { status } = req.body;
  if (!['Em processamento', 'Enviado', 'Entregue'].includes(status)) fail(400, 'Status de pedido inválido.');
  const [result] = await query('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
  if (!result.changes) fail(404, 'Pedido não encontrado.');
  res.status(204).end();
}));

app.post('/api/orders', authMiddleware, route(async (req, res) => {
  const { items, paymentMethod, address, requestId } = req.body;
  if (!Array.isArray(items) || !items.length || items.length > 100 ||
      !['credit', 'debit', 'pix'].includes(paymentMethod) ||
      typeof address !== 'string' || !address.trim() || address.length > 500 ||
      (requestId != null && (typeof requestId !== 'string' || !/^[a-z0-9-]{16,64}$/i.test(requestId)))) {
    fail(400, 'Informe um carrinho, um endereço e uma forma de pagamento válidos.');
  }
  const order = await transaction(async (db) => {
    if (requestId) {
      const existing = await db.get('SELECT * FROM orders WHERE user_id = ? AND request_id = ?', [req.user.id, requestId]);
      if (existing) return { ...existing, items: await db.all(orderItemsSQL, [existing.id]) };
    }
    const user = await db.get('SELECT points, level FROM users WHERE id = ?', [req.user.id]);
    if (!user) fail(401, 'Entre novamente para continuar.');
    const created = await db.run('INSERT INTO orders (user_id, total, payment_method, address, request_id) VALUES (?, 0, ?, ?, ?)',
      [req.user.id, paymentMethod, address.trim(), requestId ?? null]);
    let cents = 0;
    for (const item of items) {
      const id = Number(item?.productId);
      const quantity = Number(item?.quantity);
      if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(quantity) || quantity < 1 ||
          typeof item?.size !== 'string') fail(400, 'Item de pedido inválido.');
      const product = await db.get(`SELECT p.*, COALESCE(p.sale_price, p.price) AS effective_price,
          d.active AS drop_active, d.starts_at, d.ends_at, d.access_level, d.required_points, d.item_limit
        FROM products p LEFT JOIN drops d ON d.id = p.drop_id WHERE p.id = ? AND p.active = 1`, [id]);
      if (!product) fail(409, 'Um dos produtos não está disponível.');
      if (product.drop_id) {
        const now = Date.now();
        if (!product.drop_active || (product.starts_at && now < Date.parse(product.starts_at)) ||
            (product.ends_at && now >= Date.parse(product.ends_at))) fail(409, 'Este drop está fora do período de venda.');
        if (user.points < product.required_points || user.level < product.access_level) {
          fail(403, `${product.name} exige ${product.required_points} pontos e nível ${product.access_level}.`);
        }
        const { sold } = await db.get(`SELECT COALESCE(SUM(oi.quantity), 0) AS sold FROM order_items oi
          WHERE oi.drop_id = ?`, [product.drop_id]);
        if (sold + quantity > product.item_limit) fail(409, 'Limite de peças disponível neste drop excedido.');
      }
      const stock = await db.run('UPDATE product_sizes SET stock = stock - ? WHERE product_id = ? AND size = ? AND stock >= ?',
        [quantity, id, item.size, quantity]);
      if (!stock.changes) fail(409, `Estoque insuficiente para ${product.name} no tamanho ${item.size}.`);
      await db.run('UPDATE products SET stock = (SELECT SUM(stock) FROM product_sizes WHERE product_id = ?) WHERE id = ?', [id, id]);
      await db.run(`INSERT INTO order_items (order_id, product_id, size, quantity, unit_price, product_name, image_url, drop_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)`, [created.lastID, id, item.size, quantity, product.effective_price, product.name, product.image_url, product.drop_id]);
      cents += Math.round(product.effective_price * 100) * quantity;
    }
    await db.run('UPDATE orders SET total = ? WHERE id = ?', [cents / 100, created.lastID]);
    const record = await db.get('SELECT * FROM orders WHERE id = ?', [created.lastID]);
    return { ...record, items: await db.all(orderItemsSQL, [record.id]) };
  });
  res.status(201).json(order);
}));

// ==================== Comentários ====================
app.get('/api/products/:id/comments', async (req, res) => {
  try {
    const comments = await query(
      'SELECT c.*, u.name AS user_name FROM comments c JOIN users u ON c.user_id = u.id WHERE c.product_id = ?',
      [req.params.id]
    );
    res.json(comments);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/products/:id/comments', authMiddleware, async (req, res) => {
  try {
    const body = String(req.body.body || '').trim();
    if (!body || body.length > 1000) return res.status(400).json({ error: 'Digite um comentário de até 1000 caracteres.' });
    if (!(await query('SELECT id FROM products WHERE id = ? AND active = 1', [req.params.id])).length) {
      return res.status(404).json({ error: 'Produto não encontrado.' });
    }
    const result = await query(
      'INSERT INTO comments (user_id, product_id, body) VALUES (?, ?, ?)',
      [req.user.id, req.params.id, body]
    );
    const created = await query('SELECT * FROM comments WHERE id = ?', [result[0].id]);
    res.status(201).json(created[0]);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/products/:id/reviews', async (req, res) => {
  try {
    const reviews = await query(`
      SELECT r.id, r.user_id AS userId, r.rating, r.body, r.created_at AS createdAt, u.name AS userName
      FROM product_reviews r
      JOIN users u ON u.id = r.user_id
      WHERE r.product_id = ?
      ORDER BY r.created_at DESC
    `, [req.params.id]);
    const summary = await query(
      'SELECT COUNT(*) AS count, COALESCE(AVG(rating), 0) AS average FROM product_reviews WHERE product_id = ?',
      [req.params.id]
    );
    res.json({ reviews, count: summary[0].count, average: Number(summary[0].average) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

function reviewData(payload) {
  const rating = Number(payload.rating);
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'A nota deve estar entre 1 e 5 estrelas.');
  if (body.length < 3 || body.length > 1000) fail(400, 'Escreva uma avaliação entre 3 e 1000 caracteres.');
  return [rating, body];
}

app.post('/api/products/:id/reviews', authMiddleware, route(async (req, res) => {
  const [rating, body] = reviewData(req.body);
  if (!(await query('SELECT id FROM products WHERE id = ? AND active = 1', [req.params.id])).length) {
    fail(404, 'Produto não encontrado.');
  }
  const [result] = await query(`INSERT INTO product_reviews (user_id, product_id, rating, body) VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id, product_id) DO NOTHING`, [req.user.id, req.params.id, rating, body]);
  if (!result.changes) fail(409, 'Você já avaliou este produto.');
  res.status(201).json({ id: result.id, rating, body });
}));

for (const [path, table] of [['reviews', 'product_reviews'], ['comments', 'comments']]) {
  app.put(`/api/products/:id/${path}/:entryId`, authMiddleware, route(async (req, res) => {
    const isReview = path === 'reviews';
    const fields = isReview ? 'rating = ?, body = ?' : 'body = ?';
    const values = isReview ? reviewData(req.body) : [String(req.body.body || '').trim()];
    if (!isReview && (!values[0] || values[0].length > 1000)) fail(400, 'Digite um comentário de até 1000 caracteres.');
    const [result] = await query(`UPDATE ${table} SET ${fields} WHERE id = ? AND product_id = ? AND user_id = ?`,
      [...values, req.params.entryId, req.params.id, req.user.id]);
    if (!result.changes) fail(404, 'Publicação não encontrada na sua conta.');
    res.status(204).end();
  }));

  app.delete(`/api/products/:id/${path}/:entryId`, authMiddleware, route(async (req, res) => {
    const [result] = await query(`DELETE FROM ${table} WHERE id = ? AND product_id = ? AND user_id = ?`,
      [req.params.entryId, req.params.id, req.user.id]);
    if (!result.changes) fail(404, 'Publicação não encontrada na sua conta.');
    res.status(204).end();
  }));
}

app.get('/api/admin/publications', authMiddleware, adminOnly, route(async (_req, res) => {
  res.json(await query(`SELECT 'reviews' AS type, r.id, r.product_id, r.body, r.rating, r.created_at AS created_at, p.name AS product, u.name AS author
    FROM product_reviews r JOIN products p ON p.id = r.product_id JOIN users u ON u.id = r.user_id
    UNION ALL
    SELECT 'comments', c.id, c.product_id, c.body, NULL, c.created_at, p.name, u.name
    FROM comments c JOIN products p ON p.id = c.product_id JOIN users u ON u.id = c.user_id
    ORDER BY 6 DESC`));
}));

app.delete('/api/admin/publications/:type/:id', authMiddleware, adminOnly, route(async (req, res) => {
  const table = { reviews: 'product_reviews', comments: 'comments' };
  if (!Object.hasOwn(table, req.params.type)) fail(400, 'Tipo de publicação inválido.');
  const [result] = await query(`DELETE FROM ${table[req.params.type]} WHERE id = ?`, [req.params.id]);
  if (!result.changes) fail(404, 'Publicação não encontrada.');
  res.status(204).end();
}));

// ==================== Votações ====================
app.get('/api/votes', route(async (_req, res) => {
  const rows = await query('SELECT collection_name, COUNT(*) AS total FROM votes GROUP BY collection_name');
  res.json(collections.map((name) => ({
    collection_name: name, total: rows.find((row) => row.collection_name === name)?.total ?? 0
  })));
}));

app.post('/api/votes', authMiddleware, route(async (req, res) => {
  const { collection } = req.body;
  if (!collections.includes(collection)) fail(400, 'Escolha uma das três coleções da votação.');
  const profile = await transaction(async (db) => {
    if (!await db.get('SELECT id FROM users WHERE id = ?', [req.user.id])) fail(401, 'Entre novamente para votar.');
    const vote = await db.run('INSERT INTO votes (user_id, collection_name) VALUES (?, ?) ON CONFLICT(user_id) DO NOTHING',
      [req.user.id, collection]);
    if (!vote.changes) fail(409, 'Você já votou nesta enquete.');
    return db.get('SELECT points, level FROM users WHERE id = ?', [req.user.id]);
  });
  res.status(201).json({ ...profile, vote: { collection_name: collection } });
}));

// ==================== Badges / Conquistas ====================
app.get('/api/badges', authMiddleware, async (req, res) => {
  try {
    const badges = await query('SELECT * FROM badges');
    const userBadges = await query(
      'SELECT badge_id FROM user_badges WHERE user_id = ?',
      [req.user.id]
    );
    const earnedIds = userBadges.map(b => b.badge_id);
    const pointsRow = await query('SELECT points, level FROM users WHERE id = ?', [req.user.id]);
    res.json({
      badges: badges.map(b => ({ ...b, earned: earnedIds.includes(b.id) })),
      points: pointsRow[0].points,
      level: pointsRow[0].level
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ==================== Categorias ====================
app.get('/api/categories', async (_req, res) => {
  try {
    const cats = await query('SELECT * FROM categories');
    res.json(cats);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// ==================== Perfil ====================
app.get('/api/profile', authMiddleware, async (req, res) => {
  try {
    const rows = await query(
      `SELECT ${accountFields} FROM users WHERE id = ?`,
      [req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Usuário não encontrado.' });
    const user = rows[0];
    const orders = await query('SELECT COUNT(*) AS total FROM orders WHERE user_id = ?', [req.user.id]);
    const spent = await query('SELECT COALESCE(SUM(total), 0) AS total FROM orders WHERE user_id = ?', [req.user.id]);
    const [vote] = await query('SELECT collection_name FROM votes WHERE user_id = ?', [req.user.id]);
    res.json({ ...user, votedFor: vote?.collection_name ?? null, totalOrders: orders[0].total, totalSpent: spent[0].total });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

app.use((error, _req, res, _next) => {
  const status = error.status || 500;
  if (status >= 500) console.error(error);
  res.status(status).json({ error: status >= 500 ? 'Falha ao processar a solicitação.' : error.message });
});

// ==================== Fallback SPA ====================
app.get('*', (_req, res) =>
  res.sendFile(path.join(__dirname, '..', 'public', 'index.html'))
);

// Cria a conta inicial somente quando o banco ainda não possui administradores.
async function bootstrapAdmin() {
  const { DRIPLAB_ADMIN_EMAIL: email, DRIPLAB_ADMIN_PASSWORD: password } = process.env;
  if (!email && !password) return;
  const [name, address] = accountData({ name: 'Equipe DripLab', email });
  if (!password || password.length < 12) throw new Error('DRIPLAB_ADMIN_PASSWORD requer pelo menos 12 caracteres.');
  validatePassword(password);
  await transaction(async (db) => {
    if (await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1")) return;
    if (await db.get('SELECT id FROM users WHERE lower(email) = ?', [address])) {
      throw new Error('O e-mail do administrador já está cadastrado. Use scripts/promote-admin.js para a conta existente.');
    }
    const hash = await bcrypt.hash(password, 10);
    await db.run("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')", [name, address, hash]);
  });
}

// ==================== Inicialização ====================
async function start() {
  try {
    await initDatabase();
    await bootstrapAdmin();
    console.log('✓ Banco de dados SQLite inicializado.');
    app.listen(port, () => console.log(`DripLab em http://localhost:${port}`));
  } catch (e) {
    console.error('Erro ao iniciar:', e);
    process.exit(1);
  }
}

start();
