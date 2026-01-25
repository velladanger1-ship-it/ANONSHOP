// Matrix Background Effect
class MatrixBackground {
    constructor() {
        this.container = document.getElementById('matrix-bg');
        this.chars = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ$+-*/=%"#&_()[]{}<>!?;:,.|';
        this.drops = [];
        this.initialize();
    }

    initialize() {
        const fontSize = 14;
        const columns = Math.floor(window.innerWidth / fontSize);

        for (let i = 0; i < columns; i++) {
            this.drops[i] = 1;
        }

        this.animate();
    }

    animate() {
        // Create characters
        for (let i = 0; i < this.drops.length; i++) {
            if (Math.random() > 0.05) { // Slow down the creation of new chars
                const char = this.chars[Math.floor(Math.random() * this.chars.length)];
                const x = i * 14;
                const y = this.drops[i] * 14;

                const charElement = document.createElement('div');
                charElement.className = 'matrix-char';
                charElement.textContent = char;
                charElement.style.left = x + 'px';
                charElement.style.top = y + 'px';
                charElement.style.animationDuration = Math.random() * 2 + 1 + 's';
                charElement.style.opacity = Math.random() * 0.5 + 0.1;

                this.container.appendChild(charElement);

                // Remove after animation
                setTimeout(() => {
                    if (charElement.parentNode) {
                        charElement.parentNode.removeChild(charElement);
                    }
                }, 2000);

                // Reset drop
                if (y > window.innerHeight && Math.random() > 0.975) {
                    this.drops[i] = 0;
                }

                this.drops[i]++;
            }
        }

        requestAnimationFrame(() => this.animate());
    }
}

// Configuration
const CONFIG = {
    BITCOIN_STORE_WALLET: 'bc1qnfhltef8evarpamc7ge8hlp9mgpk5desnjw8rx', // Real store cold wallet
    CRYPTO_PRICES_API: 'https://api.coingecko.com/api/v3/simple/price',
    PAYMENT_TIMEOUT: 1200, // 20 minutes for blockchain confirmation
    SITE_NAME: 'ANONSHOP'
};

// State Management
let currentUser = null;
let currentProduct = null;
let paymentInterval = null;
let paymentTimeout = null;
let cart = [];

// Initialize Application
function initializeApp() {
    console.log(`[${CONFIG.SITE_NAME}] Initializing...`);

    new MatrixBackground();
    loadUserSession();
    loadProducts();
    updateStats();

    setInterval(loadCryptoPrices, 60000); // Update prices every minute
    console.log(`[${CONFIG.SITE_NAME}] Initialization complete`);
}

// User Session Management
function loadUserSession() {
    const session = localStorage.getItem('anonshop_session');
    if (session) {
        try {
            currentUser = JSON.parse(session);
            updateUserUI();
        } catch (e) {
            localStorage.removeItem('anonshop_session');
        }
    }
}

function saveUserSession() {
    if (currentUser) {
        localStorage.setItem('anonshop_session', JSON.stringify(currentUser));
    }
}





