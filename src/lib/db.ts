import Database from "better-sqlite3";
import { sellarEntrada } from "./sello-bitacora.ts";
import { PRODUCTOS_ANTERIORES, PRODUCTOS_INICIALES } from "./catalogo-inicial.ts";
import fs from "node:fs";
import path from "node:path";

/**
 * Conexión SQLite compartida.
 *
 * En desarrollo Next.js recarga los módulos en caliente, así que la instancia
 * se guarda en `globalThis` para no abrir un descriptor nuevo en cada recarga.
 */

const DB_PATH = process.env.DATABASE_PATH
  ? path.resolve(process.cwd(), process.env.DATABASE_PATH)
  : path.resolve(process.cwd(), "data", "distrisel.db");

const SCHEMA = /* sql */ `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

-- ---------------------------------------------------------------- usuarios --
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  name          TEXT    NOT NULL,
  role          TEXT    NOT NULL CHECK (role IN ('customer','employee','admin')),
  company       TEXT,
  ruc           TEXT,
  phone         TEXT,
  job_title     TEXT,
  status        TEXT    NOT NULL DEFAULT 'active'
                CHECK (status IN ('active','pending','suspended')),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  last_login_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

-- ------------------------------------------------------------- empresas --
-- Varias cuentas de cliente pueden ser de la misma empresa: quienes hacen los
-- pedidos ven los de sus colegas y no piden dos veces lo mismo. La cuenta se
-- vincula desde administracion, nunca sola por el RUC: el RUC lo escribe quien
-- se registra, y bastaria con copiar el de otra empresa para ver sus pedidos.
CREATE TABLE IF NOT EXISTS empresas (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre     TEXT    NOT NULL,
  ruc        TEXT    UNIQUE,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Pedidos para unirse a una empresa. Se crean solos cuando el RUC de la cuenta
-- coincide con el de una empresa, pero no dan acceso a nada hasta que
-- administracion los aprueba: el RUC lo escribe quien se registra, y bastaria
-- con copiar el de otra empresa para ver sus pedidos. Un rechazo se guarda para
-- que no se pueda volver a pedir una y otra vez.
CREATE TABLE IF NOT EXISTS pedidos_empresa (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  empresa_id   INTEGER NOT NULL REFERENCES empresas(id) ON DELETE CASCADE,
  estado       TEXT    NOT NULL DEFAULT 'pendiente'
               CHECK (estado IN ('pendiente','aprobado','rechazado')),
  creado       TEXT    NOT NULL DEFAULT (datetime('now')),
  resuelto     TEXT,
  resuelto_por INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_pedidos_empresa_user ON pedidos_empresa(user_id);

-- --------------------------------------------------- preferencias cliente --
CREATE TABLE IF NOT EXISTS preferences (
  user_id            INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  default_product_id INTEGER REFERENCES products(id) ON DELETE SET NULL,
  delivery_address   TEXT,
  city               TEXT,
  contact_person     TEXT,
  contact_phone      TEXT,
  sector             TEXT,
  notify_email       INTEGER NOT NULL DEFAULT 1,
  notify_price       INTEGER NOT NULL DEFAULT 1,
  notify_marketing   INTEGER NOT NULL DEFAULT 0,
  theme              TEXT    NOT NULL DEFAULT 'system'
                     CHECK (theme IN ('system','light','dark')),
  updated_at         TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- --------------------------------------------------------------- productos --
CREATE TABLE IF NOT EXISTS products (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  slug            TEXT    NOT NULL UNIQUE,
  name            TEXT    NOT NULL,
  tagline         TEXT    NOT NULL DEFAULT '',
  category        TEXT    NOT NULL DEFAULT 'Combustible',
  summary         TEXT    NOT NULL DEFAULT '',
  characteristics TEXT    NOT NULL DEFAULT '',
  uses            TEXT    NOT NULL DEFAULT '',
  specs           TEXT    NOT NULL DEFAULT '[]',  -- JSON: [{label,value}]
  sectors         TEXT    NOT NULL DEFAULT '[]',  -- JSON: string[]
  unit            TEXT    NOT NULL DEFAULT 'galón',
  price_ref       REAL,
  min_order       INTEGER NOT NULL DEFAULT 0,
  accent          TEXT    NOT NULL DEFAULT 'brand',
  active          INTEGER NOT NULL DEFAULT 1,
  sort_order      INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------- pedidos / cotizaciones --
CREATE TABLE IF NOT EXISTS orders (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  code             TEXT    NOT NULL UNIQUE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id       INTEGER NOT NULL REFERENCES products(id),
  quantity         REAL    NOT NULL,
  unit             TEXT    NOT NULL DEFAULT 'galón',
  delivery_address TEXT    NOT NULL DEFAULT '',
  delivery_date    TEXT,
  notes            TEXT    NOT NULL DEFAULT '',
  status           TEXT    NOT NULL DEFAULT 'pendiente'
                   CHECK (status IN ('pendiente','cotizado','confirmado','despachado','entregado','cancelado')),
  quoted_total     REAL,
  unit_price       REAL,    -- precio por unidad; el total es cantidad × precio
  channel          TEXT    NOT NULL DEFAULT 'web'
                   CHECK (channel IN ('web','telefono','correo','visita','whatsapp')),
  created_by       INTEGER REFERENCES users(id) ON DELETE SET NULL, -- NULL: la registró el propio cliente
  assigned_to      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at       TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at       TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);

-- ------------------------------------------------------ tickets de soporte --
CREATE TABLE IF NOT EXISTS tickets (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code        TEXT    NOT NULL UNIQUE,
  user_id     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  guest_name  TEXT,
  guest_email TEXT,
  subject     TEXT    NOT NULL,
  category    TEXT    NOT NULL DEFAULT 'General',
  priority    TEXT    NOT NULL DEFAULT 'media'
              CHECK (priority IN ('baja','media','alta','urgente')),
  status      TEXT    NOT NULL DEFAULT 'abierto'
              CHECK (status IN ('abierto','en_progreso','esperando_cliente','resuelto','cerrado')),
  source      TEXT    NOT NULL DEFAULT 'web'
              CHECK (source IN ('web','chatbot','email','telefono')),
  assigned_to INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  closed_at   TEXT
);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_user ON tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_tickets_assigned ON tickets(assigned_to);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  ticket_id   INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  author_name TEXT    NOT NULL,
  author_role TEXT    NOT NULL,
  body        TEXT    NOT NULL,
  internal    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_tmsg_ticket ON ticket_messages(ticket_id);

-- --------------------------------------------------- preguntas frecuentes --
CREATE TABLE IF NOT EXISTS faqs (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  question   TEXT    NOT NULL,
  answer     TEXT    NOT NULL,
  category   TEXT    NOT NULL DEFAULT 'General',
  sort_order INTEGER NOT NULL DEFAULT 0,
  active     INTEGER NOT NULL DEFAULT 1
);

-- ------------------------------------------------ conversaciones chatbot --
CREATE TABLE IF NOT EXISTS chat_conversations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  public_id  TEXT    NOT NULL UNIQUE,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  escalated  INTEGER NOT NULL DEFAULT 0,
  ticket_id  INTEGER REFERENCES tickets(id) ON DELETE SET NULL,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  conversation_id INTEGER NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role            TEXT    NOT NULL CHECK (role IN ('user','assistant')),
  content         TEXT    NOT NULL,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_chatmsg_conv ON chat_messages(conversation_id);

-- ------------------------------------------------ mensajes de contacto web --
CREATE TABLE IF NOT EXISTS contact_messages (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  name       TEXT    NOT NULL,
  email      TEXT    NOT NULL,
  phone      TEXT,
  company    TEXT,
  message    TEXT    NOT NULL,
  handled    INTEGER NOT NULL DEFAULT 0,
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- ------------------------------------------------ ajustes de la plataforma --
CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- ----------------------------------------------- imágenes del sitio --
-- Viven en la base y no en el disco por dos razones: de la carpeta public solo
-- se publica lo que había al compilar, así que una foto subida después no se
-- vería; y aquí viajan con el volumen de datos, de modo que sobreviven a un
-- despliegue igual que los pedidos. La clave es la del hueco que sustituye
-- (src/lib/imagenes.ts): la del equipo, sector-industrial, producto-7... La
-- tabla conserva el nombre de cuando solo guardaba los equipos de la portada.
-- La etiqueta solo se ve en administración; la descripción es el texto
-- alternativo que leen los lectores de pantalla.
CREATE TABLE IF NOT EXISTS equipment_photos (
  key         TEXT    PRIMARY KEY,
  mime        TEXT    NOT NULL DEFAULT 'image/jpeg',
  bytes       BLOB    NOT NULL,
  updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_by  TEXT    NOT NULL DEFAULT 'sistema',
  etiqueta    TEXT,
  descripcion TEXT
);

-- --------------------------------------------------- segundo factor (TOTP) --
-- Códigos de un solo uso por tiempo, los que muestra Google Authenticator. El
-- secreto se guarda cifrado (ver src/lib/totp.ts): en claro, quien se llevara
-- este archivo podría generar códigos válidos y el segundo factor no serviría.
-- "confirmado_en" nulo significa enrolamiento a medias —se generó el secreto
-- pero nadie demostró aún que la aplicación lo leyó bien—, y esas filas no
-- exigen código al entrar, para no dejar a nadie fuera de su propia cuenta.
CREATE TABLE IF NOT EXISTS user_totp (
  user_id         INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  secreto         TEXT    NOT NULL,
  confirmado_en   TEXT,
  ultimo_paso     INTEGER NOT NULL DEFAULT 0,  -- impide reusar un código dentro de sus 30 s
  fallos          INTEGER NOT NULL DEFAULT 0,
  bloqueado_hasta TEXT,
  creado_en       TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Códigos de respaldo para quien pierde el teléfono. Se guardan con el mismo
-- hash que las contraseñas y se marcan al usarlos: valen una sola vez.
CREATE TABLE IF NOT EXISTS totp_recuperacion (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  hash     TEXT    NOT NULL,
  usado_en TEXT
);
CREATE INDEX IF NOT EXISTS idx_respaldo_usuario ON totp_recuperacion(user_id);

-- Llaves de acceso (passkeys): la otra forma de segundo factor, sin codigos.
-- Se guarda la clave publica; la privada nunca sale del telefono o del equipo.
-- El contador lo sube el autenticador en cada uso: si llega uno menor que el
-- guardado, alguien copio la llave, y se rechaza.
CREATE TABLE IF NOT EXISTS llaves_acceso (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  credencial    TEXT    NOT NULL UNIQUE,
  clave_publica BLOB    NOT NULL,
  contador      INTEGER NOT NULL DEFAULT 0,
  transportes   TEXT    NOT NULL DEFAULT '[]',
  nombre        TEXT    NOT NULL,
  creada        TEXT    NOT NULL DEFAULT (datetime('now')),
  usada         TEXT
);
CREATE INDEX IF NOT EXISTS idx_llaves_usuario ON llaves_acceso(user_id);

-- El reto de cada ceremonia de llave de acceso, uno por persona y de un solo
-- uso: se borra al leerlo, y caduca a los cinco minutos aunque nadie lo use.
CREATE TABLE IF NOT EXISTS retos_llave (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  reto    TEXT    NOT NULL,
  tipo    TEXT    NOT NULL CHECK (tipo IN ('registro','ingreso')),
  expira  TEXT    NOT NULL
);

-- ------------------------------------------------- intentos de ingreso -----
-- Fallos al escribir la contraseña, para cerrar la puerta a quien prueba a
-- ciegas. La clave es el correo tal como se escribió —exista o no la cuenta—,
-- o la dirección de red con el prefijo «ip:». Ir por el texto del correo y no
-- por la cuenta es lo que evita que el bloqueo delate qué correos están dados
-- de alta: uno inventado se bloquea igual que uno real.
CREATE TABLE IF NOT EXISTS intentos_ingreso (
  clave           TEXT    PRIMARY KEY,
  fallos          INTEGER NOT NULL DEFAULT 0,
  ultimo_fallo    TEXT,
  bloqueado_hasta TEXT
);

-- ------------------------------------------------------ registro auditoría --
CREATE TABLE IF NOT EXISTS audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_name TEXT    NOT NULL DEFAULT 'sistema',
  action     TEXT    NOT NULL,
  entity     TEXT    NOT NULL,
  entity_id  TEXT,
  detail     TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_log(created_at DESC);

-- --------------------------------------------------------------- analítica --
-- Analítica propia, sin servicios de terceros y sin cookies: la visita se
-- agrupa con un identificador que vive en el sessionStorage de la pestaña y
-- muere con ella. No se guarda la IP, ni el user-agent completo, ni la URL de
-- procedencia: del referente solo se conserva el dominio, que es lo que hace
-- falta para saber de dónde llega la gente.
CREATE TABLE IF NOT EXISTS page_views (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  view_id       TEXT    NOT NULL UNIQUE,  -- lo genera el navegador; hace la escritura idempotente
  visit_id      TEXT    NOT NULL,         -- agrupa las páginas de una misma visita
  path          TEXT    NOT NULL,
  source        TEXT    NOT NULL DEFAULT 'directo'
                CHECK (source IN ('directo','busqueda','redes','referencia','campana')),
  referrer_host TEXT,
  device        TEXT    NOT NULL DEFAULT 'escritorio'
                CHECK (device IN ('escritorio','movil','tableta')),
  user_id       INTEGER REFERENCES users(id) ON DELETE SET NULL,
  duration_ms   INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_views_created ON page_views(created_at);
CREATE INDEX IF NOT EXISTS idx_views_visit ON page_views(visit_id);
CREATE INDEX IF NOT EXISTS idx_views_path ON page_views(path);

-- --------------------------------------------- proteccion de datos (LOPDP) --
-- Constancia de cada consentimiento: para que, como pide el articulo 8, se
-- pueda demostrar que fue especifico e informado (con que version de la
-- politica) y que se puede retirar. Una fila por cada vez que se da o se retira.
CREATE TABLE IF NOT EXISTS consentimientos (
  id        INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  correo    TEXT,
  finalidad TEXT    NOT NULL
            CHECK (finalidad IN ('cuenta','contacto','asistente_ia','comunicaciones','cotizacion')),
  otorgado  INTEGER NOT NULL,
  version   TEXT    NOT NULL,
  creado    TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_consentimientos_user ON consentimientos(user_id);

-- Solicitudes de los titulares (articulos 13 a 19). Cada una vence a los quince
-- dias. El correo se guarda aparte porque la cuenta puede quedar anonimizada y
-- hay que poder demostrar que la solicitud se atendio.
CREATE TABLE IF NOT EXISTS solicitudes_derechos (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  correo       TEXT    NOT NULL,
  tipo         TEXT    NOT NULL
               CHECK (tipo IN ('acceso','rectificacion','eliminacion','oposicion','portabilidad','suspension')),
  detalle      TEXT    NOT NULL DEFAULT '',
  estado       TEXT    NOT NULL DEFAULT 'pendiente'
               CHECK (estado IN ('pendiente','atendida','rechazada')),
  creada       TEXT    NOT NULL DEFAULT (datetime('now')),
  vence        TEXT    NOT NULL,
  respuesta    TEXT,
  resuelta     TEXT,
  resuelta_por INTEGER REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_derechos_estado ON solicitudes_derechos(estado);

-- ------------------------------------------------------------ integraciones --
-- Bandeja de salida hacia sistemas externos (clientes, facturacion). Cada cosa
-- que hay que enviar se anota aqui primero y se envia despues: si el sistema
-- externo no esta configurado o falla, nada se pierde y se reintenta. Una venta
-- se factura una sola vez: el indice unico lo garantiza aunque dos personas
-- cambien el estado a la vez.
CREATE TABLE IF NOT EXISTS integracion_eventos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo        TEXT    NOT NULL CHECK (tipo IN ('cliente.enviar','venta.facturar')),
  referencia  TEXT    NOT NULL,
  carga       TEXT    NOT NULL,
  estado      TEXT    NOT NULL DEFAULT 'pendiente'
              CHECK (estado IN ('pendiente','enviado','error')),
  intentos    INTEGER NOT NULL DEFAULT 0,
  ultimo_error TEXT,
  id_externo  TEXT,
  creado      TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizado TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_integracion_estado ON integracion_eventos(estado);
CREATE UNIQUE INDEX IF NOT EXISTS idx_integracion_venta_unica
  ON integracion_eventos(referencia) WHERE tipo = 'venta.facturar';

-- Que registro es cada cliente en cada sistema externo, por su RUC o cedula.
-- Es lo que evita duplicarlo alli: la segunda vez que se manda se actualiza
-- ese registro en lugar de crear otro. La clave es la identificacion y no la
-- cuenta porque dos colegas de la misma empresa son un solo cliente que facturar.
CREATE TABLE IF NOT EXISTS clientes_enlazados (
  sistema        TEXT NOT NULL,
  identificacion TEXT NOT NULL,
  id_externo     TEXT NOT NULL,
  actualizado    TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (sistema, identificacion)
);

-- Avisos firmados ya recibidos, para no aceptar dos veces el mismo. La firma
-- incluye la hora, asi que un aviso capturado solo serviria cinco minutos; esto
-- cierra tambien esos cinco minutos. Se borran pasado un dia.
CREATE TABLE IF NOT EXISTS avisos_recibidos (
  firma    TEXT PRIMARY KEY,
  recibido TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Clientes recibidos de un sistema externo. No tocan las cuentas por su cuenta:
-- quedan aqui para que administracion los revise y los relacione con una
-- empresa, igual que no se vincula a nadie solo por el RUC que escribio.
CREATE TABLE IF NOT EXISTS clientes_externos (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  origen         TEXT    NOT NULL,
  identificacion TEXT    NOT NULL,
  razon_social   TEXT    NOT NULL,
  correo         TEXT,
  telefono       TEXT,
  datos          TEXT    NOT NULL DEFAULT '{}',
  recibido       TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (origen, identificacion)
);

-- ------------------------------------------------------------ contadores --
-- El ultimo numero dado a cada serie de codigos (SC, TK, COT) por anio. Contar
-- filas no sirve en cuanto se borra alguna: el siguiente codigo repetiria uno
-- que ya existe y la insercion fallaria por el indice unico.
CREATE TABLE IF NOT EXISTS contadores (
  serie  TEXT    NOT NULL,
  anio   INTEGER NOT NULL,
  ultimo INTEGER NOT NULL,
  PRIMARY KEY (serie, anio)
);

-- ----------------------------------------------------------- cotizaciones --
-- Una fila por cotizacion: lo que se pidio y en que punto esta. Las ofertas son
-- versiones aparte e inmutables; la conversacion, mensajes aparte. Un visitante
-- sin cuenta tiene una cotizacion sin user_id y la ve por un enlace privado.
CREATE TABLE IF NOT EXISTS cotizaciones (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  code                TEXT    NOT NULL UNIQUE,
  user_id             INTEGER REFERENCES users(id) ON DELETE SET NULL,
  -- Cuenta que pidio quedarse con la cotizacion desde una sesion verificada del
  -- enlace, a la espera de que Distrisel apruebe la cuenta.
  vinculo_pendiente   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  contacto_nombre     TEXT    NOT NULL,
  contacto_correo     TEXT    NOT NULL,
  contacto_telefono   TEXT,
  contacto_empresa    TEXT,
  contacto_ruc        TEXT,
  canal_preferido     TEXT,
  product_id          INTEGER NOT NULL REFERENCES products(id),
  cantidad            REAL    NOT NULL,
  unidad              TEXT    NOT NULL,
  direccion_entrega   TEXT    NOT NULL,
  fecha_deseada       TEXT,
  contacto_sitio      TEXT,
  instrucciones       TEXT    NOT NULL DEFAULT '',
  origen              TEXT    NOT NULL CHECK (origen IN ('publico','cuenta','personal')),
  estado              TEXT    NOT NULL DEFAULT 'recibida'
                      CHECK (estado IN ('recibida','en_revision','preparando','cotizada',
                        'cambios_solicitados','revisada','aceptada_registro','aceptada_aprobacion',
                        'aceptada','rechazada','vencida','reabierta','cerrada','convertida')),
  version_actual      INTEGER,
  asignada_a          INTEGER REFERENCES users(id) ON DELETE SET NULL,
  -- Si Distrisel debe una respuesta, hasta cuando. Pasado ese momento la
  -- cotizacion es critica, y mientras haya una deuda no se borra.
  respuesta_debida_el TEXT,
  escalada_el         TEXT,
  -- Desde cuando se puede borrar si nada la protege. Lo fija el vencimiento.
  borrar_desde        TEXT,
  pedido_id           INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  motivo_cierre       TEXT,
  creada              TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizada         TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_user ON cotizaciones(user_id);
CREATE INDEX IF NOT EXISTS idx_cotizaciones_estado ON cotizaciones(estado);

-- Cada oferta emitida. No se modifican: una oferta nueva es una version nueva,
-- y la anterior queda como historia con la marca de reemplazada.
CREATE TABLE IF NOT EXISTS cotizacion_versiones (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  cotizacion_id       INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
  numero              INTEGER NOT NULL,
  product_id          INTEGER NOT NULL REFERENCES products(id),
  cantidad            REAL    NOT NULL,
  unidad              TEXT    NOT NULL,
  precio_unitario     REAL    NOT NULL,
  subtotal            REAL    NOT NULL,
  cargo_entrega       REAL    NOT NULL DEFAULT 0,
  impuesto_porcentaje REAL    NOT NULL DEFAULT 0,
  impuestos           REAL    NOT NULL DEFAULT 0,
  total               REAL    NOT NULL,
  condiciones_pago    TEXT    NOT NULL DEFAULT '',
  condiciones_entrega TEXT    NOT NULL DEFAULT '',
  otras_condiciones   TEXT    NOT NULL DEFAULT '',
  emitida_el          TEXT    NOT NULL DEFAULT (datetime('now')),
  vence_el            TEXT    NOT NULL,
  emitida_por         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  motivo              TEXT    NOT NULL DEFAULT '',
  reemplazada_el      TEXT,
  UNIQUE (cotizacion_id, numero)
);

-- La negociacion: pedidos de cambio, respuestas, notas de llamada. Un pedido de
-- cambio sigue abierto mientras resuelto_el este vacio.
CREATE TABLE IF NOT EXISTS cotizacion_mensajes (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  cotizacion_id INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
  autor_tipo    TEXT    NOT NULL CHECK (autor_tipo IN ('visitante','cliente','personal','sistema')),
  autor_id      INTEGER REFERENCES users(id) ON DELETE SET NULL,
  autor_nombre  TEXT    NOT NULL,
  tipo          TEXT    NOT NULL,
  cuerpo        TEXT    NOT NULL,
  cambios       TEXT,
  version       INTEGER,
  resuelto_el   TEXT,
  resuelto_por  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  resolucion    TEXT,
  creado        TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cot_mensajes ON cotizacion_mensajes(cotizacion_id);

-- Una aceptacion por version: el indice unico es lo que hace que dos clics o
-- un reintento no dejen dos aceptaciones. Aceptar no crea ningun pedido.
CREATE TABLE IF NOT EXISTS aceptaciones (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  cotizacion_id     INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
  version           INTEGER NOT NULL,
  tipo              TEXT    NOT NULL CHECK (tipo IN ('registro','aprobacion','aprobada')),
  por               TEXT    NOT NULL CHECK (por IN ('visitante','cliente','personal')),
  user_id           INTEGER REFERENCES users(id) ON DELETE SET NULL,
  enlace_id         INTEGER,
  canal             TEXT,
  nota              TEXT    NOT NULL DEFAULT '',
  -- Si el precio vencio antes de crear el pedido, alguien de Distrisel tiene que
  -- confirmar que se mantiene: no se respeta un precio vencido sin decirlo.
  revalidada_hasta  TEXT,
  revalidada_por    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  creada            TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (cotizacion_id, version)
);

-- Retenciones extraordinarias: impiden el borrado, nunca alargan un precio.
CREATE TABLE IF NOT EXISTS retenciones (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  cotizacion_id  INTEGER NOT NULL REFERENCES cotizaciones(id) ON DELETE CASCADE,
  motivo         TEXT    NOT NULL,
  responsable_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  creada_por     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  inicio         TEXT    NOT NULL DEFAULT (datetime('now')),
  revisar_el     TEXT    NOT NULL,
  estado         TEXT    NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa','liberada')),
  resolucion     TEXT,
  liberada_el    TEXT,
  liberada_por   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  avisada_el     TEXT
);
CREATE INDEX IF NOT EXISTS idx_retenciones_cot ON retenciones(cotizacion_id);

-- Enlaces privados: de cotizacion o de seguimiento, nunca los dos. Del token
-- solo se guarda su huella; del codigo, una firma con la clave del servidor.
CREATE TABLE IF NOT EXISTS enlaces_privados (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  tipo           TEXT    NOT NULL CHECK (tipo IN ('cotizacion','seguimiento')),
  cotizacion_id  INTEGER REFERENCES cotizaciones(id) ON DELETE CASCADE,
  pedido_id      INTEGER REFERENCES orders(id) ON DELETE CASCADE,
  token_hash     TEXT    NOT NULL UNIQUE,
  pin_hash       TEXT,
  creado         TEXT    NOT NULL DEFAULT (datetime('now')),
  creado_por     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  vence_el       TEXT,
  revocado_el    TEXT,
  revocado_por   INTEGER REFERENCES users(id) ON DELETE SET NULL,
  ultimo_uso     TEXT,
  CHECK ((tipo = 'cotizacion' AND cotizacion_id IS NOT NULL AND pedido_id IS NULL)
      OR (tipo = 'seguimiento' AND pedido_id IS NOT NULL AND cotizacion_id IS NULL))
);
CREATE INDEX IF NOT EXISTS idx_enlaces_cot ON enlaces_privados(cotizacion_id);
CREATE INDEX IF NOT EXISTS idx_enlaces_pedido ON enlaces_privados(pedido_id);

-- Codigos de un solo uso para abrir un enlace privado, enviados por SMS o
-- WhatsApp al telefono del enlace. Se guarda la firma, no el codigo; vence a
-- los pocos minutos, vale una vez, y al pedir otro se anula el anterior.
CREATE TABLE IF NOT EXISTS retos_verificacion (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  enlace_id   INTEGER NOT NULL REFERENCES enlaces_privados(id) ON DELETE CASCADE,
  codigo_hash TEXT,
  canal       TEXT    NOT NULL CHECK (canal IN ('sms','whatsapp')),
  creado      TEXT    NOT NULL DEFAULT (datetime('now')),
  vence_el    TEXT    NOT NULL,
  intentos    INTEGER NOT NULL DEFAULT 0,
  usado_el    TEXT,
  anulado_el  TEXT
);
CREATE INDEX IF NOT EXISTS idx_retos_enlace ON retos_verificacion(enlace_id);

-- ------------------------------------------------- historial de un pedido --
CREATE TABLE IF NOT EXISTS pedido_eventos (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  pedido_id   INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  anterior    TEXT,
  nueva       TEXT    NOT NULL,
  actor_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  actor_nombre TEXT   NOT NULL,
  motivo      TEXT    NOT NULL DEFAULT '',
  correccion  INTEGER NOT NULL DEFAULT 0,
  -- Notas internas (vehiculo, chofer): nunca salen por el seguimiento.
  interno     TEXT    NOT NULL DEFAULT '',
  creado      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_pedido_eventos ON pedido_eventos(pedido_id);

-- -------------------------------------------------- respuestas predefinidas --
-- Textos que el equipo reutiliza en los tickets. Los huecos {nombre}, {empresa},
-- {codigo} y {ejecutivo} se rellenan al usarlos. usos cuenta cuantas veces se
-- eligieron, para ordenar la lista por lo que de verdad sirve.
CREATE TABLE IF NOT EXISTS respuestas_predefinidas (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  titulo      TEXT    NOT NULL,
  cuerpo      TEXT    NOT NULL,
  creada_por  INTEGER REFERENCES users(id) ON DELETE SET NULL,
  usos        INTEGER NOT NULL DEFAULT 0,
  creada      TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizada TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- --------------------------------------------------------- notificaciones --
CREATE TABLE IF NOT EXISTS notificaciones (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  evento     TEXT    NOT NULL,
  titulo     TEXT    NOT NULL,
  cuerpo     TEXT    NOT NULL DEFAULT '',
  enlace     TEXT,
  leida_el   TEXT,
  creada     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notificaciones_user ON notificaciones(user_id, leida_el);

-- Correos por enviar. La clave evita mandar dos veces el mismo aviso; el cuerpo
-- va cifrado si lleva un enlace privado, y se vacia al enviarlo.
CREATE TABLE IF NOT EXISTS correos_salientes (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  clave             TEXT    NOT NULL UNIQUE,
  destinatario      TEXT    NOT NULL,
  asunto            TEXT    NOT NULL,
  cuerpo            TEXT    NOT NULL,
  cifrado           INTEGER NOT NULL DEFAULT 0,
  evento            TEXT    NOT NULL,
  estado            TEXT    NOT NULL DEFAULT 'pendiente'
                    CHECK (estado IN ('pendiente','enviando','enviado','error')),
  intentos          INTEGER NOT NULL DEFAULT 0,
  ultimo_error      TEXT,
  siguiente_intento TEXT    NOT NULL DEFAULT (datetime('now')),
  enviado_el        TEXT,
  creado            TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_correos_estado ON correos_salientes(estado);

-- El estado del sistema (src/lib/estado). Una fila por servicio con lo ultimo
-- que se sabe de el: lo anota cada llamada de verdad, sin llamadas de prueba.
CREATE TABLE IF NOT EXISTS servicios_estado (
  servicio        TEXT    PRIMARY KEY,
  estado          TEXT    NOT NULL DEFAULT 'desactivado',
  desde           TEXT    NOT NULL DEFAULT (datetime('now')),
  detalle         TEXT,
  ultimo_exito    TEXT,
  ultimo_fallo    TEXT,
  fallos_seguidos INTEGER NOT NULL DEFAULT 0,
  ultimo_error    TEXT,
  incidente_id    INTEGER,
  ultimo_aviso    TEXT,
  comprobado      TEXT
);

-- Cada vez que un servicio empeora se abre un incidente; se cierra al volver.
CREATE TABLE IF NOT EXISTS incidentes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  servicio    TEXT    NOT NULL,
  nombre      TEXT    NOT NULL,
  estado      TEXT    NOT NULL,
  inicio      TEXT    NOT NULL DEFAULT (datetime('now')),
  fin         TEXT,
  detalle     TEXT,
  avisado     INTEGER NOT NULL DEFAULT 0,
  avisado_fin INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_incidentes_servicio ON incidentes(servicio, fin);

-- A quien se avisa de las caidas y las recuperaciones, y de que.
CREATE TABLE IF NOT EXISTS alertas_destinatarios (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre         TEXT    NOT NULL,
  correo         TEXT,
  telefono       TEXT,
  por_correo     INTEGER NOT NULL DEFAULT 1,
  por_whatsapp   INTEGER NOT NULL DEFAULT 0,
  caidas         INTEGER NOT NULL DEFAULT 1,
  degradados     INTEGER NOT NULL DEFAULT 0,
  recuperaciones INTEGER NOT NULL DEFAULT 1,
  activo         INTEGER NOT NULL DEFAULT 1,
  creado         TEXT    NOT NULL DEFAULT (datetime('now'))
);

-- Los avisos por enviar y enviados. La clave (tipo, incidente, canal,
-- destinatario) es unica: repetir la pasada no repite el aviso.
CREATE TABLE IF NOT EXISTS alertas_envios (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  clave           TEXT    NOT NULL UNIQUE,
  destinatario_id INTEGER NOT NULL REFERENCES alertas_destinatarios(id) ON DELETE CASCADE,
  incidente_id    INTEGER,
  canal           TEXT    NOT NULL CHECK (canal IN ('correo','whatsapp')),
  aviso           TEXT    NOT NULL,
  servicio        TEXT    NOT NULL,
  detalle         TEXT,
  estado          TEXT    NOT NULL DEFAULT 'pendiente'
                  CHECK (estado IN ('pendiente','enviando','enviado','error')),
  intentos        INTEGER NOT NULL DEFAULT 0,
  error           TEXT,
  siguiente       TEXT    NOT NULL DEFAULT (datetime('now')),
  enviado         TEXT,
  creado          TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizado     TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_alertas_envios_estado ON alertas_envios(estado, siguiente);
CREATE INDEX IF NOT EXISTS idx_alertas_envios_destinatario ON alertas_envios(destinatario_id, creado);

-- Cada numero de WhatsApp que escribio es un contacto, uno solo: el telefono es
-- unico. No es una cuenta; lo une a una (user_id) una persona del equipo. Si
-- pidio la baja (baja_el), no se le escribe por WhatsApp.
CREATE TABLE IF NOT EXISTS whatsapp_contactos (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  telefono        TEXT    NOT NULL UNIQUE,
  nombre_perfil   TEXT,
  user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
  baja_el         TEXT,
  ultimo_entrante TEXT,
  creado          TEXT    NOT NULL DEFAULT (datetime('now')),
  actualizado     TEXT    NOT NULL DEFAULT (datetime('now'))
);
`;

