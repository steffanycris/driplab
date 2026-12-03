const state = {
  page: 'home',
  category: null,
  product: null,
  cart: JSON.parse(localStorage.getItem('driplab-cart') || '[]'),
  user: JSON.parse(localStorage.getItem('driplab-user') || 'null'),
  token: localStorage.getItem('driplab-token'),
  products: [],
  searchTerm: new URLSearchParams(window.location.search).get('search')?.trim() || '',
  searchResults: [],
  productOrigin: 'home',
  drops: [],
  dropId: null,
  votes: [],
  badges: [],
  orders: [],
  ordersLoaded: false,
};

const app = document.querySelector('#app');
const searchInput = document.querySelector('#productSearch');
searchInput.value = state.searchTerm;
const money = (value) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
const escapeHTML = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
})[char]);

async function api(path, { method = 'GET', body, token = state.token } = {}) {
  const response = await fetch('/api' + path, {
    method,
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = response.status === 204 ? null : await response.json();
  if (!response.ok) throw Object.assign(new Error(result?.error || 'Não foi possível concluir a solicitação.'), { status: response.status });
  return result;
}

function withForm(handler) {
  return async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const button = form.querySelector('button[type="submit"], button:not([type])');
    if (button?.disabled) return;
    if (button) button.disabled = true;
    try {
      await handler(form, Object.fromEntries(new FormData(form)));
    } catch (error) {
      showFeedback(error.message, { error: true });
    } finally {
      if (button) button.disabled = false;
    }
  };
}

function syncUser(user) {
  state.user = { ...state.user, ...user };
  localStorage.setItem('driplab-user', JSON.stringify(state.user));
}

function clearSession() {
  Object.assign(state, { user: null, token: null, orders: [], ordersLoaded: false, badges: [] });
  localStorage.removeItem('driplab-user');
  localStorage.removeItem('driplab-token');
}

const heroImage = '/assets/campanha/nova-linha-moletons.jpg';
const campaignPhotos = [
  ['looks-urbanos', 'Dois modelos com looks DripLab em frente ao muro grafitado.'],
  ['camiseta-e-cargo', 'Modelo com camiseta estampada e calça cargo preta.'],
  ['streetwear-no-banco', 'Dois modelos sentados em um banco com peças da coleção DripLab.'],
  ['moletom-e-cargo', 'Modelo de moletom preto e calça cargo em frente a um portão grafitado.'],
];
const team = [
  ['pedro-dutra', 'Pedro Dutra', 'Multimídia'],
  ['isabella-avila', 'Isabella Ávila', 'Desenvolvimento de Sistemas'],
  ['nicolas-menezes', 'Nicolas Menezes', 'Design Gráfico'],
  ['steffany-cristina', 'Steffany Cristina', 'Desenvolvimento de Sistemas'],
  ['igor-araujo', 'Igor Araújo', 'Jogos Digitais'],
];

async function fetchProducts(search = '') {
  const url = search ? `/api/products?${new URLSearchParams({ search })}` : '/api/products';
  const response = await fetch(url);
  if (!response.ok) throw new Error('Não foi possível carregar os produtos.');
  return response.json();
}

function normalizeDrop(drop) {
  const startsAt = drop.starts_at || drop.startsAt;
  const parsedDate = startsAt ? new Date(startsAt) : null;
  return {
    ...drop,
    startsAt: parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate.toISOString() : null,
    endsAt: drop.ends_at,
    requiredPoints: Number(drop.required_points || 0),
    accessLevel: Number(drop.access_level ?? drop.accessLevel ?? 1),
  };
}

function showFeedback(message, { title = 'DripLab', error = false } = {}) {
  const modal = document.querySelector('#feedbackModal');
  document.querySelector('#feedbackTitle').textContent = title;
  document.querySelector('#feedbackMessage').textContent = message;
  document.querySelector('#feedbackIcon').innerHTML = `<i class="fa-solid ${error ? 'fa-circle-exclamation' : 'fa-circle-check'}"></i>`;
  modal.hidden = false;
  document.body.classList.add('modal-open');
}

function closeFeedback() {
  document.querySelector('#feedbackModal').hidden = true;
  document.body.classList.remove('modal-open');
}

function saveCart() {
  localStorage.setItem('driplab-cart', JSON.stringify(state.cart));
  renderCart();
}

function productById(id) {
  return state.products.find((item) => item.id === Number(id)) || null;
}

function orderItemProduct(item) {
  const product = productById(item.productId ?? item.product_id);
  return {
    ...item,
    name: item.name || product?.name || 'Produto DripLab',
    image: item.image || product?.image || heroImage,
    size: item.size || 'Único',
    quantity: Number(item.quantity) || 1,
    unitPrice: Number(item.unitPrice ?? item.unit_price ?? product?.price ?? 0),
  };
}

function navigate(page, data = null) {
  if (page === 'product' && state.page !== 'login') state.productOrigin = state.page;
  if (page === 'drop' && data?.dropId) state.dropId = Number(data.dropId);
  if (page === 'account') state.ordersLoaded = false;
  if (state.searchTerm && page !== 'search' && !(page === 'product' && state.productOrigin === 'search')) {
    history.replaceState(null, '', '/');
    state.searchTerm = '';
    searchInput.value = '';
  }
  state.page = page;
  state.category = data?.category ?? (page === 'catalog' ? state.category : null);
  state.product = data?.product || null;
  window.scrollTo({ top: 0 });
  render();
}

function headerActive() {
  document.querySelectorAll('[data-page],[data-category]').forEach((button) => button.classList.remove('active'));
  const selector = state.category ? `[data-category="${state.category}"]` : `[data-page="${state.page}"]`;
  const active = document.querySelector(`.nav ${selector}`);
  active?.classList.add('active');
}

function footerlessProduct(product) {
  return `<article class="card" data-product-category="${escapeHTML(product.category)}"><button data-product="${product.id}"><img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}" loading="lazy"><h3>${escapeHTML(product.name)}</h3>${product.limitedEdition ? '<span class="edition">Edição limitada</span>' : ''}<p class="card-price">${priceMarkup(product)}</p><p class="card-installments">Até 6x de <strong>${money(product.price / 6)}</strong></p></button></article>`;
}

function priceMarkup(product) {
  return `${product.salePrice != null ? `<del>${money(product.regularPrice)}</del> ` : ''}${money(product.price)}`;
}

function home() {
  const drop = state.drops.find(({ name }) => name === 'Pink Rebellion') || state.drops[0];
  const offers = state.products.filter(({ salePrice }) => salePrice != null).slice(0, 6);
  const bestSellers = state.products.filter((product) => product.unitsSold > 0)
    .sort((first, second) => second.unitsSold - first.unitsSold).slice(0, 3);
  const featured = bestSellers.length ? bestSellers : state.products.slice(0, 3);
  return `
    <h1 class="campaign-banner"><img src="${heroImage}" width="1600" height="653" fetchpriority="high" alt="DripLab — Nova linha de moletons. Streetwear, identidade e atitude. Onde o estilo joga."></h1>
    <p class="campaign-tagline">A LOJA DE ROUPA MAIS HYPADA DO BRASIL</p>
    <section class="campaign-carousel" aria-label="Fotos da campanha DripLab">
      <ol class="campaign-track" id="campaignTrack" tabindex="0" aria-label="Fotos da campanha. Use as setas para navegar.">
        ${campaignPhotos.map(([name, alt]) => `<li><img src="/assets/campanha/${name}.webp" width="900" height="1200" alt="${alt}" loading="lazy"></li>`).join('')}
      </ol>
      <div class="campaign-controls">
        <button type="button" data-carousel-step="-1" aria-controls="campaignTrack" aria-label="Foto anterior" disabled>‹</button>
        ${campaignPhotos.map((_, index) => `<button type="button" data-carousel-slide="${index}" aria-controls="campaignTrack" aria-label="Ir para foto ${index + 1}" ${index === 0 ? 'aria-current="true"' : ''}><span aria-hidden="true"></span></button>`).join('')}
        <button type="button" data-carousel-step="1" aria-controls="campaignTrack" aria-label="Próxima foto">›</button>
      </div>
    </section>
    <div class="home-content">
      <section class="home-featured">
        <h2 class="section-title">${bestSellers.length ? 'MAIS VENDIDOS' : 'DESTAQUES DA COLEÇÃO'}</h2>
        <div class="grid">${featured.map(footerlessProduct).join('')}</div>
      </section>
      ${offers.length ? `<section class="home-featured"><h2 class="section-title">PROMOÇÕES EM DESTAQUE</h2>
        <div class="grid">${offers.map(footerlessProduct).join('')}</div></section>` : ''}
      ${drop ? `<section class="drop" data-drop-start="${escapeHTML(drop.startsAt)}" data-drop-end="${escapeHTML(drop.endsAt)}">
        <div><small>DROP LIMITADO</small><h2>${escapeHTML(drop.name)}</h2><p>${drop.requiredPoints} pontos · Acesso nível ${drop.accessLevel}</p></div>
        <div role="timer" class="drop-timer"></div><button class="secondary" data-drop="${drop.id}">EXPLORAR DROP</button>
      </section>` : ''}
      <section class="vote"><div><small>COMUNIDADE DRIPLAB</small><h2>Qual coleção deve ser o próximo drop?</h2>
        <p>${state.user?.votedFor ? `Seu voto foi em ${escapeHTML(state.user.votedFor)}.` : 'Escolha uma coleção e ganhe 100 pontos. Cada conta pode votar uma vez.'}</p></div>
        <form id="voteForm"><fieldset ${state.user?.votedFor ? 'disabled' : ''}><legend>Coleções</legend>
          ${state.votes.map(({ collection_name: name, total, demoTotal }) => `<label><input type="radio" name="collection" required value="${escapeHTML(name)}" ${state.user?.votedFor === name ? 'checked' : ''}>
            <span>${escapeHTML(name)}</span><small>${total + demoTotal} votos · ${demoTotal} de exemplo</small></label>`).join('')}
          <button class="primary" type="submit">VOTAR</button>
        </fieldset></form>
      </section>
    </div>`;
}

function bindCampaignCarousel() {
  const track = document.querySelector('#campaignTrack');
  if (!track) return;

  const slides = [...track.children];
  const dots = [...app.querySelectorAll('[data-carousel-slide]')];
  const previous = app.querySelector('[data-carousel-step="-1"]');
  const next = app.querySelector('[data-carousel-step="1"]');
  let current = 0;

  function update(index) {
    current = index;
    dots.forEach((dot, position) => {
      if (position === index) dot.setAttribute('aria-current', 'true');
      else dot.removeAttribute('aria-current');
    });
    previous.disabled = index === 0;
    next.disabled = index === slides.length - 1;
  }

  function goTo(index) {
    const target = Math.max(0, Math.min(index, slides.length - 1));
    track.scrollLeft = slides[target].offsetLeft;
    update(target);
  }

  previous.addEventListener('click', () => goTo(current - 1));
  next.addEventListener('click', () => goTo(current + 1));
  dots.forEach((dot, index) => dot.addEventListener('click', () => goTo(index)));
  track.addEventListener('scroll', () => {
    const distance = (index) => Math.abs(slides[index].offsetLeft - track.scrollLeft);
    update(slides.reduce((nearest, _, index) => distance(index) < distance(nearest) ? index : nearest, 0));
  }, { passive: true });
  track.addEventListener('keydown', (event) => {
    const targets = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: slides.length - 1 };
    if (!Object.hasOwn(targets, event.key)) return;
    event.preventDefault();
    goTo(targets[event.key]);
  });
}