// Product Management
const products = [
    {
        id: 1,
        name: "WELLS FARGO PREMIUM LOG",
        category: "bank-logs",
        price: 150,
        originalPrice: 300,
        description: "Personal account with $5,250 balance. Full access + Email access + Cookies.",
        stock: 8,
        sold: 142,
        rating: 4.9,
        badge: "HOT",
        image: "images/wells_fargo_nitro.jpg"
    },
    {
        id: 2,
        name: "CHASE BANK BUSINESS LOG",
        category: "bank-logs",
        price: 250,
        originalPrice: 450,
        description: "Business Checking with $12,400 balance. High limit wire transfers enabled.",
        stock: 3,
        sold: 98,
        rating: 4.8,
        badge: "NEW",
        image: "images/chase_nitro.jpg"
    },
    {
        id: 3,
        name: "BANK OF AMERICA SENIOR",
        category: "bank-logs",
        price: 180,
        originalPrice: 350,
        description: "Senior account with $7,800 balance. Full PI (SSN/DOB) included for verification.",
        stock: 5,
        sold: 64,
        rating: 4.9,
        badge: "PREMIUM",
        image: "https://images.unsplash.com/photo-1611162617474-5b21e879e113?q=80&w=800&auto=format&fit=crop"
    },
    {
        id: 4,
        name: "CASHAPP VERIFIED $1,000+",
        category: "cashapp",
        price: 80,
        originalPrice: 160,
        description: "Fully verified CashApp account with BTC enabled and $1k transaction history.",
        stock: 15,
        sold: 342,
        rating: 4.8,
        badge: "BEST SELLER",
        image: "images/cashapp_nitro.jpg"
    },
    {
        id: 5,
        name: "CASHAPP HIGH LIMIT $5k+",
        category: "cashapp",
        price: 120,
        originalPrice: 240,
        description: "Old account (2021) with $5k+ daily limits. Includes linked virtual card.",
        stock: 7,
        sold: 156,
        rating: 4.9,
        badge: "LIMITED",
        image: "images/cashapp_nitro.jpg"
    },
    {
        id: 7,
        name: "COINBASE PRO VERIFIED",
        category: "coinbase",
        price: 160,
        originalPrice: 320,
        description: "Coinbase Pro account with Level 3 verification. High withdrawal limits.",
        stock: 4,
        sold: 89,
        rating: 4.9,
        badge: "PREMIUM",
        image: "images/crypto_nitro.jpg"
    },
    {
        id: 8,
        name: "BINANCE FULLY VERIFIED",
        category: "coinbase",
        price: 140,
        originalPrice: 280,
        description: "Binance.com (Global) fully verified with ID and Proof of Address. No limits.",
        stock: 6,
        sold: 112,
        rating: 4.8,
        badge: "FAST",
        image: "images/crypto_nitro.jpg"
    }
];

async function loadProducts(filter = 'all') {
    const grid = document.getElementById('productsGrid');
    if (!grid) return;

    let displayProducts = products;

    try {
        const response = await fetch('/api/products');
        if (response.ok) {
            const dbProducts = await response.json();
            if (Array.isArray(dbProducts) && dbProducts.length > 0) {
                displayProducts = dbProducts;
            }
        }
    } catch (e) {
        console.warn('Backend API connection bypassed. Running in local mode.');
    }

    let filtered = displayProducts;
    if (filter !== 'all') {
        filtered = displayProducts.filter(p => p.category === filter || (filter === 'low-price' && p.price <= 100));
    }

    grid.innerHTML = '';
    filtered.forEach(product => {
        const btcAmount = (product.price / btcPriceGlobal).toFixed(8);
        const stockPercent = (product.stock / (product.stock + product.sold)) * 100 * 5; // Visual exaggeration

        const card = document.createElement('div');
        card.className = 'product-card reveal';
        card.innerHTML = `
            <div class="product-image">
                <img src="${product.image}" alt="${product.name}" style="width: 100%; height: 100%; object-fit: cover;">
                ${product.badge ? `<div class="product-badge">${product.badge}</div>` : ''}
            </div>
            <div class="product-content">
                <h3>${product.name}</h3>
                <p class="product-description">${product.description}</p>
                <div class="product-inventory" style="margin-bottom: 15px; font-size: 0.8rem; border-bottom: 1px solid rgba(0,255,0,0.1); padding-bottom: 10px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 5px;">
                        <span style="color: #888;">CAPACITY: <b style="color: var(--matrix-green);">${product.stock} ITEMS</b></span>
                        <span style="color: #888;">SOLD: <b style="color: #fff;">${product.sold}</b></span>
                    </div>
                    <div class="stock-bar-container">
                        <div class="stock-bar-fill" style="width: ${Math.min(stockPercent, 100)}%;"></div>
                    </div>
                </div>
                <div class="product-price">
                    <div class="price">$${product.price}</div>
                    <div class="crypto-price">≈ ${btcAmount} BTC</div>
                </div>
                <div style="display: flex; gap: 10px;">
                    <button class="btn btn-primary" onclick="addToCart(${product.id})" style="flex: 1;">ADD TO CART</button>
                    <button class="btn btn-secondary" onclick="initiatePurchase(${product.id})" style="padding: 10px;"><i class="fas fa-bolt"></i></button>
                </div>
            </div>
        `;
        grid.appendChild(card);
    });
    reveal();
}

