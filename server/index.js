// Servidor web de Gestión Peluquería
// - Guarda los datos en un archivo local (server/data/db.json) o en Turso (nube) si se configuran
//   las variables TURSO_DATABASE_URL y TURSO_AUTH_TOKEN.
// - Sirve la aplicación web desde client/dist-web o server/public.
import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { createClient } from '@libsql/client';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3001;
const TURSO_URL = process.env.TURSO_DATABASE_URL || '';
const TURSO_TOKEN = process.env.TURSO_AUTH_TOKEN || '';
const USE_TURSO = !!TURSO_URL;
const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
const dbFile = path.join(dataDir, 'db.json');

const STATE_KEYS = [
  'seq', 'settings', 'clients', 'products', 'services', 'sales', 'payments', 'expenses',
  'appointments', 'log', 'categories', 'suppliers', 'purchases', 'promotions', 'points',
];

let data = { state: {}, users: [], rev: 0, userSeq: 0 };
let turso = null;
const sessions = new Map(); // token -> userId

function publicUser(u) {
  return { id: u.id, name: u.name, username: u.username, role: u.role };
}
const publicUsers = () => data.users.map(publicUser);

function hashPassword(password, salt) {
  return crypto.scryptSync(String(password), salt, 64).toString('hex');
}
function setPassword(user, password) {
  user.salt = crypto.randomBytes(16).toString('hex');
  user.hash = hashPassword(password, user.salt);
}
function verifyPassword(user, password) {
  const a = Buffer.from(hashPassword(password, user.salt), 'hex');
  const b = Buffer.from(user.hash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function saveData() {
  const raw = JSON.stringify(data);
  if (USE_TURSO) {
    await turso.execute({
      sql: "INSERT INTO kv (k, v) VALUES ('db', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v",
      args: [raw],
    });
    return;
  }
  fs.mkdirSync(dataDir, { recursive: true });
  const tmp = dbFile + '.tmp';
  fs.writeFileSync(tmp, raw);
  fs.renameSync(tmp, dbFile);
}

async function loadData() {
  if (USE_TURSO) {
    turso = createClient({ url: TURSO_URL, authToken: TURSO_TOKEN });
    await turso.execute('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT NOT NULL)');
    const rs = await turso.execute({ sql: "SELECT v FROM kv WHERE k = 'db'", args: [] });
    const row = rs.rows && rs.rows[0];
    if (row && row.v) data = JSON.parse(String(row.v));
  } else if (fs.existsSync(dbFile)) {
    data = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  }

  data.state = data.state && typeof data.state === 'object' ? data.state : {};
  data.users = Array.isArray(data.users) ? data.users : [];
  data.rev = Number(data.rev) || 0;
  data.userSeq = Number(data.userSeq) || 0;

  // Administrador inicial: usuario admin / contraseña 232323
  if (data.users.length === 0) {
    const admin = { id: ++data.userSeq, name: 'Administrador', username: 'admin', role: 'admin' };
    setPassword(admin, '232323');
    data.users.push(admin);
    await saveData();
  }
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '60mb' }));

const asyncRoute = (fn) => (req, res) => Promise.resolve(fn(req, res)).catch((err) => {
  console.error(err);
  if (!res.headersSent) res.status(500).json({ error: 'Error interno del servidor.' });
});

function auth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  const userId = token ? sessions.get(token) : null;
  const user = userId ? data.users.find((u) => u.id === userId) : null;
  if (!user) return res.status(401).json({ error: 'Sesión vencida. Iniciá sesión nuevamente.' });
  req.user = user;
  req.token = token;
  next();
}

function adminOnly(req, res, next) {
  if (req.user.role !== 'admin') return res.status(403).json({ error: 'Solo el administrador puede hacer esto.' });
  next();
}

app.get('/api/health', (req, res) => {
  res.json({ ok: true, storage: USE_TURSO ? 'turso' : 'local', rev: data.rev });
});

// ---------- Autenticación ----------
app.post('/api/auth/login', asyncRoute(async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const user = data.users.find((u) => u.username === username);
  if (!user || !verifyPassword(user, password)) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' });
  }
  const token = crypto.randomBytes(32).toString('hex');
  sessions.set(token, user.id);
  res.json({ token, user: publicUser(user) });
}));