const catalogTitles = {
  roupas: 'ROUPAS',
  tenis: 'TÊNIS',
  acessorios: 'ACESSÓRIOS',
  conjuntos: 'CONJUNTOS',
  imediato: 'ENVIO IMEDIATO',
};

function catalog() {
  const isSearch = state.page === 'search';
  const drop = state.page === 'drop' ? state.drops.find(({ id }) => id === state.dropId) : null;
  const title = isSearch ? 'RESULTADOS DA BUSCA' : drop?.name || catalogTitles[state.category];
  const products = isSearch ? state.searchResults : state.products.filter((product) =>
    state.page === 'drop' ? product.dropId === state.dropId : product.category === state.category);
  const emptyMessage = isSearch ? 'Nenhum produto encontrado. Tente outro termo.' : 'Nenhum produto nesta coleção por enquanto.';
  return `<section class="catalog"><div class="catalog-meta"><h1>${escapeHTML(title)}</h1>${isSearch ? '<p class="search-term" id="searchTerm"></p>' : ''}<span>${products.length} ${products.length === 1 ? 'produto' : 'produtos'}</span></div>${products.length ? `<div class="grid">${products.map(footerlessProduct).join('')}</div>` : `<p class="empty">${emptyMessage}</p>`}</section>`;
}

function about() {
  return `<section class="about">
    <h1>SOBRE NÓS</h1>
    <div class="about-copy">
      <p>A <span class="pink">DripLab</span> é uma marca de streetwear digital-first criada para conectar moda, cultura urbana e inovação digital em uma experiência única. Mais do que oferecer produtos, buscamos construir uma comunidade em torno de estilo, identidade, exclusividade e pertencimento.</p>
      <p>Nosso conceito parte da criação de drops limitados e coleções exclusivas, desenvolvidos para transformar cada lançamento em um momento de descoberta e interação. Acreditamos que a moda vai além daquilo que vestimos: ela representa personalidade, referências culturais e a maneira como cada pessoa se expressa no mundo.</p>
      <a class="primary about-game" href="https://mob-s2.itch.io/dripn-gamming">
        <i class="fa-solid fa-gamepad" aria-hidden="true"></i> JOGAR DRIP'N GAMMING
      </a>
    </div>
    <div class="team">
      ${team.map(([image, name, role]) => `
        <figure>
          <img src="/assets/equipe/${image}.webp" width="420" height="456" alt="">
          <figcaption><strong>${name}</strong><span>${role}</span></figcaption>
        </figure>`).join('')}
    </div>
  </section>`;
}