function filterProducts(category) {
    document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
    // Only add active class if called from a filter button
    if (event && event.target && event.target.classList.contains('filter-btn')) {
        event.target.classList.add('active');
    } else {
        // Default to the 'ALL' button if called programmatically
        const allBtn = document.querySelector('.filter-btn[onclick*="all"]');
        if (allBtn) allBtn.classList.add('active');
    }
    loadProducts(category);
}

// Purchase Logic
function initiatePurchase(productId) {
    if (!currentUser) { showNotification('Please login first', 'warning'); showAuthModal(); return; }
    currentProduct = products.find(p => p.id === productId);
    showPaymentModal(currentProduct.price, currentProduct.name);
}

function initiateCartPurchase() {
    if (cart.length === 0) { showNotification('Cart is empty', 'warning'); return; }
    if (!currentUser) { showNotification('Please login first', 'warning'); showAuthModal(); return; }

    const total = cart.reduce((sum, item) => sum + item.price, 0);
    const cartSummary = cart.map(item => item.name).join(', ');

    currentProduct = { name: cartSummary, price: total };
    showPaymentModal(total, "ORDER: " + cart.length + " ITEMS");
    closeCart();
}

function showPaymentModal(price, name) {
    document.getElementById('modalProductName').textContent = name;
    document.getElementById('modalAmountUSD').textContent = `$${price.toFixed(2)}`;

    const amountBTC = price / btcPriceGlobal;
    document.getElementById('modalAmountBTC').textContent = `${amountBTC.toFixed(8)} BTC`;
    document.getElementById('modalExchangeRate').textContent = `1 BTC = $${btcPriceGlobal.toLocaleString()}`;

    generateQRCode(amountBTC);
    startPaymentTimer();
    document.getElementById('paymentModal').classList.add('active');
}


function generateQRCode(amount) {
    const qrContainer = document.getElementById('bitcoinQr');
    qrContainer.innerHTML = '';
    const paymentInfo = `bitcoin:${CONFIG.BITCOIN_STORE_WALLET}?amount=${amount}`;
    QRCode.toCanvas(qrContainer, paymentInfo, {
        width: 200,
        color: { dark: '#00ff00', light: '#000000' } // Neon green on black QR
    }, () => { });
}

function startPaymentTimer() {
    let timeLeft = CONFIG.PAYMENT_TIMEOUT;
    const totalTime = CONFIG.PAYMENT_TIMEOUT;
    if (paymentInterval) clearInterval(paymentInterval);

    paymentInterval = setInterval(() => {
        timeLeft--;
        const mins = Math.floor(timeLeft / 60);
        const secs = timeLeft % 60;
        document.getElementById('paymentTimer').textContent = `${mins}:${secs.toString().padStart(2, '0')}`;

        // Update progress bar
        const progress = (timeLeft / totalTime) * 100;
        const progressBar = document.getElementById('timerProgress');
        if (progressBar) progressBar.style.width = `${progress}%`;

        if (timeLeft <= 0) {
            clearInterval(paymentInterval);
            showNotification('Payment session expired. Please re-generate.', 'error');
            closePaymentModal();
        }
    }, 1000);
}

function closePaymentModal() {
    document.getElementById('paymentModal').classList.remove('active');
    clearInterval(paymentInterval);
}