/**
 * `CREATE TABLE IF NOT EXISTS` no toca una tabla que ya existe, así que las
 * columnas añadidas después de la primera versión hay que agregarlas aparte
 * para que una base ya creada siga sirviendo sin borrarla y volver a sembrarla.
 */
const COLUMNAS_AÑADIDAS: { tabla: string; columna: string; definicion: string }[] = [
  { tabla: "orders", columna: "unit_price", definicion: "REAL" },
  { tabla: "orders", columna: "channel", definicion: "TEXT NOT NULL DEFAULT 'web'" },
  { tabla: "orders", columna: "created_by", definicion: "INTEGER REFERENCES users(id) ON DELETE SET NULL" },
  // Marca el momento del último cambio de contraseña. Los vales de sesión
  // firmados antes dejan de valer, que es lo que hace que cambiar la contraseña
  // expulse de verdad a quien se la hubiera llevado.
  { tabla: "users", columna: "password_changed_at", definicion: "TEXT" },
  // La puso administración al restablecerla: hay que elegir una propia al
  // entrar, para que quien la restableció no se quede sabiéndola.
  { tabla: "users", columna: "debe_cambiar_contrasena", definicion: "INTEGER NOT NULL DEFAULT 0" },
  // Hasta cuándo se puede trabajar sin haber activado el segundo factor. Se
  // fija en el primer ingreso, no al crear la cuenta: lo que se quiere es dar
  // margen a quien empieza, no a una cuenta que nadie ha usado todavía.
  { tabla: "users", columna: "segundo_factor_plazo_hasta", definicion: "TEXT" },
  // Desde cuándo valen los equipos recordados («no volver a pedirlo en este
  // equipo»). Se mueve al quitar o reiniciar un método del segundo factor: si
  // alguien lo quita porque se lo robaron, el equipo del ladrón deja de saltarse
  // el código. Cambiar la contraseña hace lo mismo con password_changed_at.
  { tabla: "users", columna: "dispositivos_desde", definicion: "TEXT" },
  // Si quien conversó con el asistente aceptó que la conversación la procese
  // un proveedor de IA fuera del país (artículo 60.2 de la LOPDP).
  { tabla: "chat_conversations", columna: "consentimiento_ia", definicion: "INTEGER NOT NULL DEFAULT 0" },
  // La cuenta «admin» / «admin» con la que se entra la primera vez tras
  // publicar. Se marca para poder avisar de que sigue ahí y borrarla.
  { tabla: "users", columna: "cuenta_arranque", definicion: "INTEGER NOT NULL DEFAULT 0" },
  // La empresa a la que pertenece la cuenta, si administración la vinculó.
  // Solo clientes: el personal ya ve todas las solicitudes.
  {
    tabla: "users",
    columna: "empresa_id",
    definicion: "INTEGER REFERENCES empresas(id) ON DELETE SET NULL",
  },
  // Otra forma de identificarse al entrar, con la misma contraseña. Opcional,
  // y sin «@», para no confundirse nunca con un correo.
  { tabla: "users", columna: "usuario", definicion: "TEXT" },
  // El sello encadenado de cada entrada de la bitácora y qué clave lo puso
  // (src/lib/sello-bitacora.ts).
  { tabla: "audit_log", columna: "sello", definicion: "TEXT" },
  // Mensajes del asistente que se rechazaron (ajenos o intentos de cambiarle
  // las reglas) y la respuesta que se dio. Se guardan para administración,
  // pero no se le vuelven a enviar al modelo como parte de la conversación.
  { tabla: "chat_messages", columna: "bloqueado", definicion: "INTEGER NOT NULL DEFAULT 0" },
  { tabla: "audit_log", columna: "tramo", definicion: "TEXT" },
  // La etapa operativa del pedido (src/lib/cotizaciones/reglas.ts). El estado de
  // siempre se sigue escribiendo, derivado de ella: de él dependen la analítica
  // y la facturación, y así no hubo que tocarlas.
  { tabla: "orders", columna: "etapa", definicion: "TEXT" },
  // La cotización de la que salió el pedido. Única: dos clics no hacen dos pedidos.
  { tabla: "orders", columna: "cotizacion_id", definicion: "INTEGER REFERENCES cotizaciones(id) ON DELETE SET NULL" },
  // Cuándo y cómo aprobó el cliente el precio. Sin esto no se confirma.
  { tabla: "orders", columna: "precio_aprobado_el", definicion: "TEXT" },
  { tabla: "orders", columna: "precio_aprobado_por", definicion: "TEXT" },
  { tabla: "orders", columna: "cargo_entrega", definicion: "REAL" },
  { tabla: "orders", columna: "cancelacion_pedida_el", definicion: "TEXT" },
  { tabla: "orders", columna: "cancelacion_motivo", definicion: "TEXT" },
  { tabla: "orders", columna: "entregado_el", definicion: "TEXT" },
  // Cómo se verifica un enlace privado. «manual»: el código fijo que el personal
  // da por teléfono. «automatico»: un código de un solo uso que la plataforma
  // manda por SMS o WhatsApp al teléfono del enlace cuando se pide.
  { tabla: "enlaces_privados", columna: "modo", definicion: "TEXT NOT NULL DEFAULT 'manual'" },
  { tabla: "enlaces_privados", columna: "telefono", definicion: "TEXT" },
  { tabla: "enlaces_privados", columna: "canal", definicion: "TEXT" },
  { tabla: "enlaces_privados", columna: "correo", definicion: "TEXT" },
  { tabla: "enlaces_privados", columna: "verificado_el", definicion: "TEXT" },
  // La bandeja de avisos lleva también SMS y WhatsApp. Un código que vence a los
  // diez minutos no se reintenta después: `caduca_el` lo dice.
  { tabla: "correos_salientes", columna: "canal", definicion: "TEXT NOT NULL DEFAULT 'correo'" },
  { tabla: "correos_salientes", columna: "caduca_el", definicion: "TEXT" },
  // Distrisel vende por sectores (industrial y naviero) y cada producto enseña
  // la hoja de seguridad de EP PETROECUADOR que le corresponde.
  { tabla: "products", columna: "sector", definicion: "TEXT" },
  { tabla: "products", columna: "hoja_seguridad", definicion: "TEXT" },
  // La mesa de ayuda reúne todos los canales: el portal, el formulario de
  // contacto, el asistente y WhatsApp (src/lib/mesa/canales.ts). El canal va
  // aparte del origen porque el origen es un CHECK que SQLite no deja ampliar.
  { tabla: "tickets", columna: "canal", definicion: "TEXT" },
  { tabla: "tickets", columna: "guest_phone", definicion: "TEXT" },
  { tabla: "tickets", columna: "guest_company", definicion: "TEXT" },
  // Por dónde viajó cada mensaje («portal», «correo», «whatsapp»,
  // «whatsapp_manual») y, si vino de un proveedor o salió por él, su número
  // allí: un aviso repetido no se registra dos veces.
  { tabla: "ticket_messages", columna: "via", definicion: "TEXT" },
  { tabla: "ticket_messages", columna: "externo_id", definicion: "TEXT" },
  // Un mensaje del formulario de contacto pasa a ser un ticket; esto dice cuál.
  { tabla: "contact_messages", columna: "ticket_id", definicion: "INTEGER" },
  // Cuándo reintentar un envío a Listo Soft que falló. Antes se reintentaba en
  // cada pasada, y con la pasada de cada minuto del estado del sistema los cinco
  // intentos se gastaban en cinco minutos contra un sistema caído.
  { tabla: "integracion_eventos", columna: "siguiente_intento", definicion: "TEXT" },
  // El estado de entrega de cada WhatsApp que manda el equipo (src/lib/whatsapp/
  // estados.ts): la cola de envío vive en los mismos mensajes, no en otra tabla.
  { tabla: "ticket_messages", columna: "entrega", definicion: "TEXT" },
  { tabla: "ticket_messages", columna: "entrega_detalle", definicion: "TEXT" },
  { tabla: "ticket_messages", columna: "entrega_intentos", definicion: "INTEGER NOT NULL DEFAULT 0" },
  { tabla: "ticket_messages", columna: "entrega_siguiente", definicion: "TEXT" },
  { tabla: "ticket_messages", columna: "entrega_el", definicion: "TEXT" },
  // WhatsApp exige que quien recibe mensajes de una empresa haya dicho que sí:
  // cuándo lo anotó administración para cada destinatario de los avisos.
  { tabla: "alertas_destinatarios", columna: "whatsapp_consentido_el", definicion: "TEXT" },
  // Las imágenes del sitio llevan un nombre para reconocerlas en administración
  // y una descripción para los lectores de pantalla.
  { tabla: "equipment_photos", columna: "etiqueta", definicion: "TEXT" },
  { tabla: "equipment_photos", columna: "descripcion", definicion: "TEXT" },
];