function productPage(product) {
  if (!product) return home();
  return `<section><button class="back" data-page="${state.productOrigin}"><i class="fa-solid fa-arrow-left"></i> Voltar</button>
    <div class="product"><div class="product-media"><img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}"></div>
    <div><p class="rating" id="productRating">Carregando avaliações…</p><h1>${escapeHTML(product.name)}</h1>
    ${product.limitedEdition ? '<span class="edition">Edição limitada</span>' : ''}
    <p>${escapeHTML(product.description)}</p><p class="price">${priceMarkup(product)}</p>
    <p class="installments"><i class="fa-regular fa-credit-card"></i> em até 6x de ${money(product.price / 6)}</p>
    <strong>Tamanhos</strong><div class="sizes">${product.sizes.map((size, index) =>
      `<button class="${index === 0 ? 'selected' : ''}" data-size="${escapeHTML(size)}">${escapeHTML(size)}</button>`).join('')}</div>
    <button class="primary" data-add="${product.id}" ${product.sizes.length ? '' : 'disabled'}>
      <i class="fa-solid fa-bag-shopping"></i> ${product.sizes.length ? 'ADICIONAR AO CARRINHO' : 'ESGOTADO'}
    </button></div></div>
    <section class="reviews" data-review-product="${product.id}">
      <div class="reviews-heading"><h2>Avaliações</h2><span id="reviewSummary">Carregando…</span></div>
      <div id="reviewList" class="review-list"></div>
      <div id="reviewEditor"></div>
      <div id="demoReviewList"></div>
    </section></section>`;
}

function auth(type) {
  const register = type === 'register';
  return `<section class="auth"><h1>${register ? 'Crie sua conta' : 'Fazer login'}</h1><p>${register ? 'Entre para a comunidade DripLab.' : 'Insira seu e-mail e senha.'}</p><form id="authForm">${register ? '<label class="field">Nome<input name="name" autocomplete="name" required></label>' : ''}<label class="field">E-mail<input name="email" type="email" autocomplete="email" required></label><label class="field">Senha<input name="password" type="password" minlength="6" autocomplete="${register ? 'new-password' : 'current-password'}" required></label><button class="primary">${register ? 'REGISTRAR' : 'CONTINUAR'}</button></form><button class="link" data-page="${register ? 'login' : 'register'}">${register ? 'Já tenho conta' : 'Registre-se já'}</button></section>`;
}

function profile() {
  const user = state.user;
  if (!user) return auth('login');
  const orders = state.orders;
  const orderMarkup = !state.ordersLoaded ? '<p>Carregando pedidos…</p>' : orders.length ? orders.map((order) => `<article class="order"><div class="order-head"><strong>Pedido #${order.id}</strong><span class="order-status">${escapeHTML(order.status)}</span></div><div class="order-items">${(order.items || []).map((rawItem) => { const item = orderItemProduct(rawItem); return `<div class="order-item"><img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}" onerror="this.onerror=null;this.src='${heroImage}'"><div><h4>${escapeHTML(item.name)}</h4><p>Tamanho: ${escapeHTML(item.size)} · Quantidade: ${item.quantity}</p><strong>${money(item.unitPrice * item.quantity)}</strong></div></div>`; }).join('')}</div><div class="order-footer"><span>${dateLabel(order.created_at)}</span><strong>Total: ${money(order.total)}</strong></div></article>`).join('') : '<div class="empty account-empty"><i class="fa-solid fa-box-open"></i><p>Você ainda não fez nenhum pedido.</p><button class="secondary" data-page="home">EXPLORAR PRODUTOS</button></div>';
  return `<section class="profile"><aside class="identity"><img class="avatar" src="/assets/mascot.png" alt="Perfil de ${escapeHTML(user.name)}"><h2>${escapeHTML(user.name)}</h2><p>${escapeHTML(user.email)}</p><div class="stats"><span>${user.points || 0}<br><small>Pontos</small></span><span>${user.level || 1}<br><small>Nível</small></span><span><i class="fa-solid fa-star"></i><br><small>Drip</small></span></div>${user.role === 'admin' ? '<button class="secondary" data-page="admin">Painel administrativo</button>' : ''}
  <button class="secondary" data-page="edit-profile">Editar cadastro</button><button class="secondary" id="logoutButton">Sair da Conta</button></aside><div><div class="catalog-meta"><h1>Meus pedidos</h1><span>${orders.length} pedido(s)</span></div><div class="account-orders">${orderMarkup}</div>${badgeGallery()}</div></section>`;
}

