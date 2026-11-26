function registerAdminProducts(app, { authMiddleware, adminOnly, route, fail, query, transaction }) {
  const guards = [authMiddleware, adminOnly];

  app.get('/api/admin/products', ...guards, route(async (_req, res) => {
    const products = await query('SELECT * FROM products ORDER BY active DESC, name');
    const sizes = await query('SELECT product_id, size, stock FROM product_sizes ORDER BY id');
    res.json(products.map((product) => ({
      ...product, sizes: sizes.filter((size) => size.product_id === product.id)
    })));
  }));

  async function saveProduct(req, res) {
    const id = req.params.id;
    const { name, description = '', categoryId, price, salePrice = null, image, dropId = null, sizes, active = true } = req.body;
    const validSize = (entry) => typeof entry?.size === 'string' && /^[\p{L}\p{N} .+-]{1,20}$/u.test(entry.size) &&
      Number.isSafeInteger(entry.stock) && entry.stock >= 0 && entry.stock <= 100000;
    if (typeof name !== 'string' || !name.trim() || name.length > 140 ||
        typeof description !== 'string' || description.length > 2500 ||
        !Number.isInteger(categoryId) || !Number.isFinite(price) || price < 0.01 || price > 1000000 ||
        (salePrice !== null && (!Number.isFinite(salePrice) || salePrice < 0.01 || salePrice >= price)) ||
        typeof image !== 'string' || !/^\/assets\/[a-z\d/_ .()-]+\.(webp|jpg|jpeg|png|avif)$/i.test(image) ||
        image.includes('..') || (dropId !== null && !Number.isInteger(dropId)) ||
        typeof active !== 'boolean' || !Array.isArray(sizes) || !sizes.length || sizes.length > 30 ||
        !sizes.every(validSize) || new Set(sizes.map(({ size }) => size.trim().toLowerCase())).size !== sizes.length) {
      fail(400, 'Confira nome, categoria, preços, imagem e estoque por tamanho.');
    }
    const productId = await transaction(async (db) => {
      if (!await db.get('SELECT id FROM categories WHERE id = ?', [categoryId])) fail(400, 'Categoria inválida.');
      if (dropId !== null && !await db.get('SELECT id FROM drops WHERE id = ?', [dropId])) fail(400, 'Drop inválido.');
      const values = [categoryId, name.trim(), description.trim(), price, salePrice, image, dropId,
        Number(dropId !== null || req.body.limitedEdition === true), Number(active),
        sizes.reduce((sum, entry) => sum + entry.stock, 0)];
      let target = id;
      if (id) {
        const result = await db.run(`UPDATE products SET category_id = ?, name = ?, description = ?, price = ?,
          sale_price = ?, image_url = ?, drop_id = ?, limited_edition = ?, active = ?, stock = ? WHERE id = ?`, [...values, id]);
        if (!result.changes) fail(404, 'Produto não encontrado.');
        const previous = await db.all('SELECT size, stock FROM product_sizes WHERE product_id = ? ORDER BY id', [id]);
        if (JSON.stringify(previous) !== JSON.stringify(req.body.expectedSizes)) {
          fail(409, 'O estoque mudou. Recarregue o painel antes de salvar.');
        }
        await db.run('DELETE FROM product_sizes WHERE product_id = ?', [id]);
      } else {
        const result = await db.run(`INSERT INTO products (category_id, name, description, price, sale_price,
          image_url, drop_id, limited_edition, active, stock) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, values);
        target = result.lastID;
      }
      for (const { size, stock } of sizes) {
        await db.run('INSERT INTO product_sizes (product_id, size, stock) VALUES (?, ?, ?)', [target, size.trim(), stock]);
      }
      return Number(target);
    });
    res.status(id ? 200 : 201).json({ id: productId });
  }

  app.post('/api/admin/products', ...guards, route(saveProduct));
  app.put('/api/admin/products/:id', ...guards, route(saveProduct));
  app.delete('/api/admin/products/:id', ...guards, route(async (req, res) => {
    const [result] = await query('UPDATE products SET active = 0 WHERE id = ?', [req.params.id]);
    if (!result.changes) fail(404, 'Produto não encontrado.');
    res.status(204).end();
  }));
}

module.exports = { registerAdminProducts };