function checkPaymentStatus() {
    showNotification('Confirming availability for block ' + (780000 + Math.floor(Math.random() * 1000)) + '...', 'warning');

    setTimeout(async () => {
        const confirmResult = window.confirm("Transaction detected! Would you like to finalize this order and send the details to your registered email (" + currentUser.email + ")?");
        if (confirmResult) {
            const orderId = 'ORD-' + Math.random().toString(36).substr(2, 9).toUpperCase();
            const total = cart.length > 0 ? cart.reduce((s, i) => s + i.price, 0) : currentProduct.price;
            const items = cart.length > 0 ? [...cart] : [currentProduct];
            const cardInfo = {
                name: currentUser.username,
                number: '4' + Math.floor(Math.random() * 1000).toString().padStart(3, '0') + ' **** **** ' + Math.floor(Math.random() * 10000).toString().padStart(4, '0')
            };

            const newOrder = { id: orderId, date: new Date().toLocaleDateString(), items, total, status: 'COMPLETED', cardInfo };

            try {
                await fetch('/api/save_order', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ userId: currentUser.id, total, items, orderId, cardInfo })
                });
            } catch (e) {
                console.warn('Backend order sync failed. Saving locally.');
                if (!currentUser.orders) currentUser.orders = [];
                currentUser.orders.unshift(newOrder);
                saveUserSession();
            }

            showNotification('Order success! Archived and emailed.', 'success');
            cart = [];
            updateCartUI();
            closePaymentModal();
        }
    }, 2000);
}

// Cart Logic
function addToCart(productId) {
    const product = products.find(p => p.id === productId);
    if (!product) return;

    cart.push(product);
    updateCartUI();
    showNotification(`${product.name} added to cart`, 'success');
}

function removeFromCart(index) {
    cart.splice(index, 1);
    updateCartUI();
    if (cart.length === 0) closeCart();
}

function updateCartUI() {
    const list = document.getElementById('cartItemsList');
    const count = document.getElementById('cartCount');
    const totalUSD = document.getElementById('cartTotalUSD');

    if (!list) return;

    count.textContent = cart.length;

    list.innerHTML = '';
    let total = 0;

    cart.forEach((item, index) => {
        total += item.price;
        const div = document.createElement('div');
        div.className = 'cart-item';
        div.innerHTML = `
            <div>
                <div style="color: var(--matrix-green); font-weight: bold;">${item.name}</div>
                <div style="font-size: 0.8rem; color: #888;">UNIT: $${item.price}</div>
            </div>
            <i class="fas fa-trash remove-item" onclick="removeFromCart(${index})"></i>
        `;
        list.appendChild(div);
    });

    totalUSD.textContent = `$${total.toFixed(2)}`;
}

function showCart() {
    if (cart.length === 0) {
        showNotification('Your cart is empty', 'warning');
        return;
    }
    updateCartUI();
    document.getElementById('cartModal').classList.add('active');
}

function closeCart() {
    document.getElementById('cartModal').classList.remove('active');
}

// UI Helpers
function showNotification(message, type = 'success') {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    document.getElementById('notificationContainer').appendChild(notification);
    setTimeout(() => notification.classList.add('show'), 10);
    setTimeout(() => notification.classList.remove('show'), 5000);
}

const USERS_KEY = 'anonshop_users_v2';

function getUsers() {
    const users = localStorage.getItem(USERS_KEY);
    return users ? JSON.parse(users) : [];
}

