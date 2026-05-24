/**
 * VELTRON AI - Backend Server
 * ----------------------------------------------------------------------------
 * Express + Socket.io backend powering the VELTRON AI voice-controlled
 * social-media creator suite.
 *
 * Features
 *   - REST API for users, projects, plans, voice command logs
 *   - Socket.io broadcast channel for real-time voice command responses
 *   - NowPayments.io integration for USDC/BTC crypto subscription payments
 *   - MongoDB persistence (with graceful in-memory fallback if mongo is down)
 *   - Webhook endpoint for NowPayments IPN with HMAC signature verification
 */

require('dotenv').config();

const path = require('path');
const http = require('http');
const crypto = require('crypto');

const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const mongoose = require('mongoose');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Server: SocketServer } = require('socket.io');

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const PORT = process.env.PORT || 3000;
const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/veltron';
const JWT_SECRET = process.env.JWT_SECRET || 'veltron_dev_secret_change_me';
const NOWPAYMENTS_API_KEY = process.env.NOWPAYMENTS_API_KEY || '';
const NOWPAYMENTS_IPN_SECRET = process.env.NOWPAYMENTS_IPN_SECRET || '';
const NOWPAYMENTS_PUBLIC_URL = process.env.NOWPAYMENTS_PUBLIC_URL || `http://localhost:${PORT}`;

// Subscription plans (USD). Annual price = monthly * 10 (2 months free).
const PLANS = {
  free:    { name: 'Free',    monthly: 0,   annual: 0,    features: ['10 voice commands/day', '720p export', 'Watermark'] },
  creator: { name: 'Creator', monthly: 19,  annual: 190,  features: ['Unlimited voice commands', '1080p export', 'No watermark', '5 scheduled posts/week'] },
  pro:     { name: 'Pro',     monthly: 49,  annual: 490,  features: ['Everything in Creator', '4K export', 'Unlimited scheduling', 'AI caption + hashtag engine', 'Priority voice processing'] },
  studio:  { name: 'Studio',  monthly: 99,  annual: 990,  features: ['Everything in Pro', '8K export', 'Team seats (5)', 'Brand kits', 'Advanced analytics + A/B testing', 'Dedicated voice training'] },
};

// ---------------------------------------------------------------------------
// Express app + Socket.io
// ---------------------------------------------------------------------------

const app = express();
const server = http.createServer(app);
const io = new SocketServer(server, { cors: { origin: '*' } });

app.use(cors());
app.use(morgan('dev'));

// NowPayments needs the raw body for HMAC verification, mount BEFORE json()
app.use('/api/payments/webhook', express.raw({ type: '*/*' }));

app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true }));

// Serve static frontend
app.use(express.static(path.join(__dirname, 'public')));

// ---------------------------------------------------------------------------
// MongoDB
// ---------------------------------------------------------------------------

let mongoReady = false;
mongoose
  .connect(MONGODB_URI, { serverSelectionTimeoutMS: 4000 })
  .then(() => {
    mongoReady = true;
    console.log('[mongo] connected to', MONGODB_URI);
  })
  .catch((err) => {
    console.warn('[mongo] connection failed, running with in-memory fallback:', err.message);
  });