function migrate(db: Database.Database): void {
  for (const { tabla, columna, definicion } of COLUMNAS_AÑADIDAS) {
    const existentes = db
      .prepare(`PRAGMA table_info(${tabla})`)
      .all() as { name: string }[];
    if (existentes.length && !existentes.some((c) => c.name === columna)) {
      try {
        db.exec(`ALTER TABLE ${tabla} ADD COLUMN ${columna} ${definicion}`);
      } catch (e) {
        // La compilación abre la base desde varios procesos a la vez: otro pudo
        // añadir la columna entre la consulta y aquí. Eso no es un error.
        if (!String(e).includes("duplicate column name")) throw e;
      }
    }
  }
  // Aquí y no en el esquema: en una base anterior la columna aún no existe
  // cuando el esquema se aplica, y el índice fallaría.
  db.exec("CREATE INDEX IF NOT EXISTS idx_users_empresa ON users(empresa_id)");
  // Único sin distinguir mayúsculas: «Maria.V» y «maria.v» serían la misma
  // persona al escribirlo, así que no pueden ser dos cuentas.
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_usuario ON users(usuario COLLATE NOCASE) WHERE usuario IS NOT NULL",
  );
  ampliarFinalidades(db);
  // La cola de WhatsApp busca por estado de entrega; solo los que están en curso.
  db.exec(
    "CREATE INDEX IF NOT EXISTS idx_tmsg_entrega ON ticket_messages(entrega) WHERE entrega IN ('pendiente','enviando','incierto')",
  );
  // Los números que escribieron antes de que hubiera contactos: uno por número.
  db.exec(
    `INSERT OR IGNORE INTO whatsapp_contactos (telefono, nombre_perfil, ultimo_entrante)
     SELECT t.guest_phone, MAX(t.guest_name),
            (SELECT MAX(m.created_at) FROM ticket_messages m JOIN tickets x ON x.id = m.ticket_id
              WHERE x.guest_phone = t.guest_phone AND m.via = 'whatsapp' AND m.author_role IN ('customer','visitor'))
       FROM tickets t WHERE t.canal = 'whatsapp' AND t.guest_phone LIKE '+%' GROUP BY t.guest_phone`,
  );
  // Un pedido por cotización, lo intente quien lo intente y cuantas veces sea.
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_cotizacion ON orders(cotizacion_id) WHERE cotizacion_id IS NOT NULL",
  );
  // Las solicitudes de antes de las etapas reciben la que corresponde a su
  // estado. Solo se rellena lo vacío: no cambia nada que ya tuviera etapa, ni
  // el estado de ninguna. Lo ya confirmado se da por aprobado en su momento.
  db.exec(`
    UPDATE orders SET
      etapa = CASE status
        WHEN 'pendiente'  THEN 'pendiente_confirmacion'
        WHEN 'cotizado'   THEN 'pendiente_confirmacion'
        WHEN 'confirmado' THEN 'confirmado'
        WHEN 'despachado' THEN 'en_camino'
        WHEN 'entregado'  THEN 'entregado'
        ELSE 'cancelado' END,
      precio_aprobado_el = CASE WHEN status IN ('confirmado','despachado','entregado')
        THEN COALESCE(precio_aprobado_el, updated_at) ELSE precio_aprobado_el END,
      precio_aprobado_por = CASE WHEN status IN ('confirmado','despachado','entregado')
        THEN COALESCE(precio_aprobado_por, 'anterior a las etapas') ELSE precio_aprobado_por END,
      entregado_el = CASE WHEN status = 'entregado' THEN COALESCE(entregado_el, updated_at) ELSE entregado_el END
    WHERE etapa IS NULL`);
  revisarCatalogo(db);
  // Un mensaje de proveedor, una fila: el índice lo asegura aunque el aviso
  // llegue dos veces a la vez.
  db.exec(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_tmsg_externo ON ticket_messages(externo_id) WHERE externo_id IS NOT NULL",
  );
  db.exec("CREATE INDEX IF NOT EXISTS idx_tickets_telefono ON tickets(guest_phone)");
  contactoATickets(db);
}