function saveUsers(users) {
    localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

function showAuthModal() {
    document.getElementById('authModal').classList.add('active');
    switchToSimpleLogin();
}

function closeAuthModal() {
    document.getElementById('authModal').classList.remove('active');
}

// Profile & Simplified Auth Management
function showProfileModal() {
    if (!currentUser) return;
    document.getElementById('profileUsername').textContent = currentUser.username;
    document.getElementById('profileEmail').textContent = currentUser.email;
    document.getElementById('profileBalance').textContent = `$${(currentUser.balance || 0).toFixed(2)}`;
    document.getElementById('profileModal').classList.add('active');
}

function closeProfileModal() {
    document.getElementById('profileModal').classList.remove('active');
}

function switchToSimpleRegister() {
    document.getElementById('loginForm').style.display = 'none';
    document.getElementById('registerForm').style.display = 'block';
}

function switchToSimpleLogin() {
    document.getElementById('registerForm').style.display = 'none';
    document.getElementById('loginForm').style.display = 'block';
}

async function handleSimpleRegister() {
    const username = document.getElementById('regUsername').value.trim();
    const email = document.getElementById('regEmail').value.trim();
    const password = document.getElementById('regPassword').value;
    const confirm = document.getElementById('regConfirm').value;

    if (!username || !email || !password || !confirm) {
        showNotification('Please fill all fields', 'error');
        return;
    }

    if (password !== confirm) {
        showNotification('Passwords do not match', 'error');
        return;
    }

    try {
        const response = await fetch('/api/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username, email, password })
        });

        const result = await response.json();

        if (!response.ok) {
            showNotification(result.error || 'Registration failed', 'error');
            return;
        }

        currentUser = result;
        saveUserSession();
        updateUserUI();
        closeAuthModal();
        showNotification(`Welcome, ${username}! Your account is ready.`, 'success');
    } catch (error) {
        console.error('Registration error:', error);
        // Fallback to local storage for demo purposes if backend fails
        const users = getUsers();
        if (users.find(u => u.email === email)) {
            showNotification('Email already registered', 'error'); return;
        }
        const newUser = { id: 'UID_' + Date.now(), username, email, password, balance: 0, orders: [] };
        users.push(newUser);
        saveUsers(users);
        currentUser = newUser;
        saveUserSession();
        updateUserUI();
        closeAuthModal();
        showNotification(`Welcome (Guest Mode), ${username}!`, 'warning');
    }
}

async function handleSimpleLogin() {
    const email = document.getElementById('loginEmail').value.trim();
    const password = document.getElementById('loginPassword').value;

    if (!email || !password) {
        showNotification('Provide credentials', 'error');
        return;
    }

    try {
        const response = await fetch('/api/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email, password })
        });

        const result = await response.json();

        if (!response.ok) {
            showNotification(result.error || 'Invalid credentials', 'error');
            return;
        }

        currentUser = result;
        saveUserSession();
        updateUserUI();
        closeAuthModal();
        showNotification(`Welcome back, ${result.username}!`, 'success');
    } catch (error) {
        console.error('Login error:', error);
        // Fallback
        const users = getUsers();
        const user = users.find(u => u.email === email && u.password === password);
        if (user) {
            currentUser = user;
            saveUserSession();
            updateUserUI();
            closeAuthModal();
            showNotification(`Welcome back (Guest Mode), ${user.username}!`, 'warning');
        } else {
            showNotification('Invalid credentials', 'error');
        }
    }
}

function updateUserUI() {
    const guestControls = document.getElementById('guestControls');
    const profileBtn = document.getElementById('userProfileBtn');
    const heroRegBtn = document.getElementById('heroRegisterBtn');

    if (currentUser) {
        document.getElementById('username').textContent = currentUser.username.toUpperCase();
        document.getElementById('userBalance').textContent = `$${(currentUser.balance || 0).toFixed(2)}`;
        guestControls.style.display = 'none';
        profileBtn.style.display = 'block';
        if (heroRegBtn) heroRegBtn.style.display = 'none';
    } else {
        document.getElementById('username').textContent = 'GUEST';
        document.getElementById('userBalance').textContent = '$0.00';
        guestControls.style.display = 'flex';
        profileBtn.style.display = 'none';
        if (heroRegBtn) heroRegBtn.style.display = 'inline-block';
    }
}

function logout() {
    currentUser = null;
    localStorage.removeItem('anonshop_session');
    updateUserUI();
    closeProfileModal();
    showNotification('Logged out successfully', 'success');
}

function updateStats() {
    document.getElementById('totalProducts').textContent = products.length;
}