function badgeGallery() {
  if (!state.badges.length) return '';
  const icons = {
    'Primeiro Login': 'user', 'Primeira Compra': 'bag-shopping', Votante: 'check-to-slot',
    Comentarista: 'star', Colecionador: 'layer-group', 'Nível 5': 'bolt',
    'Drop Hunter': 'bullseye', 'DripLab OG': 'crown',
  };
  const earnedCount = state.badges.filter((badge) => badge.earned).length;
  return `<section class="account-badges"><div class="badge-heading">
    <h2>Conquistas</h2><span>${earnedCount} de ${state.badges.length} desbloqueadas</span></div>
    <ul>${state.badges.map(({ name, description, earned }) => `<li class="achievement ${earned ? 'achievement-earned' : ''}">
      <div class="achievement-icon"><i class="fa-solid fa-${icons[name] || 'trophy'}" aria-hidden="true"></i></div>
      <strong>${escapeHTML(name === 'Comentarista' ? 'Avaliador' : name)}</strong>
      <span>${escapeHTML(description)}</span><small><i class="fa-solid fa-${earned ? 'check' : 'lock'}" aria-hidden="true"></i>
        ${earned ? 'Conquistada' : 'Bloqueada'}</small>
    </li>`).join('')}</ul></section>`;
}

function editProfile() {
  return `<section class="auth"><h1>Editar cadastro</h1>
    <form id="profileForm">
      <label class="field">Nome<input name="name" value="${escapeHTML(state.user.name)}" autocomplete="name" maxlength="100" required></label>
      <label class="field">E-mail<input name="email" type="email" value="${escapeHTML(state.user.email)}" autocomplete="email" required></label>
      <label class="field">Senha atual<input name="currentPassword" type="password" autocomplete="current-password" required></label>
      <label class="field">Nova senha (opcional)<input name="password" type="password" minlength="6" autocomplete="new-password"></label>
      <button class="primary" type="submit">SALVAR ALTERAÇÕES</button>
    </form><button class="link" data-page="account">Voltar à conta</button></section>`;
}

function checkout() {
  if (!state.cart.length) return `<section class="confirmation"><h1>Seu carrinho está vazio</h1><button class="primary" data-page="home">RETORNAR À LOJA</button></section>`;
  const total = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return `<section class="checkout"><div><div class="checkout-items">${state.cart.map((item) =>
    `<div class="checkout-product"><img src="${escapeHTML(item.image)}" alt=""><div><h3>${escapeHTML(item.name)}</h3>
    <strong>${money(item.price * item.quantity)}</strong><p>Tamanho: ${escapeHTML(item.size)} · Quantidade: ${item.quantity}</p></div></div>`).join('')}</div>
    <h2>Total: ${money(total)}</h2></div><form id="checkoutForm"><h1>Finalizar pedido</h1>
    <p>Checkout demonstrativo. Nenhuma cobrança será feita.</p>
    <label class="field">Endereço<input name="address" maxlength="500" autocomplete="street-address" required></label>
    <fieldset class="payment-options"><legend>Forma de pagamento simulada</legend>
      <label><input type="radio" name="payment" value="credit" checked> Cartão de crédito</label>
      <label><input type="radio" name="payment" value="debit"> Cartão de débito</label>
      <label><input type="radio" name="payment" value="pix"> Pix</label>
    </fieldset><button class="primary" type="submit">REGISTRAR PEDIDO</button></form></section>`;
}

function confirmation() {
  return `<section class="confirmation"><h1>Pedido #${state.lastOrder.id} registrado</h1>
    <p>Destino da entrega</p><p class="address">${escapeHTML(state.lastOrder.address)}</p>
    <button class="primary" data-page="account">VER MEUS PEDIDOS</button></section>`;
}

function render() {
  headerActive();
  app.classList.toggle('home-page', state.page === 'home');
  app.classList.toggle('about-page', state.page === 'about');
  if (['catalog', 'search', 'drop'].includes(state.page)) {
    app.innerHTML = catalog();
    if (state.page === 'search') document.querySelector('#searchTerm').textContent = `“${state.searchTerm}”`;
  }
  else if (state.page === 'about') app.innerHTML = about();
  else if (state.page === 'product') app.innerHTML = productPage(state.product);
  else if (state.page === 'login' || state.page === 'register') app.innerHTML = auth(state.page);
  else if (state.page === 'account') app.innerHTML = profile();
  else if (state.page === 'edit-profile' && state.user) app.innerHTML = editProfile();
  else if (state.page === 'admin' && state.user?.role === 'admin') {
    renderAdmin();
  }
  else if (state.page === 'checkout') app.innerHTML = checkout();
  else if (state.page === 'confirmation') app.innerHTML = confirmation();
  else app.innerHTML = home();
  bindPage();
}

function renderCart() {
  const count = state.cart.reduce((sum, item) => sum + item.quantity, 0);
  const total = state.cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  document.querySelector('#cartCount').textContent = count || '';
  document.querySelector('#cartTotal').textContent = money(total);
  document.querySelector('#cartItems').innerHTML = state.cart.length ? state.cart.map((item, index) => `<article class="cart-row"><img src="${escapeHTML(item.image)}" alt="${escapeHTML(item.name)}"><div><h4>${escapeHTML(item.name)}</h4><p>${escapeHTML(item.size)} · ${money(item.price)}</p><div class="quantity"><button data-quantity="${index}" data-change="-1" aria-label="Diminuir quantidade"><i class="fa-solid fa-minus"></i></button><strong>${item.quantity}</strong><button data-quantity="${index}" data-change="1" aria-label="Aumentar quantidade"><i class="fa-solid fa-plus"></i></button></div></div><button class="remove-item" data-remove="${index}" aria-label="Remover ${escapeHTML(item.name)}"><i class="fa-solid fa-trash"></i></button></article>`).join('') : '<p class="empty">Seu carrinho está vazio.</p>';
}