/**
 * Los mensajes del formulario de contacto eran una bandeja aparte —«Mensajes
 * web»— que hacía lo mismo que los tickets sin sus herramientas: sin
 * responsable, sin hilo, sin respuesta desde la plataforma. Ahora el formulario
 * abre un ticket, y los mensajes que ya estaban se convierten aquí, cada uno en
 * el suyo, con su fecha. Uno ya atendido entra resuelto.
 *
 * No se borra nada: la fila original se queda y apunta a su ticket, de modo que
 * esto corre en cada arranque sin repetir ninguno.
 */
function contactoATickets(db: Database.Database): void {
  if (!db.prepare("SELECT 1 FROM contact_messages WHERE ticket_id IS NULL LIMIT 1").get()) return;
  type Mensaje = {
    id: number;
    name: string;
    email: string;
    phone: string | null;
    company: string | null;
    message: string;
    handled: number;
    created_at: string;
  };
  // Transacción inmediata y releyendo dentro: la compilación y el servidor
  // pueden abrir la base a la vez, y dos procesos que leyeran la misma lista
  // antes de escribir convertirían cada mensaje dos veces.
  db.transaction(() => {
    const pendientes = db
      .prepare("SELECT * FROM contact_messages WHERE ticket_id IS NULL ORDER BY id")
      .all() as Mensaje[];
    for (const m of pendientes) {
      const asunto = m.message.replace(/\s+/g, " ").trim();
      const ticketId = Number(
        db
          .prepare(
            `INSERT INTO tickets
               (code, guest_name, guest_email, guest_phone, guest_company, subject, category,
                priority, status, source, canal, created_at, updated_at, closed_at)
             VALUES (?, ?, ?, ?, ?, ?, 'General', 'media', ?, 'web', 'contacto', ?, ?, ?)`,
          )
          .run(
            nextCode("TK", "tickets", db),
            m.name,
            m.email,
            m.phone,
            m.company,
            asunto.length > 80 ? `${asunto.slice(0, 77)}…` : asunto,
            m.handled ? "resuelto" : "abierto",
            m.created_at,
            m.created_at,
            m.handled ? m.created_at : null,
          ).lastInsertRowid,
      );
      db.prepare(
        `INSERT INTO ticket_messages (ticket_id, author_name, author_role, body, via, created_at)
         VALUES (?, ?, 'visitor', ?, 'web', ?)`,
      ).run(ticketId, m.name, m.message, m.created_at);
      db.prepare("UPDATE contact_messages SET ticket_id = ? WHERE id = ?").run(ticketId, m.id);
    }
  }).immediate();
}