const UserSchema = new mongoose.Schema(
  {
    email:         { type: String, unique: true, sparse: true },
    passwordHash:  { type: String },
    walletAddress: { type: String, index: true },
    plan:          { type: String, enum: Object.keys(PLANS), default: 'free' },
    planExpiresAt: { type: Date, default: null },
    annual:        { type: Boolean, default: false },
    commandUsage:  { type: Number, default: 0 },
    createdAt:     { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const ProjectSchema = new mongoose.Schema(
  {
    userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    title:     { type: String, default: 'Untitled Project' },
    type:      { type: String, enum: ['video', 'audio', 'text', 'effects', 'mixed'], default: 'video' },
    timeline:  { type: Array,  default: [] }, // clips, effects, transitions
    settings:  { type: Object, default: {} },
    updatedAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const CommandLogSchema = new mongoose.Schema(
  {
    userId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    walletAddress: { type: String },
    command:   String,
    intent:    String,
    page:      String,
    success:   { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const PaymentSchema = new mongoose.Schema(
  {
    userId:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    walletAddress: String,
    plan:          String,
    annual:        Boolean,
    amountUsd:     Number,
    currency:      String, // 'usdc' or 'btc'
    paymentId:     { type: String, index: true }, // NowPayments id
    invoiceId:     String,
    status:        { type: String, default: 'waiting' },
    payAddress:    String,
    payAmount:     String,
    raw:           Object,
    createdAt:     { type: Date, default: Date.now },
  },
  { timestamps: true }
);

const User       = mongoose.model('User', UserSchema);
const Project    = mongoose.model('Project', ProjectSchema);
const CommandLog = mongoose.model('CommandLog', CommandLogSchema);
const Payment    = mongoose.model('Payment', PaymentSchema);

// ---------------------------------------------------------------------------
// In-memory fallback (when Mongo isn't available)
// ---------------------------------------------------------------------------

const memory = {
  users:    new Map(), // walletAddress -> user
  projects: [],
  commands: [],
  payments: new Map(),
};

async function findOrCreateUserByWallet(walletAddress) {
  if (!walletAddress) return null;
  if (mongoReady) {
    let user = await User.findOne({ walletAddress });
    if (!user) user = await User.create({ walletAddress });
    return user;
  }
  if (!memory.users.has(walletAddress)) {
    memory.users.set(walletAddress, {
      _id: 'mem_' + walletAddress.slice(0, 10),
      walletAddress,
      plan: 'free',
      planExpiresAt: null,
      annual: false,
      commandUsage: 0,
      createdAt: new Date(),
    });
  }
  return memory.users.get(walletAddress);
}

// ---------------------------------------------------------------------------
// Auth middleware (optional - wallet OR JWT)
// ---------------------------------------------------------------------------

function attachUser(req, _res, next) {
  const auth = req.headers.authorization || '';
  const wallet = req.headers['x-wallet-address'];
  if (auth.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(auth.slice(7), JWT_SECRET);
      req.userId = decoded.id;
    } catch (_) { /* ignore */ }
  }
  if (wallet) req.walletAddress = String(wallet);
  next();
}
app.use(attachUser);

// ---------------------------------------------------------------------------
// API: health + plans
// ---------------------------------------------------------------------------

app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'VELTRON AI',
    mongo: mongoReady ? 'connected' : 'fallback',
    nowpayments: NOWPAYMENTS_API_KEY && !/your_.*_here/i.test(NOWPAYMENTS_API_KEY) ? 'configured' : 'mock-mode',
    time: new Date().toISOString(),
  });
});

app.get('/api/plans', (_req, res) => res.json({ plans: PLANS }));

// ---------------------------------------------------------------------------
// API: user + wallet
// ---------------------------------------------------------------------------

app.post('/api/wallet/connect', async (req, res) => {
  const { walletAddress } = req.body || {};
  if (!walletAddress || walletAddress.length < 6) {
    return res.status(400).json({ error: 'walletAddress required' });
  }
  const user = await findOrCreateUserByWallet(walletAddress);
  res.json({ user });
});

app.get('/api/me', async (req, res) => {
  const wallet = req.walletAddress;
  if (!wallet) return res.json({ user: null });
  const user = await findOrCreateUserByWallet(wallet);
  res.json({ user });
});

// ---------------------------------------------------------------------------
// API: projects
// ---------------------------------------------------------------------------

app.get('/api/projects', async (req, res) => {
  if (mongoReady && req.walletAddress) {
    const user = await findOrCreateUserByWallet(req.walletAddress);
    const projects = await Project.find({ userId: user._id }).sort({ updatedAt: -1 }).limit(50);
    return res.json({ projects });
  }
  res.json({ projects: memory.projects.slice(-50).reverse() });
});

app.post('/api/projects', async (req, res) => {
  const { title, type, timeline, settings } = req.body || {};
  const data = {
    title: title || 'Untitled Project',
    type:  type  || 'video',
    timeline: timeline || [],
    settings: settings || {},
    updatedAt: new Date(),
  };
  if (mongoReady && req.walletAddress) {
    const user = await findOrCreateUserByWallet(req.walletAddress);
    const project = await Project.create({ ...data, userId: user._id });
    return res.json({ project });
  }
  const project = { _id: 'mem_' + Date.now(), ...data };
  memory.projects.push(project);
  res.json({ project });
});

// ---------------------------------------------------------------------------
// API: voice command logging
// ---------------------------------------------------------------------------

app.post('/api/commands/log', async (req, res) => {
  const { command, intent, page, success } = req.body || {};
  const entry = {
    walletAddress: req.walletAddress || null,
    command, intent, page,
    success: success !== false,
    createdAt: new Date(),
  };

  if (mongoReady) {
    if (req.walletAddress) {
      const user = await findOrCreateUserByWallet(req.walletAddress);
      entry.userId = user._id;
      await User.updateOne({ _id: user._id }, { $inc: { commandUsage: 1 } });
    }
    await CommandLog.create(entry);
  } else {
    memory.commands.push(entry);
  }

  // Broadcast to dashboards (analytics live feed)
  io.emit('command:logged', entry);
  res.json({ ok: true });
});

app.get('/api/commands/recent', async (req, res) => {
  if (mongoReady) {
    const logs = await CommandLog.find({}).sort({ createdAt: -1 }).limit(50);
    return res.json({ logs });
  }
  res.json({ logs: memory.commands.slice(-50).reverse() });
});

// ---------------------------------------------------------------------------
// API: analytics (mock + real command stats)
// ---------------------------------------------------------------------------

app.get('/api/analytics/summary', async (req, res) => {
  let totalCommands = 0;
  let topIntents = [];
  if (mongoReady) {
    totalCommands = await CommandLog.countDocuments();
    const agg = await CommandLog.aggregate([
      { $group: { _id: '$intent', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 5 },
    ]);
    topIntents = agg.map((a) => ({ intent: a._id || 'unknown', count: a.count }));
  } else {
    totalCommands = memory.commands.length;
    const counts = {};
    memory.commands.forEach((c) => {
      const k = c.intent || 'unknown';
      counts[k] = (counts[k] || 0) + 1;
    });
    topIntents = Object.entries(counts)
      .map(([intent, count]) => ({ intent, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }

  res.json({
    totalCommands,
    topIntents,
    bestPostingTime: '6:00 PM - 9:00 PM (your audience timezone)',
    audience: {
      ageRange: '18-34',
      topRegions: ['United States', 'United Kingdom', 'Germany', 'Brazil'],
      gender: { male: 54, female: 44, other: 2 },
    },
    last7Days: Array.from({ length: 7 }).map((_, i) => ({
      day: ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][i],
      views: Math.floor(2000 + Math.random() * 8000),
      likes: Math.floor(200 + Math.random() * 1500),
      shares: Math.floor(20 + Math.random() * 300),
    })),
  });
});

// ---------------------------------------------------------------------------
// API: NowPayments crypto checkout
// ---------------------------------------------------------------------------

/**
 * Create a NowPayments invoice for the requested plan/currency.
 * Body: { planKey, annual, currency ('usdc'|'btc'), walletAddress }
 */
app.post('/api/payments/create', async (req, res) => {
  try {
    const { planKey, annual, currency, walletAddress } = req.body || {};
    const plan = PLANS[planKey];
    if (!plan || planKey === 'free') return res.status(400).json({ error: 'Invalid plan' });
    if (!walletAddress) return res.status(400).json({ error: 'walletAddress required to upgrade' });
    const cur = (currency || 'usdc').toLowerCase();
    if (!['usdc', 'btc'].includes(cur)) return res.status(400).json({ error: 'currency must be usdc or btc' });

    const amountUsd = annual ? plan.annual : plan.monthly;
    const orderId = `veltron_${planKey}_${annual ? 'yr' : 'mo'}_${Date.now()}`;

    // If no API key (or still placeholder), return a sandbox/mock response so the frontend still works
    const isPlaceholder = !NOWPAYMENTS_API_KEY || /your_.*_here/i.test(NOWPAYMENTS_API_KEY);
    if (isPlaceholder) {
      const mock = {
        id: 'mock_' + Date.now(),
        invoice_url: `${NOWPAYMENTS_PUBLIC_URL}/?mock_invoice=${orderId}`,
        order_id: orderId,
        price_amount: amountUsd,
        price_currency: 'usd',
        pay_currency: cur,
        pay_address: cur === 'btc' ? 'bc1qmockaddressformockpaymentonly0000' : '0xMockUSDCAddress0000000000000000000000000',
        pay_amount: cur === 'btc' ? (amountUsd / 65000).toFixed(8) : amountUsd.toFixed(2),
        mock: true,
      };
      const user = await findOrCreateUserByWallet(walletAddress);
      const payment = {
        userId: user?._id, walletAddress, plan: planKey, annual: !!annual,
        amountUsd, currency: cur, paymentId: mock.id, invoiceId: mock.id,
        status: 'waiting', payAddress: mock.pay_address, payAmount: mock.pay_amount,
        raw: mock, createdAt: new Date(),
      };
      if (mongoReady) await Payment.create(payment); else memory.payments.set(mock.id, payment);
      return res.json({ payment: mock, plan: planKey, annual: !!annual, amountUsd });
    }

    // Real NowPayments invoice
    const invoiceResp = await axios.post(
      'https://api.nowpayments.io/v1/invoice',
      {
        price_amount: amountUsd,
        price_currency: 'usd',
        pay_currency: cur,
        order_id: orderId,
        order_description: `VELTRON AI ${plan.name} (${annual ? 'annual' : 'monthly'})`,
        ipn_callback_url: `${NOWPAYMENTS_PUBLIC_URL}/api/payments/webhook`,
        success_url: `${NOWPAYMENTS_PUBLIC_URL}/?upgraded=1`,
        cancel_url: `${NOWPAYMENTS_PUBLIC_URL}/?cancelled=1`,
      },
      { headers: { 'x-api-key': NOWPAYMENTS_API_KEY, 'Content-Type': 'application/json' } }
    );

    const invoice = invoiceResp.data;
    const user = await findOrCreateUserByWallet(walletAddress);
    const payment = {
      userId: user?._id, walletAddress, plan: planKey, annual: !!annual,
      amountUsd, currency: cur,
      paymentId: invoice.id || invoice.payment_id || orderId,
      invoiceId: invoice.id || orderId,
      status: 'waiting',
      payAddress: invoice.pay_address || '',
      payAmount: invoice.pay_amount || '',
      raw: invoice, createdAt: new Date(),
    };
    if (mongoReady) await Payment.create(payment); else memory.payments.set(payment.paymentId, payment);

    res.json({ payment: invoice, plan: planKey, annual: !!annual, amountUsd });
  } catch (err) {
    console.error('[payments] create failed:', err.response?.data || err.message);
    res.status(500).json({ error: 'Payment creation failed', details: err.response?.data || err.message });
  }
});

/**
 * NowPayments IPN webhook. Body is raw (express.raw above) so we can verify HMAC.
 * Header: x-nowpayments-sig
 */
app.post('/api/payments/webhook', async (req, res) => {
  try {
    const raw = req.body instanceof Buffer ? req.body.toString('utf8') : JSON.stringify(req.body || {});
    const signature = req.header('x-nowpayments-sig') || '';

    if (NOWPAYMENTS_IPN_SECRET) {
      // NowPayments signs a JSON of payload sorted alphabetically by key
      let parsed; try { parsed = JSON.parse(raw); } catch { parsed = {}; }
      const sorted = JSON.stringify(parsed, Object.keys(parsed).sort());
      const expected = crypto
        .createHmac('sha512', NOWPAYMENTS_IPN_SECRET)
        .update(sorted)
        .digest('hex');
      if (expected !== signature) {
        console.warn('[payments] webhook signature mismatch');
        return res.status(401).json({ error: 'invalid signature' });
      }
    }

    const data = JSON.parse(raw);
    const paymentId = data.payment_id || data.id || data.order_id;
    const status = data.payment_status || data.status || 'waiting';

    let payment = null;
    if (mongoReady) {
      payment = await Payment.findOneAndUpdate(
        { paymentId: String(paymentId) },
        { status, raw: data },
        { new: true }
      );
    } else {
      payment = memory.payments.get(String(paymentId));
      if (payment) { payment.status = status; payment.raw = data; }
    }

    // On success, upgrade the user's plan
    if (payment && ['finished', 'confirmed', 'completed'].includes(status.toLowerCase())) {
      const expires = new Date();
      if (payment.annual) expires.setFullYear(expires.getFullYear() + 1);
      else expires.setMonth(expires.getMonth() + 1);

      if (mongoReady) {
        await User.updateOne(
          { _id: payment.userId },
          { plan: payment.plan, annual: payment.annual, planExpiresAt: expires }
        );
      } else if (payment.walletAddress) {
        const u = memory.users.get(payment.walletAddress);
        if (u) { u.plan = payment.plan; u.annual = payment.annual; u.planExpiresAt = expires; }
      }
      io.emit('payment:confirmed', { walletAddress: payment.walletAddress, plan: payment.plan });
    }

    res.json({ ok: true });
  } catch (err) {
    console.error('[payments] webhook error:', err.message);
    res.status(500).json({ error: 'webhook failure' });
  }
});

app.get('/api/payments/:id', async (req, res) => {
  const id = req.params.id;
  if (mongoReady) {
    const payment = await Payment.findOne({ paymentId: id });
    return res.json({ payment });
  }
  res.json({ payment: memory.payments.get(id) || null });
});

// ---------------------------------------------------------------------------
// Socket.io: real-time voice command bus
// ---------------------------------------------------------------------------

io.on('connection', (socket) => {
  console.log('[socket] client connected', socket.id);

  socket.on('voice:command', (payload) => {
    // Re-broadcast so all open editor tabs respond in sync
    io.emit('voice:response', {
      ...payload,
      processedAt: Date.now(),
    });
  });

  socket.on('disconnect', () => {
    console.log('[socket] client disconnected', socket.id);
  });
});

// ---------------------------------------------------------------------------
// Frontend route fallthrough (SPA-style for unknown HTML paths)
// ---------------------------------------------------------------------------

app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

server.listen(PORT, () => {
  console.log(`\nVELTRON AI server running at ${NOWPAYMENTS_PUBLIC_URL}`);
  console.log(`  -> Open http://localhost:${PORT}\n`);
});