function reconcileCart() {
  state.cart = state.cart.flatMap(({ id, size, quantity }) => {
    const product = productById(id);
    return product?.sizes.includes(size) ? [{ ...product, size, quantity }] : [];
  });
  saveCart();
}

function openCart(open = true) {
  document.querySelector('#cartDrawer').classList.toggle('open', open);
  document.querySelector('#scrim').classList.toggle('visible', open);
}

function bindPage() {
  app.querySelectorAll('[data-product]').forEach((button) => button.addEventListener('click', () => navigate('product', { product: productById(button.dataset.product), category: state.category })));
  app.querySelectorAll('[data-size]').forEach((button) => button.addEventListener('click', () => { app.querySelectorAll('[data-size]').forEach((item) => item.classList.remove('selected')); button.classList.add('selected'); }));
  app.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => {
    const product = productById(button.dataset.add);
    if (!product.sizes.length) return;
    const size = app.querySelector('.sizes .selected')?.dataset.size || product.sizes[0];
    const found = state.cart.find((item) => item.id === product.id && item.size === size);
    if (found) found.quantity += 1;
    else state.cart.push({ ...product, size, quantity: 1 });
    saveCart();
    openCart();
  }));
  document.querySelector('#authForm')?.addEventListener('submit', withForm(submitAuth));
  document.querySelector('#checkoutForm')?.addEventListener('submit', withForm(submitCheckout));
  document.querySelector('#profileForm')?.addEventListener('submit', withForm(async (_form, data) => {
    syncUser(await api('/profile', { method: 'PUT', body: data }));
    navigate('account');
    showFeedback('Cadastro atualizado.');
  }));
  document.querySelector('#logoutButton')?.addEventListener('click', () => {
    clearSession();
    navigate('home');
  });
  document.querySelector('#voteForm')?.addEventListener('submit', withForm(vote));
  if (state.page === 'product' && state.product) loadReviews(state.product.id);
  if (state.page === 'account' && state.token && !state.ordersLoaded) loadOrders();
  bindCampaignCarousel();
  clearInterval(window.dripTimer);
  startCountdown();
}

function stars(value) {
  const rating = Number(value) || 0;
  return `<span class="review-stars" role="img" aria-label="${rating.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} de 5 estrelas">
    <span aria-hidden="true">★★★★★</span><span aria-hidden="true" style="width:${Math.min(5, Math.max(0, rating)) * 20}%">★★★★★</span>
  </span>`;
}

function reviewForm(entry) {
  return `<form class="review-form">
    <h3>${entry ? 'Editar avaliação' : 'Deixe sua avaliação'}</h3>
    <fieldset class="rating-input"><legend>Nota</legend>${[1, 2, 3, 4, 5].map((value) =>
      `<label><input type="radio" name="rating" value="${value}" aria-label="${value} ${value === 1 ? 'estrela' : 'estrelas'}"
        ${entry?.rating === value ? 'checked' : ''} required><span aria-hidden="true">★</span></label>`).join('')}</fieldset>
    <label class="field">Sua avaliação<textarea name="body" minlength="3" maxlength="1000" required>${escapeHTML(entry?.body)}</textarea></label>
    <button class="primary" type="submit">${entry ? 'SALVAR' : 'PUBLICAR'}</button>
    ${entry ? '<button class="secondary" type="button" data-cancel-edit>Cancelar</button>' : ''}
  </form>`;
}

async function loadReviews(productId) {
  const section = app.querySelector('[data-review-product]');
  try {
    const path = `/products/${productId}/reviews`;
    const result = await api(path);
    if (!section?.isConnected) return;
    const count = result.count === 1 ? '1 avaliação' : `${result.count} avaliações`;
    app.querySelector('#productRating').innerHTML = `${stars(result.average)} <span>(${count})</span>`;
    section.querySelector('#reviewSummary').innerHTML = `${stars(result.average)} · ${count}`;
    const entries = result.reviews;
    const list = section.querySelector('#reviewList');
    const editor = section.querySelector('#reviewEditor');
    const author = (entry) => state.user?.id === entry.userId;
    const demo = section.querySelector('#demoReviewList');
    demo.innerHTML = result.demoReviews.length ? `<section class="demo-reviews">
      <h3>Avaliações de demonstração</h3><div class="review-list">${result.demoReviews.map(({ rating, body }) =>
        `<article class="review">${stars(rating)}<p>${escapeHTML(body)}</p></article>`).join('')}</div></section>` : '';
    list.innerHTML = entries.length ? entries.map((entry) => `<article class="review">
      <div class="review-meta"><strong>${escapeHTML(entry.userName)}</strong>
      <span>${stars(entry.rating)} ${dateLabel(entry.createdAt)}</span></div>
      <p>${escapeHTML(entry.body)}</p>${author(entry) ? `<div class="review-actions">
        <button class="link" type="button" data-edit-entry="${entry.id}">Editar</button>
        <button class="link" type="button" data-delete-entry="${entry.id}">Excluir</button>
      </div>` : ''}</article>`).join('') : '<p class="empty">Ainda não há avaliações de clientes.</p>';
    const openEditor = (entry) => {
      editor.innerHTML = state.user && (entry || !entries.some(author)) ? reviewForm(entry) :
        !state.user ? '<button class="link" data-review-login>Entre para avaliar</button>' : '';
      const form = editor.querySelector('form');
      form?.querySelector('[data-cancel-edit]')?.addEventListener('click', () => openEditor());
      form?.addEventListener('submit', withForm(async (_form, data) => {
        await api(`${path}${entry ? '/' + entry.id : ''}`,
          { method: entry ? 'PUT' : 'POST', body: data });
        if (section.isConnected) await loadReviews(productId);
      }));
      if (entry) form?.querySelector('textarea').focus();
    };
    openEditor();
    list.querySelectorAll('[data-edit-entry]').forEach((button) => button.addEventListener('click', () =>
      openEditor(entries.find((entry) => entry.id === Number(button.dataset.editEntry)))));
    list.querySelectorAll('[data-delete-entry]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Excluir esta avaliação?')) return;
      button.disabled = true;
      try {
        await api(`${path}/${button.dataset.deleteEntry}`, { method: 'DELETE' });
        if (section.isConnected) await loadReviews(productId);
      } catch (error) {
        showFeedback(error.message, { error: true });
        button.disabled = false;
      }
    }));
  } catch (error) {
    if (section?.isConnected) section.querySelector('#reviewSummary').textContent = error.message;
  }
}