/**
 * Pone al día, una vez, el catálogo de una base creada antes de la revisión de
 * contenido de Distrisel (src/lib/catalogo-inicial.ts). Sin esto, una base que
 * sobrevive a los despliegues seguiría con «Fuel Oil No. 4» y «MDO2 Nacional»,
 * y sus productos, sin sector, no saldrían en ninguno de los dos del catálogo.
 *
 * Solo toca lo que nadie tocó: un producto de antes se reescribe si conserva el
 * nombre con que se sembró; si administración ya lo cambió, se respeta. Los
 * productos nuevos se añaden si su dirección no existe. Los pedidos y las
 * cotizaciones apuntan al producto por su número, que no cambia, así que el
 * historial sigue en su sitio aunque cambien el nombre y la dirección.
 *
 * Una base vacía no se marca: la siembra pondrá el catálogo nuevo después.
 */
function revisarCatalogo(db: Database.Database): void {
  const hecho = db.prepare("SELECT value FROM settings WHERE key = 'catalogo_revision'").get();
  if (hecho) return;
  const hay = (db.prepare("SELECT COUNT(*) AS n FROM products").get() as { n: number }).n;
  if (!hay) return;
  const existe = db.prepare("SELECT id FROM products WHERE slug = ?");
  const comoJson = (p: (typeof PRODUCTOS_INICIALES)[number]) => ({
    ...p,
    specs: JSON.stringify(p.specs),
    sectors: JSON.stringify(p.sectors),
  });
  db.transaction(() => {
    for (const anterior of PRODUCTOS_ANTERIORES) {
      const fila = db
        .prepare("SELECT id FROM products WHERE slug = ? AND name = ?")
        .get(anterior.slug, anterior.name) as { id: number } | undefined;
      const nuevo = PRODUCTOS_INICIALES.find((p) => p.slug === anterior.nuevo);
      if (!fila || !nuevo) continue;
      // Si alguien ya creó a mano un producto con la dirección nueva, no se pisa.
      if (anterior.slug !== anterior.nuevo && existe.get(anterior.nuevo)) continue;
      db.prepare(
        `UPDATE products SET slug = @slug, name = @name, tagline = @tagline, category = @category,
                summary = @summary, characteristics = @characteristics, uses = @uses,
                specs = @specs, sectors = @sectors, min_order = @min_order, accent = @accent,
                sort_order = @sort_order, sector = @sector, hoja_seguridad = @hoja_seguridad
          WHERE id = @id`,
      ).run({ ...comoJson(nuevo), id: fila.id });
    }
    for (const p of PRODUCTOS_INICIALES) {
      if (existe.get(p.slug)) continue;
      db.prepare(
        `INSERT INTO products (slug, name, tagline, category, summary, characteristics, uses, specs,
                               sectors, unit, price_ref, min_order, accent, active, sort_order,
                               sector, hoja_seguridad)
         VALUES (@slug, @name, @tagline, @category, @summary, @characteristics, @uses, @specs,
                 @sectors, @unit, NULL, @min_order, @accent, 1, @sort_order, @sector, @hoja_seguridad)`,
      ).run(comoJson(p));
    }
    // El lema de la empresa, que leen los buscadores, cambió con la revisión;
    // solo si sigue siendo el que se sembró.
    db.prepare(
      "UPDATE settings SET value = ? WHERE key = 'tagline' AND value = 'Combustible para la industria y el mar del Ecuador'",
    ).run("Combustible para el sector industrial y naviero nacional del Ecuador");
    db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES ('catalogo_revision', '2026-11')").run();
  })();
}