app.get('/api/auth/me', auth, (req, res) => {
  res.json({ user: publicUser(req.user) });
});

app.post('/api/auth/logout', auth, (req, res) => {
  sessions.delete(req.token);
  res.json({ ok: true });
});

// ---------- Datos de la aplicación ----------
app.get('/api/state', auth, (req, res) => {
  res.json({ state: { ...data.state, users: publicUsers() }, rev: data.rev });
});

app.put('/api/state', auth, asyncRoute(async (req, res) => {
  const incoming = req.body?.state;
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) {
    return res.status(400).json({ error: 'Datos inválidos.' });
  }
  const clean = {};
  for (const key of STATE_KEYS) {
    if (incoming[key] !== undefined) clean[key] = incoming[key];
  }
  const prevState = data.state;
  const prevRev = data.rev;
  data.state = clean;
  data.rev = prevRev + 1;
  try {
    await saveData();
  } catch (e) {
    data.state = prevState;
    data.rev = prevRev;
    throw e;
  }
  res.json({ ok: true, rev: data.rev });
}));

// ---------- Usuarios (solo administrador) ----------
app.post('/api/users', auth, adminOnly, asyncRoute(async (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const role = req.body?.role === 'admin' ? 'admin' : 'caja';
  const name = String(req.body?.name || '').trim() || username;
  if (!username || !password) return res.status(400).json({ error: 'Completá usuario y contraseña.' });
  if (data.users.some((u) => u.username === username)) {
    return res.status(400).json({ error: 'Ese nombre de usuario ya existe.' });
  }
  const user = { id: ++data.userSeq, name, username, role };
  setPassword(user, password);
  data.users.push(user);
  await saveData();
  res.json({ user: publicUser(user), users: publicUsers() });
}));

app.put('/api/users/:id/password', auth, adminOnly, asyncRoute(async (req, res) => {
  const user = data.users.find((u) => u.id === Number(req.params.id));
  const password = String(req.body?.password || '');
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
  if (!password) return res.status(400).json({ error: 'Ingresá la nueva contraseña.' });
  setPassword(user, password);
  await saveData();
  res.json({ ok: true, users: publicUsers() });
}));

app.delete('/api/users/:id', auth, adminOnly, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const user = data.users.find((u) => u.id === id);
  if (!user) return res.status(404).json({ error: 'Usuario no encontrado.' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'No podés eliminar tu propio usuario.' });
  const admins = data.users.filter((u) => u.role === 'admin');
  if (user.role === 'admin' && admins.length <= 1) {
    return res.status(400).json({ error: 'Debe quedar al menos un administrador.' });
  }
  data.users = data.users.filter((u) => u.id !== id);
  for (const [token, userId] of sessions) {
    if (userId === id) sessions.delete(token);
  }
  await saveData();
  res.json({ ok: true, users: publicUsers() });
}));

app.use('/api', (req, res) => res.status(404).json({ error: 'No encontrado.' }));

// ---------- Aplicación web (archivos estáticos) ----------
const candidates = [
  process.env.CLIENT_DIST,
  path.join(__dirname, 'public'),
  path.join(__dirname, '..', 'public'),
  path.join(__dirname, '..', 'client', 'dist-web'),
].filter(Boolean);
const clientDist = candidates.find((p) => fs.existsSync(path.join(p, 'index.html')));

if (clientDist) {
  app.use(express.static(clientDist, { index: false }));
  app.use((req, res) => {
    res.sendFile(path.join(clientDist, 'index.html'));
  });
} else {
  app.use((req, res) => {
    res.status(503).type('text/plain; charset=utf-8').send(
      'La aplicación web todavía no está compilada. Ejecutá "npm run build:web" dentro de la carpeta client.'
    );
  });
}

loadData()
  .then(() => {
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Servidor web en http://localhost:${PORT} (almacenamiento: ${USE_TURSO ? 'Turso' : 'archivo local'})`);
    });
  })
  .catch((err) => {
    console.error('No se pudo iniciar el servidor:', err);
    process.exit(1);
  });