function dateLabel(value) {
  return new Date(String(value).replace(' ', 'T') + (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? 'Z' : '')).toLocaleDateString('pt-BR');
}

async function loadOrders() {
  const token = state.token;
  try {
    const [orders, profile, { badges }] = await Promise.all([
      api('/orders', { token }), api('/profile', { token }), api('/badges', { token }),
    ]);
    if (token !== state.token) return;
    syncUser(profile);
    Object.assign(state, { orders, badges, ordersLoaded: true });
    if (state.page === 'account') render();
  } catch (error) {
    if (token !== state.token || state.page !== 'account') return;
    if (error.status === 401 || error.status === 404) {
      clearSession();
      return navigate('login');
    }
    showFeedback(error.message, { error: true });
    app.querySelector('.account-orders').textContent = 'Não foi possível carregar os pedidos. Reabra a conta para tentar novamente.';
  }
}

async function submitAuth(_form, data) {
  const register = state.page === 'register';
  const result = await api(register ? '/auth/register' : '/auth/login', { method: 'POST', body: data, token: null });
  if (register) {
    showFeedback('Sua conta foi criada. Agora faça login para continuar.', { title: 'Conta criada' });
    return navigate('login');
  }
  clearSession();
  state.token = result.token;
  syncUser(result.user);
  localStorage.setItem('driplab-token', result.token);
  navigate(state.afterLogin || 'account', state.afterLoginData);
  state.afterLogin = null;
  state.afterLoginData = null;
}

function requireLogin(page, data = null) {
  state.afterLogin = page;
  state.afterLoginData = data;
  navigate('login');
}

async function submitCheckout(form, data) {
  if (!state.token) return requireLogin('checkout');
  form.dataset.requestId ||= crypto.randomUUID();
  try {
    state.lastOrder = await api('/orders', {
      method: 'POST',
      body: {
        items: state.cart.map(({ id, quantity, size }) => ({ productId: id, quantity, size })),
        paymentMethod: data.payment, address: data.address, requestId: form.dataset.requestId,
      },
    });
  } catch (error) {
    if (error.status === 401) {
      clearSession();
      return requireLogin('checkout');
    }
    throw error;
  }
  state.cart = [];
  saveCart();
  state.ordersLoaded = false;
  navigate('confirmation');
}

async function vote(_form, data) {
  if (!state.token) return requireLogin('home');
  const result = await api('/votes', { method: 'POST', body: data });
  syncUser({ points: result.points, level: result.level, votedFor: result.vote.collection_name });
  state.votes.find(({ collection_name }) => collection_name === result.vote.collection_name).total++;
  if (state.page === 'home') render();
  showFeedback(`Você ganhou 100 pontos. Total acumulado: ${result.points}.`, { title: 'Voto registrado!' });
}

function startCountdown() {
  const drop = app.querySelector('[data-drop-start]');
  if (!drop) return;
  const node = drop.querySelector('.drop-timer');
  const update = () => {
    const start = Date.parse(drop.dataset.dropStart);
    const end = Date.parse(drop.dataset.dropEnd);
    const now = Date.now();
    const upcoming = start > now;
    const gap = (upcoming ? start : end) - now;
    if (gap <= 0) {
      node.textContent = 'Drop encerrado';
      return;
    }
    if (!Number.isFinite(gap)) {
      node.textContent = 'Drop aberto';
      return;
    }
    const clock = [Math.floor(gap / 3600000), Math.floor(gap / 60000) % 60, Math.floor(gap / 1000) % 60]
      .map((number) => String(number).padStart(2, '0')).join(':');
    node.innerHTML = `<small>${upcoming ? 'Começa em' : 'Termina em'}</small><strong class="countdown">${clock}</strong>`;
  };
  update();
  window.dripTimer = setInterval(update, 1000);
}

document.addEventListener('click', (event) => {
  const page = event.target.closest('[data-page]')?.dataset.page;
  const category = event.target.closest('[data-category]')?.dataset.category;
  if (page) navigate(page === 'account' && !state.user ? 'login' : page);
  const dropId = event.target.closest('[data-drop]')?.dataset.drop;
  if (dropId) navigate('drop', { dropId });
  if (category) navigate('catalog', { category });
  if (event.target.closest('[data-review-login]')) requireLogin('product', { product: state.product, category: state.category });
  if (event.target.closest('#cartButton')) openCart();
  if (event.target.closest('[data-close-cart],#scrim')) openCart(false);
  const remove = event.target.closest('[data-remove]');
  if (remove) { state.cart.splice(Number(remove.dataset.remove), 1); saveCart(); }
  const quantity = event.target.closest('[data-quantity]');
  if (quantity) {
    const item = state.cart[Number(quantity.dataset.quantity)];
    item.quantity = Math.max(1, item.quantity + Number(quantity.dataset.change));
    saveCart();
  }
  if (event.target.closest('#checkoutButton')) { openCart(false); state.token ? navigate('checkout') : requireLogin('checkout'); }
  if (event.target.closest('[data-close-modal]')) closeFeedback();
});
document.querySelector('#feedbackModal').addEventListener('click', (event) => {
  if (event.target.id === 'feedbackModal') closeFeedback();
});