/**
 * Las bases creadas antes de las cotizaciones no aceptan la finalidad
 * «cotizacion» en `consentimientos`: la lista está en un CHECK, y SQLite no deja
 * cambiar un CHECK. Se rehace la tabla una vez, en una transacción: se renombra,
 * se crea con la lista nueva, se copian todas las filas tal cual —mismos id,
 * mismas fechas— y solo si el número de filas coincide se suelta la vieja. Si
 * algo falla, la transacción deja la base como estaba.
 */
function ampliarFinalidades(db: Database.Database): void {
  const fila = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'consentimientos'")
    .get() as { sql: string } | undefined;
  if (!fila || fila.sql.includes("'cotizacion'")) return;
  const definicion = SCHEMA.match(/CREATE TABLE IF NOT EXISTS consentimientos \([\s\S]*?\n\);/)?.[0];
  if (!definicion) throw new Error("No se encontró la definición de consentimientos en el esquema.");
  db.transaction(() => {
    const antes = (db.prepare("SELECT COUNT(*) AS n FROM consentimientos").get() as { n: number }).n;
    db.exec("ALTER TABLE consentimientos RENAME TO consentimientos_anterior");
    db.exec(definicion);
    db.exec(
      `INSERT INTO consentimientos (id, user_id, correo, finalidad, otorgado, version, creado)
       SELECT id, user_id, correo, finalidad, otorgado, version, creado FROM consentimientos_anterior`,
    );
    const despues = (db.prepare("SELECT COUNT(*) AS n FROM consentimientos").get() as { n: number }).n;
    if (despues !== antes) throw new Error("La copia de consentimientos no cuadra; no se cambió nada.");
    db.exec("DROP TABLE consentimientos_anterior");
    db.exec("CREATE INDEX IF NOT EXISTS idx_consentimientos_user ON consentimientos(user_id)");
  })();
}