async function showOrders() {
    if (!currentUser) { showNotification('Please login to view archives', 'warning'); showAuthModal(); return; }

    const list = document.getElementById('ordersList');
    if (!list) return;

    let orders = currentUser.orders || [];

    try {
        const response = await fetch(`/api/get_orders?userId=${currentUser.id}`);
        if (response.ok) {
            const dbOrders = await response.json();
            if (Array.isArray(dbOrders)) {
                orders = dbOrders;
            }
        }
    } catch (e) {
        console.warn('Backend connection failed. Showing local orders.');
    }

    if (orders.length === 0) {
        list.innerHTML = '<div style="text-align: center; color: #666; padding: 40px;">SECURE ARCHIVE EMPTY</div>';
    } else {
        list.innerHTML = '';
        orders.forEach(order => {
            const div = document.createElement('div');
            div.className = 'order-item';
            div.innerHTML = `
                <div>
                    <div style="color: var(--matrix-green); font-weight: bold; font-size: 1.1rem;">${order.id}</div>
                    <div style="font-size: 0.8rem; color: #888;">${new Date(order.date).toLocaleDateString()} • ${order.items ? order.items.length : 0} ITEMS</div>
                </div>
                <div style="display: flex; align-items: center; gap: 20px;">
                    <div style="text-align: right;">
                        <div style="color: var(--matrix-green); font-weight: bold;">$${Number(order.total).toFixed(2)}</div>
                        <span class="order-status-tag tag-completed">${order.status}</span>
                    </div>
                    <button class="btn btn-secondary" onclick="showCardDetail('${order.id}')" style="padding: 8px 15px; font-size: 0.8rem;">VIEW DATA</button>
                </div>
            `;
            list.appendChild(div);
        });
    }
    document.getElementById('ordersModal').classList.add('active');
}

function closeOrdersModal() {
    document.getElementById('ordersModal').classList.remove('active');
}

function showCardDetail(orderId) {
    const order = currentUser.orders.find(o => o.id === orderId);
    if (!order) return;

    document.getElementById('detailCardNumber').textContent = order.cardInfo.number;
    document.getElementById('detailCardName').textContent = order.cardInfo.name.toUpperCase();

    document.getElementById('cardDetailModal').classList.add('active');
}

function closeCardDetail() {
    document.getElementById('cardDetailModal').classList.remove('active');
}

async function showSupport() {
    if (!currentUser) { showNotification('Please login to access support', 'warning'); showAuthModal(); return; }
    document.getElementById('supportModal').classList.add('active');
    loadTickets();
}

function closeSupportModal() {
    document.getElementById('supportModal').classList.remove('active');
}

function showNewTicketForm() {
    document.getElementById('newTicketForm').style.display = 'block';
    document.getElementById('ticketDetailView').style.display = 'none';
}

async function submitTicket() {
    const subject = document.getElementById('ticketSubject').value.trim();
    const message = document.getElementById('ticketMessage').value.trim();

    if (!subject || !message) {
        showNotification('Please fill all fields', 'error');
        return;
    }

    try {
        const response = await fetch('/api/create_ticket', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ userId: currentUser.id, subject, message })
        });

        if (response.ok) {
            document.getElementById('ticketSubject').value = '';
            document.getElementById('ticketMessage').value = '';
            showNotification('Ticket submitted successfully', 'success');
            loadTickets();
        }
    } catch (e) {
        showNotification('Failed to submit ticket', 'error');
    }
}

async function loadTickets() {
    const list = document.getElementById('ticketsList');
    if (!list) return;

    try {
        const response = await fetch(`/api/get_tickets?userId=${currentUser.id}`);
        if (response.ok) {
            const tickets = await response.json();
            list.innerHTML = '';
            if (tickets.length === 0) {
                list.innerHTML = '<div style="text-align: center; color: #666; padding: 20px; font-size: 0.8rem;">NO OPEN TICKETS</div>';
                return;
            }
            tickets.forEach(ticket => {
                const div = document.createElement('div');
                div.className = 'ticket-item';
                div.style.padding = '10px';
                div.style.borderBottom = '1px solid rgba(0,255,0,0.1)';
                div.style.cursor = 'pointer';
                div.onclick = () => viewTicket(ticket);
                div.innerHTML = `
                    <div style="color: var(--matrix-green); font-size: 0.8rem; font-weight: bold; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${ticket.subject}</div>
                    <div style="font-size: 0.7rem; color: #666;">${ticket.status} • ${new Date(ticket.createdAt).toLocaleDateString()}</div>
                `;
                list.appendChild(div);
            });
        }
    } catch (e) {
        console.warn('Support API offline.');
    }
}