(async function init() {
  try {
    const [products, drops, searchResults, votes] = await Promise.all([
      fetchProducts(),
      api('/drops'),
      state.searchTerm ? fetchProducts(state.searchTerm) : [],
      api('/votes'),
    ]);
    if (state.token) {
      try { syncUser(await api('/profile')); }
      catch (error) { if ([401, 404].includes(error.status)) clearSession(); }
    } else clearSession();
    state.votes = votes;
    state.products = products;
    state.drops = drops.map(normalizeDrop);
    if (state.searchTerm) {
      state.page = 'search';
      state.searchResults = searchResults;
    }
    reconcileCart();
    render();
  } catch (error) {
    app.innerHTML = `<section class="confirmation"><h1>Não foi possível carregar a loja</h1><p>${escapeHTML(error.message)}</p></section>`;
  }
})();

async function loadAdmin() {
  const panel = app.querySelector('#adminProducts');
  try {
    const [products, categories, drops] = await Promise.all([
      api('/admin/products'), api('/categories'), api('/drops'),
    ]);
    if (!panel?.isConnected) return;
    panel.innerHTML = `<label class="field">Produto<select id="adminProductChoice"><option value="">Novo produto</option>
        ${products.map(({ id, name, active }) => `<option value="${id}">${escapeHTML(name)}${active ? '' : ' (arquivado)'}</option>`).join('')}
      </select></label><div id="adminEditor"></div>`;
    const choice = panel.querySelector('#adminProductChoice');
    const editor = panel.querySelector('#adminEditor');
    const openProduct = () => {
      const product = products.find(({ id }) => id === Number(choice.value));
      const listOptions = (list, selected) => list.map(({ id, name }) =>
        `<option value="${id}" ${selected === id ? 'selected' : ''}>${escapeHTML(name)}</option>`).join('');
      const dropOptions = product?.drop_id && !drops.some(({ id }) => id === product.drop_id) ?
        [...drops, { id: product.drop_id, name: 'Drop arquivado' }] : drops;
      editor.innerHTML = `<form id="adminProductForm">
        <label class="field">Nome<input name="name" required maxlength="140" value="${escapeHTML(product?.name)}"></label>
        <label class="field">Descrição<textarea name="description" maxlength="2500">${escapeHTML(product?.description)}</textarea></label>
        <label class="field">Categoria<select name="categoryId">${listOptions(categories, product?.category_id)}</select></label>
        <label class="field">Drop<select name="dropId"><option value="">Sem drop</option>${listOptions(dropOptions, product?.drop_id)}</select></label>
        <label class="field">Preço (R$)<input name="price" type="number" min="0.01" max="1000000" step="0.01" required value="${product?.price ?? ''}"></label>
        <label class="field">Preço promocional (R$)<input name="salePrice" type="number" min="0.01" step="0.01" value="${product?.sale_price ?? ''}"></label>
        <label class="field">Caminho da imagem<input name="image" placeholder="/assets/catalogo/pink-rebellion.webp" required value="${escapeHTML(product?.image_url)}"></label>
        <label class="field">Tamanho e estoque, um por linha (ex.: M:20)<textarea name="sizes" rows="4" required>${escapeHTML(product?.sizes.map(({ size, stock }) => size + ':' + stock).join('\n'))}</textarea></label>
        <label><input name="active" type="checkbox" ${product?.active === 0 ? '' : 'checked'}> Visível no catálogo</label>
        <label><input name="limitedEdition" type="checkbox" ${product?.limited_edition ? 'checked' : ''}> Edição limitada</label>
        <div class="review-actions"><button class="primary" type="submit">SALVAR PRODUTO</button>
        ${product?.active ? '<button class="secondary" type="button" id="archiveProduct">Arquivar produto</button>' : ''}</div>
      </form>`;
      editor.querySelector('form').addEventListener('submit', withForm(async (_form, data) => {
        const sizes = data.sizes.trim().split(/\r?\n/).map((line) => {
          const [size, stock, ...rest] = line.split(':');
          if (rest.length || !/^\d+$/.test(stock?.trim() || '')) throw new Error('Use o formato M:20, com um tamanho por linha.');
          return { size: size.trim(), stock: Number(stock) };
        });
        const body = {
          ...data, sizes, price: Number(data.price), salePrice: data.salePrice ? Number(data.salePrice) : null,
          categoryId: Number(data.categoryId), dropId: Number(data.dropId) || null,
          active: data.active === 'on', limitedEdition: data.limitedEdition === 'on',
          expectedSizes: product?.sizes.map(({ size, stock }) => ({ size, stock })),
        };
        await api('/admin/products' + (product ? '/' + product.id : ''), { method: product ? 'PUT' : 'POST', body });
        await refreshAdmin('Produto salvo.');
      }));
      editor.querySelector('#archiveProduct')?.addEventListener('click', async (event) => {
        if (!window.confirm('Arquivar este produto e removê-lo do catálogo?')) return;
        const button = event.currentTarget;
        button.disabled = true;
        try {
          await api('/admin/products/' + product.id, { method: 'DELETE' });
          await refreshAdmin('Produto arquivado.');
        } catch (error) {
          showFeedback(error.message, { error: true });
          button.disabled = false;
        }
      });
    };
    choice.addEventListener('change', openProduct);
    openProduct();
  } catch (error) {
    if (panel?.isConnected) panel.textContent = error.message;
  }
}

async function refreshAdmin(message) {
  state.products = await fetchProducts();
  reconcileCart();
  if (state.page === 'admin') await loadAdmin();
  showFeedback(message);
}