function createConnection(): Database.Database {
  fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  migrate(db);
  return db;
}

declare global {
  // `var` y no `let`: una declaración global en TypeScript solo se engancha a
  // `globalThis` de esta forma.
  var __distriselDb: Database.Database | undefined;
}

export const db: Database.Database =
  globalThis.__distriselDb ?? (globalThis.__distriselDb = createConnection());

export { DB_PATH, SCHEMA };

/** Registra una acción en la bitácora de auditoría. */
export function audit(entry: {
  actorId?: number | null;
  actorName?: string;
  action: string;
  entity: string;
  entityId?: string | number | null;
  detail?: string;
}) {
  // Escribir y sellar van juntos: una entrada sin sello en medio de la cadena
  // se confundiría con una añadida a mano.
  db.transaction(() => {
    const id = db
      .prepare(
        `INSERT INTO audit_log (actor_id, actor_name, action, entity, entity_id, detail)
         VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        entry.actorId ?? null,
        entry.actorName ?? "sistema",
        entry.action,
        entry.entity,
        entry.entityId != null ? String(entry.entityId) : null,
        entry.detail ?? "",
      ).lastInsertRowid;
    sellarEntrada(db, Number(id));
  })();
}

/**
 * Genera un código legible tipo `TK-2026-0007`.
 *
 * Antes contaba las filas del año y sumaba uno. En cuanto se borraba alguna —y
 * las cotizaciones sin venta se borran— el siguiente código repetía uno que
 * existía y la inserción fallaba. Tampoco servía con huecos: la demostración
 * salta de SC-2026-0005 a SC-2026-0120. Ahora se lleva un contador por serie y
 * año, que nunca baja, y se toma el mayor entre él y el código más alto que ya
 * exista (por si alguien insertó códigos a mano, como la siembra).
 */
export function nextCode(
  prefix: string,
  table: "tickets" | "orders" | "cotizaciones",
  // La migración corre antes de que exista `db`, con su propia conexión.
  conexion: Database.Database = db,
): string {
  const year = new Date().getFullYear();
  const base = `${prefix}-${year}-`;
  const db = conexion;
  return db.transaction(() => {
    const existente = db
      .prepare(
        `SELECT MAX(CAST(substr(code, ?) AS INTEGER)) AS n FROM ${table} WHERE code LIKE ?`,
      )
      .get(base.length + 1, `${base}%`) as { n: number | null };
    const contador = db
      .prepare("SELECT ultimo FROM contadores WHERE serie = ? AND anio = ?")
      .get(prefix, year) as { ultimo: number } | undefined;
    const siguiente = Math.max(existente.n ?? 0, contador?.ultimo ?? 0) + 1;
    db.prepare(
      `INSERT INTO contadores (serie, anio, ultimo) VALUES (?, ?, ?)
       ON CONFLICT(serie, anio) DO UPDATE SET ultimo = excluded.ultimo`,
    ).run(prefix, year, siguiente);
    return `${base}${String(siguiente).padStart(4, "0")}`;
  })();
}

/** Lee un ajuste de la plataforma. */
export function getSetting(key: string, fallback = ""): string {
  const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? fallback;
}

/** Lee todos los ajustes como objeto. */
export function getSettings(): Record<string, string> {
  const rows = db.prepare("SELECT key, value FROM settings").all() as {
    key: string;
    value: string;
  }[];
  return Object.fromEntries(rows.map((r) => [r.key, r.value]));
}

/** Escribe (o actualiza) un ajuste. */
export function setSetting(key: string, value: string): void {
  db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ).run(key, value);
}