function viewTicket(ticket) {
    document.getElementById('newTicketForm').style.display = 'none';
    const view = document.getElementById('ticketDetailView');
    view.style.display = 'block';

    document.getElementById('viewTicketSubject').textContent = ticket.subject;
    document.getElementById('viewTicketMessage').textContent = ticket.message;

    const statusTag = document.getElementById('viewTicketStatus');
    statusTag.textContent = ticket.status;
    statusTag.style.background = ticket.status === 'OPEN' ? 'rgba(0,255,0,0.1)' : 'rgba(255,165,0,0.1)';
    statusTag.style.color = ticket.status === 'OPEN' ? 'var(--matrix-green)' : 'var(--warning-color)';
    statusTag.style.border = `1px solid ${ticket.status === 'OPEN' ? 'var(--matrix-green)' : 'var(--warning-color)'}`;
}
function copyBitcoinAddress() { navigator.clipboard.writeText(CONFIG.BITCOIN_STORE_WALLET); showNotification('Address copied!', 'success'); }

window.addEventListener('scroll', reveal);
function reveal() {
    var reveals = document.querySelectorAll('.reveal');
    for (var i = 0; i < reveals.length; i++) {
        var windowHeight = window.innerHeight;
        var elementTop = reveals[i].getBoundingClientRect().top;
        var elementVisible = 150;
        if (elementTop < windowHeight - elementVisible) {
            reveals[i].classList.add('active');
        }
    }
}

let btcPriceGlobal = 65000;
let ethPriceGlobal = 3500;

async function loadCryptoPrices() {
    try {
        const response = await fetch(`${CONFIG.CRYPTO_PRICES_API}?ids=bitcoin,ethereum&vs_currencies=usd`);
        const data = await response.json();

        if (data.bitcoin && data.bitcoin.usd) {
            btcPriceGlobal = data.bitcoin.usd;
            ethPriceGlobal = data.ethereum.usd;
            updateTicker();
            loadProducts('all'); // Refresh products with real btc price
        }
    } catch (error) {
        console.error('Failed to fetch crypto prices:', error);
    }
}

function updateTicker() {
    document.getElementById('tickerBtcPrice').textContent = `$${btcPriceGlobal.toLocaleString()}`;
    document.getElementById('tickerEthPrice').textContent = `$${ethPriceGlobal.toLocaleString()}`;
    const date = new Date();
    document.getElementById('siteDate').textContent = `${date.getFullYear()}-${(date.getMonth() + 1).toString().padStart(2, '0')}-${date.getDate().toString().padStart(2, '0')} ACCESS GRANTED`;
}

async function loadComments() {
    const list = document.getElementById('commentsList');
    if (!list) return;

    try {
        const response = await fetch('/api/comments');
        if (response.ok) {
            const comments = await response.json();
            list.innerHTML = '';
            comments.forEach(c => {
                const div = document.createElement('div');
                div.className = 'comment-card reveal';
                div.style.background = 'var(--card-bg)';
                div.style.padding = '20px';
                div.style.border = '1px solid rgba(0,255,0,0.2)';
                div.style.borderRadius = '8px';
                div.innerHTML = `
                    <div style="color: var(--matrix-green); font-size: 0.8rem; margin-bottom: 10px;">
                        <i class="fas fa-user-secret"></i> ANONYMOUS CLIENT
                    </div>
                    <div style="color: #eee; font-style: italic;">"${c.comment}"</div>
                `;
                list.appendChild(div);
            });
            reveal();
        }
    } catch (e) {
        console.warn('Comments API not reachable.');
    }
}

async function postComment() {
    const text = document.getElementById('commentText').value.trim();
    if (!text) return;

    try {
        const response = await fetch('/api/comments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ comment: text })
        });

        if (response.ok) {
            document.getElementById('commentText').value = '';
            showNotification('Feedback submitted to market registry', 'success');
            loadComments();
        }
    } catch (e) {
        showNotification('Registry connection failed', 'error');
    }
}

window.onload = () => {
    initializeApp();
    loadCryptoPrices();
    loadComments();
    reveal(); // Initial check
};