function renderAdmin() {
  app.innerHTML = `<section class="catalog admin-panel">
    <button class="link" data-page="account">Voltar à conta</button><h1>Painel administrativo</h1>
    <nav id="adminNav" aria-label="Administração">
      <button class="secondary" type="button" data-admin-tab="products">Produtos</button>
      <button class="secondary" type="button" data-admin-tab="drops">Drops</button>
      <button class="secondary" type="button" data-admin-tab="orders">Pedidos</button>
      <button class="secondary" type="button" data-admin-tab="publications">Moderação</button>
    </nav><div id="adminWork"></div></section>`;
  const loaders = { products: loadAdmin, drops: loadAdminDrops, orders: loadAdminOrders, publications: loadModeration };
  const buttons = app.querySelectorAll('[data-admin-tab]');
  const open = (key) => {
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.adminTab === key));
    app.querySelector('#adminWork').innerHTML = '<div id="adminProducts">Carregando…</div>';
    loaders[key]();
  };
  for (const button of buttons) button.addEventListener('click', () => open(button.dataset.adminTab));
  open('products');
}

async function loadAdminDrops(preselected) {
  const panel = app.querySelector('#adminProducts');
  try {
    const drops = await api('/admin/drops');
    if (!panel?.isConnected) return;
    panel.innerHTML = `<label class="field">Drop<select id="adminDropChoice"><option value="">Novo drop</option>
      ${drops.map(({ id, name, active }) => `<option value="${id}" ${id === preselected ? 'selected' : ''}>
        ${escapeHTML(name)}${active ? '' : ' (arquivado)'}</option>`).join('')}</select></label><div id="adminDropEditor"></div>`;
    const choice = panel.querySelector('select');
    const editor = panel.querySelector('#adminDropEditor');
    const localDate = (value) => {
      if (!value) return '';
      const date = new Date(value);
      return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    };
    const open = () => {
      const drop = drops.find(({ id }) => id === Number(choice.value));
      editor.innerHTML = `<form><label class="field">Nome<input name="name" required maxlength="100" value="${escapeHTML(drop?.name)}"></label>
        <label class="field">Início<input type="datetime-local" name="starts_at" required value="${localDate(drop?.starts_at)}"></label>
        <label class="field">Fim (opcional)<input type="datetime-local" name="ends_at" value="${localDate(drop?.ends_at)}"></label>
        <label class="field">Limite de peças<input type="number" min="1" name="item_limit" required value="${drop?.item_limit ?? 50}"></label>
        <label class="field">Pontos exigidos<input type="number" min="0" name="required_points" required value="${drop?.required_points ?? 0}"></label>
        <label class="field">Nível mínimo<input type="number" min="1" name="access_level" required value="${drop?.access_level ?? 1}"></label>
        <label><input type="checkbox" name="active" ${drop?.active === 0 ? '' : 'checked'}> Visível na loja</label>
        <div class="review-actions"><button class="primary" type="submit">SALVAR DROP</button></div></form>`;
      editor.querySelector('form').addEventListener('submit', withForm(async (_form, data) => {
        const saved = await api('/drops' + (drop ? '/' + drop.id : ''), { method: drop ? 'PUT' : 'POST', body: {
          ...data, starts_at: new Date(data.starts_at).toISOString(),
          ends_at: data.ends_at ? new Date(data.ends_at).toISOString() : null, active: data.active === 'on',
        } });
        state.drops = (await api('/drops')).map(normalizeDrop);
        if (panel.isConnected) await loadAdminDrops(saved.id);
        showFeedback('Drop salvo.');
      }));
    };
    choice.addEventListener('change', open);
    open();
  } catch (error) {
    if (panel?.isConnected) panel.textContent = error.message;
  }
}

async function loadAdminOrders() {
  const panel = app.querySelector('#adminProducts');
  const statuses = ['Em processamento', 'Enviado', 'Entregue'];
  try {
    const orders = await api('/admin/orders');
    if (!panel?.isConnected) return;
    panel.innerHTML = orders.length ? orders.map((order) => `<article class="order">
      <h2>Pedido #${order.id} · ${escapeHTML(order.customer)}</h2><p>${dateLabel(order.created_at)} · ${money(order.total)}</p>
      <ul>${order.items.map((item) => `<li>${item.quantity} × ${escapeHTML(item.name)} (${escapeHTML(item.size)})</li>`).join('')}</ul>
      <form data-order-id="${order.id}"><label class="field">Status<select name="status">
        ${statuses.map((status) => `<option ${status === order.status ? 'selected' : ''}>${status}</option>`).join('')}
      </select></label><button class="primary" type="submit">ATUALIZAR STATUS</button></form>
    </article>`).join('') : '<p>Nenhum pedido registrado.</p>';
    panel.querySelectorAll('form').forEach((form) => form.addEventListener('submit', withForm(async (_form, body) => {
      await api('/admin/orders/' + form.dataset.orderId, { method: 'PUT', body });
      showFeedback('Status atualizado.');
    })));
  } catch (error) {
    if (panel?.isConnected) panel.textContent = error.message;
  }
}

async function loadModeration() {
  const panel = app.querySelector('#adminProducts');
  try {
    const entries = await api('/admin/publications');
    if (!panel?.isConnected) return;
    panel.innerHTML = entries.length ? entries.map((entry) => `<article class="review">
      <div class="review-meta"><strong>${escapeHTML(entry.product)} · ${escapeHTML(entry.author)}</strong>
      <span>${stars(entry.rating)} · ${dateLabel(entry.created_at)}</span></div>
      <p>${escapeHTML(entry.body)}</p><button class="link" data-moderate="${entry.type}/${entry.id}">Remover publicação</button>
    </article>`).join('') : '<p>Nenhuma publicação para moderar.</p>';
    panel.querySelectorAll('[data-moderate]').forEach((button) => button.addEventListener('click', async () => {
      if (!window.confirm('Remover esta publicação da loja?')) return;
      button.disabled = true;
      try {
        await api('/admin/publications/' + button.dataset.moderate, { method: 'DELETE' });
        if (panel.isConnected) await loadModeration();
      } catch (error) {
        showFeedback(error.message, { error: true });
        button.disabled = false;
      }
    }));
  } catch (error) {
    if (panel?.isConnected) panel.textContent = error.message;
  }
}
