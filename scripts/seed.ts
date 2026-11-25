/**
 * Siembra la base de datos con el contenido real de Distrisel y con datos de
 * demostración (usuarios de las cuatro figuras, tickets, pedidos).
 *
 * Uso:  npm run db:seed      (recrear desde cero: npm run db:reset)
 *
 * Solo para enseñar la plataforma y para los recorridos de comprobación. Para
 * publicar: `npm run db:produccion`.
 */
import bcrypt from "bcryptjs";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { audit, db, setSetting } from "../src/lib/db.ts";

/*
 * Esta siembra crea cuentas con contraseñas conocidas —están en el README y en
 * la demostración pública—, entre ellas un administrador completo. En un
 * servidor publicado eso es una puerta abierta: quien haya visto la
 * demostración entra como administrador. Por eso se niega a correr en
 * producción. Para dejar una base publicable está `npm run db:produccion`, que
 * la usa para el catálogo y retira las cuentas en el acto; es el único que
 * pasa PERMITIR_DEMO, y lo hace sabiendo lo que hace.
 */
if (process.env.NODE_ENV === "production" && process.env.PERMITIR_DEMO !== "1") {
  console.error(
    "\nEsta es la siembra de demostración: crea cuentas con contraseñas públicas,\n" +
      "entre ellas un administrador. No se ejecuta en producción.\n\n" +
      "  Para una base lista para publicar:  npm run db:produccion\n" +
      "  Para crear el primer administrador: npm run usuario crear <correo> <nombre> admin\n",
  );
  process.exit(1);
}

const HASH_ROUNDS = 10;
const hash = (plain: string) => bcrypt.hashSync(plain, HASH_ROUNDS);

/**
 * Marcas de tiempo relativas al momento de sembrar, en el formato UTC que usa
 * SQLite. Con fechas fijas la demostración envejece —y algunas quedarían en el
 * futuro, mostrando «dentro de 1 hora» en las listas de actividad.
 */
function hoursAgo(hours: number): string {
  return new Date(Date.now() - hours * 3_600_000)
    .toISOString()
    .slice(0, 19)
    .replace("T", " ");
}

const daysAgo = (days: number) => hoursAgo(days * 24);

/** Fecha (sin hora) a N días vista, para las entregas programadas. */
function inDays(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

function alreadySeeded(): boolean {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM users").get() as {
    n: number;
  };
  return n > 0;
}

if (alreadySeeded()) {
  console.log(
    "La base de datos ya contiene usuarios. Usa `npm run db:reset` para recrearla desde cero.",
  );
  process.exit(0);
}

/* ------------------------------------------------------------- productos -- */

const products = [
  {
    slug: "diesel-2",
    name: "Diesel 2",
    tagline: "El destilado medio de mayor demanda industrial y naviera",
    category: "Destilado",
    summary:
      "Combustible destilado de uso general para motores de autoencendido por compresión, calderos y turbinas de generación. Es también el diluyente habitual en la preparación de combustibles marinos IFO.",
    characteristics:
      "Es la fracción más pesada que se obtiene del petróleo por destilación atmosférica; destila entre la temperatura en que termina la destilación del Diesel 1 y aquella hasta la cual se puede calentar el petróleo sin que se produzca rompimiento de moléculas (craqueo).\n\nLos hidrocarburos presentes en este combustible son de carácter saturado —parafínicos y nafténicos—, así como aromáticos y de carácter mixto. Tiene resistencia baja al autoencendido, es decir, se enciende por compresión, y su tensión superficial baja permite la fácil pulverización en los inyectores. Su bajo contenido de azufre admite la utilización de lubricantes con bajo número de TBN.",
    uses:
      "Se utiliza en motores de autoencendido por compresión empleados en el transporte pesado y en el sector naviero de cabotaje, en turbinas de generación eléctrica y en motores estacionarios de diverso tipo utilizados en la industria. También se usa en calderos para la generación de vapor y como diluyente en la preparación de los combustibles marinos IFO.",
    specs: JSON.stringify([
      { label: "Tipo", value: "Destilado medio" },
      { label: "Encendido", value: "Por compresión" },
      { label: "Contenido de azufre", value: "Bajo" },
      { label: "Presentación", value: "Autotanque / abastecimiento a buque" },
      { label: "Unidad de venta", value: "Galón" },
    ]),
    sectors: JSON.stringify([
      "Industrial",
      "Naviero de cabotaje",
      "Generación eléctrica",
      "Transporte pesado",
    ]),
    unit: "galón",
    price_ref: null,
    min_order: 1000,
    accent: "brand",
    sort_order: 1,
  },
  {
    slug: "fuel-oil",
    name: "Fuel Oil No. 4",
    tagline: "Combustible residual para industria pesada y generación",
    category: "Residual",
    summary:
      "Combustible netamente industrial de alta viscosidad, orientado a industria pesada y a la generación de vapor. En el sector naviero internacional se emplea diluido con diesel para obtener IFO.",
    characteristics:
      "Las fracciones remanentes de la destilación atmosférica y de otros procesos —destilación al vacío, craqueo térmico y catalítico— representan aproximadamente el 40 % de la cantidad de petróleo que ingresa a una refinería. A estas fracciones se las conoce con el nombre genérico de «residuo».\n\nLa composición química de estas fracciones la conforman moléculas grandes con ciclos de doble enlace, pobres en hidrógeno, que se oxidan fácilmente y con tendencia a formar resinas y asfaltenos. De ahí que este producto contenga en gran cantidad complejos oxigenados y compuestos de azufre y nitrógeno. Las resinas y compuestos asfálticos le confieren el color negro y la viscosidad alta.",
    uses:
      "En el mercado interno se comercializa el Fuel Oil No. 4, cuya viscosidad fluctúa entre los 4000 y los 5000 segundos Redwood. Es un combustible netamente industrial, orientado especialmente a la industria pesada: fábricas de cemento, laminado de hierro, ingenios azucareros y otras. También se utiliza para la producción de vapor de agua en turbinas de generación de electricidad. El sector naviero internacional lo utiliza para consumo de máquinas principales, diluido con Diesel 1 o Diesel 2, combustible conocido como IFO.",
    specs: JSON.stringify([
      { label: "Tipo", value: "Residual" },
      { label: "Viscosidad", value: "4000 – 5000 s Redwood" },
      { label: "Color", value: "Negro" },
      { label: "Precalentamiento", value: "Requerido para bombeo" },
      { label: "Unidad de venta", value: "Galón" },
    ]),
    sectors: JSON.stringify([
      "Cementeras",
      "Laminado de hierro",
      "Ingenios azucareros",
      "Generación eléctrica",
      "Naviero internacional",
    ]),
    unit: "galón",
    price_ref: null,
    min_order: 5000,
    accent: "accent",
    sort_order: 2,
  },
  {
    slug: "mdo2-nacional",
    name: "MDO2 Nacional",
    tagline: "Marine Diesel Oil para consumo de naves de bandera nacional",
    category: "Marino",
    summary:
      "Destilado marino (Marine Diesel Oil) destinado al abastecimiento de embarcaciones de bandera nacional: pesca, cabotaje y servicios portuarios, con la documentación y los permisos habilitantes que exige el control marítimo.",
    characteristics:
      "El MDO2 es un destilado marino de características intermedias entre el diesel automotriz y los combustibles residuales. Ofrece una combustión estable en motores marinos de media y baja velocidad, con manejo más sencillo que un residual porque no requiere precalentamiento intensivo para su bombeo.\n\nSu comercialización está sujeta a la asignación de cupo y al código de consumo otorgado por EP PETROECUADOR, y a la presentación de los permisos habilitantes vigentes de la nave (matrícula de armador, permiso de pesca o de tráfico, según el segmento).",
    uses:
      "Abastecimiento de máquinas principales y auxiliares en embarcaciones pesqueras, remolcadores, gabarras y naves de cabotaje. Es el producto habitual para armadores que operan bajo cupo asignado dentro del segmento marítimo nacional.",
    specs: JSON.stringify([
      { label: "Tipo", value: "Destilado marino" },
      { label: "Segmento", value: "Naves de bandera nacional" },
      { label: "Requiere cupo", value: "Sí — código EP PETROECUADOR" },
      { label: "Entrega", value: "Abastecimiento a costado de buque" },
      { label: "Unidad de venta", value: "Galón" },
    ]),
    sectors: JSON.stringify([
      "Pesquero",
      "Cabotaje",
      "Remolcadores y gabarras",
      "Servicios portuarios",
    ]),
    unit: "galón",
    price_ref: null,
    min_order: 2000,
    accent: "brand",
    sort_order: 3,
  },
];

const insertProduct = db.prepare(`
  INSERT INTO products
    (slug, name, tagline, category, summary, characteristics, uses, specs,
     sectors, unit, price_ref, min_order, accent, active, sort_order)
  VALUES
    (@slug, @name, @tagline, @category, @summary, @characteristics, @uses, @specs,
     @sectors, @unit, @price_ref, @min_order, @accent, 1, @sort_order)
`);

/* -------------------------------------------------------------- usuarios -- */

const users = [
  {
    email: "admin@distrisel.com.ec",
    password: "Admin2026!",
    name: "Fernando Hidalgo",
    role: "admin",
    company: "Distrisel S.A.",
    ruc: "0990123456001",
    phone: "+593 4 244 0380",
    job_title: "Presidente Ejecutivo",
  },
  {
    email: "soporte@distrisel.com.ec",
    password: "Soporte2026!",
    name: "Ana Vera",
    role: "employee",
    company: "Distrisel S.A.",
    ruc: null,
    phone: "+593 4 234 3168",
    job_title: "Analista de Servicio al Cliente",
  },
  {
    email: "ventas@distrisel.com.ec",
    password: "Ventas2026!",
    name: "Luis Chávez",
    role: "employee",
    company: "Distrisel S.A.",
    ruc: null,
    phone: "+593 4 234 3168 ext. 112",
    job_title: "Ejecutivo Comercial",
  },
  {
    email: "cliente@navieraguayas.com",
    password: "Cliente2026!",
    name: "María Salazar",
    role: "customer",
    company: "Naviera Guayas S.A.",
    ruc: "0991234567001",
    phone: "+593 99 812 4471",
    job_title: "Jefa de Operaciones",
  },
  {
    // Segunda persona de Naviera Guayas: con dos cuentas en la misma empresa se
    // ve que una encuentra las solicitudes de la otra antes de pedir lo mismo.
    email: "compras@navieraguayas.com",
    password: "Cliente2026!",
    name: "Pedro Álava",
    role: "customer",
    company: "Naviera Guayas S.A.",
    ruc: "0991234567001",
    phone: "+593 98 220 1934",
    job_title: "Asistente de Compras",
  },
  {
    email: "compras@cementoslitoral.com",
    password: "Cliente2026!",
    name: "Jorge Peñafiel",
    role: "customer",
    company: "Cementos del Litoral C.A.",
    ruc: "0992345678001",
    phone: "+593 98 445 2210",
    job_title: "Jefe de Compras",
  },
  {
    email: "operaciones@pesqueramanta.com",
    password: "Cliente2026!",
    name: "Carla Zambrano",
    role: "customer",
    company: "Pesquera Manta S.A.",
    ruc: "1391234567001",
    phone: "+593 99 003 7788",
    job_title: "Coordinadora de Flota",
    status: "pending",
  },
];

const insertUser = db.prepare(`
  INSERT INTO users (email, password_hash, name, role, company, ruc, phone, job_title, status)
  VALUES (@email, @password_hash, @name, @role, @company, @ruc, @phone, @job_title, @status)
`);

/* ------------------------------------------------------------------ FAQs -- */

const faqs = [
  {
    category: "Ser cliente",
    question: "¿Cómo puedo convertirme en cliente de Distrisel?",
    answer:
      "Debe presentar un oficio dirigido al Presidente Ejecutivo de la Comercializadora expresando su interés de adquirir combustibles, indicando los productos requeridos, los volúmenes promedio mensuales y el uso que se les dará. Junto al oficio se adjunta la documentación de persona natural o jurídica según corresponda. Una vez cumplidos los requisitos, Distrisel solicita a EP PETROECUADOR la asignación de su código de consumo.",
  },
  {
    category: "Ser cliente",
    question: "¿Qué documentos necesita una persona natural?",
    answer:
      "Registro Único de Contribuyentes (RUC) indicando la dirección de la matriz y las direcciones de consumo; cédula de ciudadanía y certificado de votación; nombre del propietario con números de teléfono y fax; dirección del cliente y del lugar de consumo; e información técnica: capacidad de almacenamiento y detalle de la maquinaria con número de serie, marca y consumo de combustible por hora y por día.",
  },
  {
    category: "Ser cliente",
    question: "¿Qué documentos necesita una persona jurídica?",
    answer:
      "Copia del nombramiento del Representante Legal registrado en la Superintendencia de Compañías; copia de su cédula de identidad; Registro Único de Contribuyentes indicando la dirección de la matriz y las direcciones de consumo; copia de las escrituras de constitución de la empresa; e información técnica: capacidad de almacenamiento y detalle de la maquinaria con número de serie, marca y consumo por hora y por día.",
  },
  {
    category: "Ser cliente",
    question: "¿Qué permisos habilitantes debo incluir?",
    answer:
      "Debe incluir todos los permisos habilitantes vigentes solicitados por los entes de control según el segmento al que corresponda: por ejemplo, Autorización de Catastro Industrial, permiso de pesca, permiso de tráfico o matrículas de armador. También debe indicar el nombre de la persona delegada por la empresa para el trámite, con sus números de contacto y correo electrónico.",
  },
  {
    category: "Productos",
    question: "¿Qué productos comercializa Distrisel?",
    answer:
      "Comercializamos Diesel 2, Fuel Oil No. 4 y MDO2 Nacional. El Diesel 2 es un destilado medio para motores de compresión, calderos y turbinas. El Fuel Oil No. 4 es un residual de alta viscosidad para industria pesada y generación de vapor. El MDO2 Nacional es un destilado marino para embarcaciones de bandera nacional.",
  },
  {
    category: "Productos",
    question: "¿Qué producto conviene a una caldera industrial?",
    answer:
      "Para generación de vapor se utilizan tanto Diesel 2 como Fuel Oil No. 4. El Fuel Oil resulta más económico por unidad de energía y es habitual en industria pesada como cementeras e ingenios azucareros, pero exige precalentamiento para su bombeo. El Diesel 2 simplifica el manejo y es preferible cuando no se dispone de sistema de precalentamiento. Nuestro equipo técnico puede evaluar su instalación y recomendar la mejor opción.",
  },
  {
    category: "Productos",
    question: "¿Qué es el IFO y cómo se prepara?",
    answer:
      "El IFO (Intermediate Fuel Oil) es el combustible que utiliza el sector naviero internacional para el consumo de máquinas principales. Se obtiene diluyendo Fuel Oil con Diesel 1 o Diesel 2 hasta alcanzar la viscosidad requerida por el motor. Distrisel brinda asesoría técnica para definir la mezcla adecuada.",
  },
  {
    category: "Pedidos",
    question: "¿Cuál es el volumen mínimo de pedido?",
    answer:
      "El volumen mínimo depende del producto y de la modalidad de entrega. De forma referencial: 1.000 galones para Diesel 2, 2.000 galones para MDO2 Nacional y 5.000 galones para Fuel Oil No. 4. Los clientes registrados pueden solicitar una cotización desde su panel y nuestro equipo comercial confirma disponibilidad y condiciones.",
  },
  {
    category: "Pedidos",
    question: "¿Cómo solicito una cotización?",
    answer:
      "Si ya es cliente registrado, ingrese a su panel y use la opción «Nueva solicitud» indicando producto, volumen, dirección de entrega y fecha deseada. Recibirá la cotización a través de la misma plataforma. Si aún no es cliente, escríbanos desde la página de contacto y le indicaremos el proceso de habilitación.",
  },
  {
    category: "Facturación",
    question: "¿Distrisel emite factura electrónica?",
    answer:
      "Sí. Distrisel emite comprobantes electrónicos conforme a la normativa del SRI. Los clientes registrados pueden consultar y descargar sus comprobantes desde el portal, y reciben una copia en el correo electrónico registrado en sus preferencias.",
  },
  {
    category: "Soporte",
    question: "¿Cómo contacto al equipo de soporte?",
    answer:
      "Puede abrir un ticket desde su panel de cliente, escribirnos desde la página de contacto o conversar con nuestro asistente virtual. Si el asistente no resuelve su consulta, la deriva automáticamente a un ejecutivo humano creando un ticket con todo el historial de la conversación.",
  },
  {
    category: "Soporte",
    question: "¿Dónde están ubicados y cuál es su horario?",
    answer:
      "Nuestras oficinas están en General Robles 415 y Francisco Segura, Guayaquil, Ecuador. Atendemos de lunes a viernes de 08:00 a 17:00. PBX: (04) 244 0380 / (04) 234 3168. Celular: 099 795 9852. Correo: ferhing@iclaro.com.ec.",
  },
  {
    category: "Empresa",
    question: "¿Cuál es la misión de Distrisel?",
    answer:
      "Somos una comercializadora de combustibles, con un equipo profesional, que asume el compromiso de distribuir nuestros productos al sector industrial y naviero del Ecuador de una manera responsable.",
  },
  {
    category: "Empresa",
    question: "¿Qué servicios adicionales ofrecen?",
    answer:
      "Además de la venta de combustible brindamos asesoría técnica, coordinación logística de despachos y acompañamiento en los trámites ante los entes de control. También ofrecemos facturación electrónica y acceso al sistema de gestión para clientes.",
  },
];

const insertFaq = db.prepare(
  `INSERT INTO faqs (question, answer, category, sort_order, active)
   VALUES (?, ?, ?, ?, 1)`,
);

/* ------------------------------------------------------------- ejecución -- */

const seed = db.transaction(() => {
  for (const p of products) insertProduct.run(p);

  for (const u of users) {
    insertUser.run({
      email: u.email,
      password_hash: hash(u.password),
      name: u.name,
      role: u.role,
      company: u.company ?? null,
      ruc: u.ruc ?? null,
      phone: u.phone ?? null,
      job_title: u.job_title ?? null,
      status: u.status ?? "active",
    });
  }

  faqs.forEach((f, i) =>
    insertFaq.run(f.question, f.answer, f.category, (i + 1) * 10),
  );

  const uid = (email: string) =>
    (db.prepare("SELECT id FROM users WHERE email = ?").get(email) as {
      id: number;
    }).id;
  const pid = (slug: string) =>
    (db.prepare("SELECT id FROM products WHERE slug = ?").get(slug) as {
      id: number;
    }).id;

  const maria = uid("cliente@navieraguayas.com");
  const pedro = uid("compras@navieraguayas.com");
  const jorge = uid("compras@cementoslitoral.com");
  const carla = uid("operaciones@pesqueramanta.com");
  const ana = uid("soporte@distrisel.com.ec");

  /* empresas: Naviera Guayas con dos cuentas, Cementos con una. Pesquera Manta
     se queda sin vincular —su cuenta está en revisión—, que es como llega una
     cuenta nueva y lo que administración ve en «Cuentas sin empresa». */
  const insertEmpresa = db.prepare("INSERT INTO empresas (nombre, ruc) VALUES (?, ?)");
  const vincular = db.prepare("UPDATE users SET empresa_id = ? WHERE id = ?");
  const naviera = Number(insertEmpresa.run("Naviera Guayas S.A.", "0991234567001").lastInsertRowid);
  const cementos = Number(
    insertEmpresa.run("Cementos del Litoral C.A.", "0992345678001").lastInsertRowid,
  );
  vincular.run(naviera, maria);
  vincular.run(naviera, pedro);
  vincular.run(cementos, jorge);
  const luis = uid("ventas@distrisel.com.ec");

  /* preferencias de los clientes */
  const insertPref = db.prepare(`
    INSERT INTO preferences
      (user_id, default_product_id, delivery_address, city, contact_person,
       contact_phone, sector, notify_email, notify_price, notify_marketing, theme)
    VALUES (@user_id, @default_product_id, @delivery_address, @city, @contact_person,
            @contact_phone, @sector, @notify_email, @notify_price, @notify_marketing, @theme)
  `);

  insertPref.run({
    user_id: maria,
    default_product_id: pid("mdo2-nacional"),
    delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
    city: "Guayaquil",
    contact_person: "María Salazar",
    contact_phone: "+593 99 812 4471",
    sector: "Naviero / marítimo",
    notify_email: 1,
    notify_price: 1,
    notify_marketing: 0,
    theme: "system",
  });
  insertPref.run({
    user_id: pedro,
    default_product_id: pid("mdo2-nacional"),
    delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
    city: "Guayaquil",
    contact_person: "Pedro Álava",
    contact_phone: "+593 98 220 1934",
    sector: "Naviero / marítimo",
    notify_email: 1,
    notify_price: 0,
    notify_marketing: 0,
    theme: "system",
  });
  insertPref.run({
    user_id: jorge,
    default_product_id: pid("fuel-oil"),
    delivery_address: "Km 14.5 vía a Daule, Planta Norte",
    city: "Guayaquil",
    contact_person: "Jorge Peñafiel",
    contact_phone: "+593 98 445 2210",
    sector: "Industrial",
    notify_email: 1,
    notify_price: 1,
    notify_marketing: 1,
    theme: "system",
  });
  insertPref.run({
    user_id: carla,
    default_product_id: pid("mdo2-nacional"),
    delivery_address: "Terminal Pesquero de Manta, Muelle 2",
    city: "Manta",
    contact_person: "Carla Zambrano",
    contact_phone: "+593 99 003 7788",
    sector: "Pesquero",
    notify_email: 1,
    notify_price: 0,
    notify_marketing: 0,
    theme: "system",
  });

  /* pedidos / cotizaciones */
  const insertOrder = db.prepare(`
    INSERT INTO orders
      (code, user_id, product_id, quantity, unit, delivery_address, delivery_date,
       notes, status, quoted_total, assigned_to, created_at, updated_at)
    VALUES (@code, @user_id, @product_id, @quantity, @unit, @delivery_address,
            @delivery_date, @notes, @status, @quoted_total, @assigned_to,
            @created_at, @updated_at)
  `);

  const orders = [
    {
      code: "SC-2026-0001",
      user_id: maria,
      product_id: pid("mdo2-nacional"),
      quantity: 8000,
      unit: "galón",
      delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
      delivery_date: inDays(7),
      notes: "Abastecimiento a costado de buque, motonave «Santa Elena».",
      status: "cotizado",
      quoted_total: 24800,
      assigned_to: luis,
      created_at: daysAgo(6),
      updated_at: daysAgo(5),
    },
    {
      code: "SC-2026-0002",
      user_id: jorge,
      product_id: pid("fuel-oil"),
      quantity: 25000,
      unit: "galón",
      delivery_address: "Km 14.5 vía a Daule, Planta Norte",
      delivery_date: inDays(9),
      notes: "Descarga en tanque 2. Requiere precalentamiento a 60 °C.",
      status: "confirmado",
      quoted_total: 61250,
      assigned_to: luis,
      created_at: daysAgo(10),
      updated_at: daysAgo(4),
    },
    {
      code: "SC-2026-0003",
      user_id: maria,
      product_id: pid("diesel-2"),
      quantity: 4000,
      unit: "galón",
      delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
      delivery_date: inDays(14),
      notes: "Para preparación de IFO junto al Fuel Oil del despacho anterior.",
      status: "pendiente",
      quoted_total: null,
      assigned_to: null,
      created_at: hoursAgo(20),
      updated_at: hoursAgo(20),
    },
    {
      code: "SC-2026-0004",
      user_id: jorge,
      product_id: pid("fuel-oil"),
      quantity: 25000,
      unit: "galón",
      delivery_address: "Km 14.5 vía a Daule, Planta Norte",
      delivery_date: inDays(-27),
      notes: "Despacho mensual programado.",
      status: "entregado",
      quoted_total: 60500,
      assigned_to: luis,
      created_at: daysAgo(34),
      updated_at: daysAgo(27),
    },
    {
      // La de Pedro: Diesel 2 para los generadores del muelle. Si María pide
      // Diesel 2 para esos días, la plataforma le enseña esta antes de enviarla.
      code: "SC-2026-0005",
      user_id: pedro,
      product_id: pid("diesel-2"),
      quantity: 4000,
      unit: "galón",
      delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
      delivery_date: inDays(5),
      notes: "Generadores de muelle.",
      status: "pendiente",
      quoted_total: null,
      assigned_to: null,
      created_at: daysAgo(1),
      updated_at: daysAgo(1),
    },
  ];
  for (const o of orders) insertOrder.run(o);

  /* tickets y su hilo de mensajes */
  const insertTicket = db.prepare(`
    INSERT INTO tickets
      (code, user_id, guest_name, guest_email, subject, category, priority,
       status, source, assigned_to, created_at, updated_at, closed_at)
    VALUES (@code, @user_id, @guest_name, @guest_email, @subject, @category,
            @priority, @status, @source, @assigned_to, @created_at, @updated_at, @closed_at)
  `);
  const insertMsg = db.prepare(`
    INSERT INTO ticket_messages
      (ticket_id, author_id, author_name, author_role, body, internal, created_at)
    VALUES (@ticket_id, @author_id, @author_name, @author_role, @body, @internal, @created_at)
  `);

  type SeedMsg = {
    author_id: number | null;
    author_name: string;
    author_role: string;
    body: string;
    internal?: number;
    created_at: string;
  };

  const tickets: {
    t: Record<string, unknown>;
    msgs: SeedMsg[];
  }[] = [
    {
      t: {
        code: "TK-2026-0001",
        user_id: maria,
        guest_name: null,
        guest_email: null,
        subject: "Certificado de calidad del último despacho de MDO2",
        category: "Calidad de producto",
        priority: "media",
        status: "en_progreso",
        source: "web",
        assigned_to: ana,
        created_at: daysAgo(4),
        updated_at: daysAgo(3),
        closed_at: null,
      },
      msgs: [
        {
          author_id: maria,
          author_name: "María Salazar",
          author_role: "customer",
          body: "Buenos días. Necesitamos el certificado de calidad del despacho del 5 de agosto para presentarlo en la inspección de la nave. ¿Me lo pueden enviar hoy?",
          created_at: daysAgo(4),
        },
        {
          author_id: ana,
          author_name: "Ana Vera",
          author_role: "employee",
          body: "Buenos días, María. Confirmo la recepción de su solicitud. Estoy pidiendo el certificado al laboratorio y se lo adjunto en el transcurso del día.",
          created_at: hoursAgo(95),
        },
        {
          author_id: ana,
          author_name: "Ana Vera",
          author_role: "employee",
          body: "Nota interna: el laboratorio confirma que el análisis está listo, falta la firma del responsable técnico. Seguimiento para mañana.",
          internal: 1,
          created_at: hoursAgo(88),
        },
        {
          author_id: maria,
          author_name: "María Salazar",
          author_role: "customer",
          body: "Gracias Ana. La inspección quedó reprogramada para el lunes, así que tenemos algo más de margen.",
          created_at: daysAgo(3),
        },
      ],
    },
    {
      t: {
        code: "TK-2026-0002",
        user_id: jorge,
        guest_name: null,
        guest_email: null,
        subject: "Error al descargar comprobante electrónico de julio",
        category: "Facturación electrónica",
        priority: "alta",
        status: "abierto",
        source: "web",
        assigned_to: null,
        created_at: daysAgo(2),
        updated_at: daysAgo(2),
        closed_at: null,
      },
      msgs: [
        {
          author_id: jorge,
          author_name: "Jorge Peñafiel",
          author_role: "customer",
          body: "Al intentar descargar el comprobante de la factura del despacho de julio el sistema devuelve un error. Necesitamos el XML y el PDF para el cierre contable de este mes.",
          created_at: daysAgo(2),
        },
      ],
    },
    {
      t: {
        code: "TK-2026-0003",
        user_id: null,
        guest_name: "Ricardo Mendoza",
        guest_email: "rmendoza@transportesdelsur.ec",
        subject: "Requisitos para habilitarnos como cliente industrial",
        category: "Documentación y permisos",
        priority: "media",
        status: "esperando_cliente",
        source: "chatbot",
        assigned_to: luis,
        created_at: daysAgo(5),
        updated_at: hoursAgo(119),
        closed_at: null,
      },
      msgs: [
        {
          author_id: null,
          author_name: "Ricardo Mendoza",
          author_role: "visitor",
          body: "Consulta derivada del asistente virtual.\n\nSomos una empresa de transporte pesado en Durán y queremos comprar Diesel 2 directamente. ¿Qué necesitamos para habilitarnos y en cuánto tiempo sale el código de consumo?",
          created_at: daysAgo(5),
        },
        {
          author_id: luis,
          author_name: "Luis Chávez",
          author_role: "employee",
          body: "Estimado Ricardo, gracias por su interés. Para habilitarse necesitamos el oficio dirigido al Presidente Ejecutivo, el RUC con las direcciones de consumo, la documentación del representante legal y la información técnica de su flota y almacenamiento. El código de consumo lo asigna EP PETROECUADOR una vez completado el expediente. ¿Podría indicarnos el volumen mensual estimado?",
          created_at: hoursAgo(119),
        },
      ],
    },
    {
      t: {
        code: "TK-2026-0004",
        user_id: maria,
        guest_name: null,
        guest_email: null,
        subject: "Reprogramar despacho del 12 de julio",
        category: "Pedidos y despachos",
        priority: "baja",
        status: "resuelto",
        source: "web",
        assigned_to: ana,
        created_at: daysAgo(32),
        updated_at: daysAgo(31),
        closed_at: daysAgo(31),
      },
      msgs: [
        {
          author_id: maria,
          author_name: "María Salazar",
          author_role: "customer",
          body: "La nave llega con un día de retraso. ¿Podemos mover el abastecimiento al 13 de julio?",
          created_at: daysAgo(32),
        },
        {
          author_id: ana,
          author_name: "Ana Vera",
          author_role: "employee",
          body: "Listo, María. El despacho quedó reprogramado para el 13 de julio a las 07:00 en el muelle 3. Coordinación logística ya fue notificada.",
          created_at: daysAgo(31),
        },
      ],
    },
    {
      t: {
        code: "TK-2026-0005",
        user_id: carla,
        guest_name: null,
        guest_email: null,
        subject: "Estado de la solicitud de registro de Pesquera Manta",
        category: "Documentación y permisos",
        priority: "urgente",
        status: "abierto",
        source: "web",
        assigned_to: null,
        created_at: hoursAgo(3),
        updated_at: hoursAgo(3),
        closed_at: null,
      },
      msgs: [
        {
          author_id: carla,
          author_name: "Carla Zambrano",
          author_role: "customer",
          body: "Enviamos la documentación hace dos semanas y nuestra cuenta sigue pendiente de aprobación. Tenemos tres embarcaciones que necesitan abastecerse la próxima semana. ¿Podrían revisar el estado?",
          created_at: hoursAgo(3),
        },
      ],
    },
  ];

  for (const { t, msgs } of tickets) {
    const info = insertTicket.run(t);
    const ticketId = Number(info.lastInsertRowid);
    for (const m of msgs) {
      insertMsg.run({
        ticket_id: ticketId,
        author_id: m.author_id,
        author_name: m.author_name,
        author_role: m.author_role,
        body: m.body,
        internal: m.internal ?? 0,
        created_at: m.created_at,
      });
    }
  }

  /* mensajes del formulario público de contacto */
  const insertContact = db.prepare(`
    INSERT INTO contact_messages (name, email, phone, company, message, handled, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  insertContact.run(
    "Patricia Loor",
    "ploor@ingeniosanmiguel.com",
    "+593 96 220 1180",
    "Ingenio San Miguel",
    "Buenas tardes, quisiera información sobre el suministro de Fuel Oil No. 4 para nuestra caldera durante la zafra. Consumimos alrededor de 30.000 galones mensuales.",
    0,
    hoursAgo(21),
  );
  insertContact.run(
    "Andrés Cedeño",
    "acedeno@remolcadoresdelpacifico.ec",
    "+593 99 771 4402",
    "Remolcadores del Pacífico",
    "Necesito conocer las condiciones para abastecimiento de MDO2 a nuestros remolcadores en el puerto de Guayaquil.",
    1,
    daysAgo(7),
  );

  /* ajustes de la plataforma */
  const settings: Record<string, string> = {
    company_name: "Distrisel",
    company_legal: "Distrisel S.A. — Comercializadora de Combustible del Ecuador",
    tagline: "Combustible para la industria y el mar del Ecuador",
    address: "General Robles 415 y Francisco Segura",
    city: "Guayaquil, Ecuador",
    phone_pbx: "(04) 244 0380 / (04) 234 3168",
    phone_mobile: "099 795 9852",
    fax: "(04) 244 0380 ext. 114",
    email: "ferhing@iclaro.com.ec",
    hours: "Lunes a viernes, 08:00 – 17:00",
    map_lat: "-2.222318",
    map_lng: "-79.887509",
    chatbot_enabled: "1",
    chatbot_name: "Selva",
    chatbot_greeting:
      "¡Hola! Soy Selva, la asistente virtual de Distrisel. Puedo explicarle nuestros productos, ayudarle a elegir el combustible adecuado o guiarle en el proceso para ser cliente. ¿En qué le ayudo?",
    registration_open: "1",
    maintenance_mode: "0",
    support_sla_hours: "24",
  };
  for (const [k, v] of Object.entries(settings)) setSetting(k, v);

  audit({ actorName: "sistema", action: "seed", entity: "platform", detail: "Carga inicial de datos" });
});

seed();

/* ------------------------------------------------------------- analítica -- */

/**
 * Tráfico de ejemplo de los últimos 90 días, para que el panel de analítica
 * tenga algo que enseñar desde el primer arranque. Usa un generador con
 * semilla fija: la demostración sale igual en todas las instalaciones, que es
 * lo que se quiere para enseñarla, y no depende del azar de cada ejecución.
 */
function seedAnalytics(): void {
  let semilla = 20260408;
  /** Generador congruencial: basta para repartir tráfico y es reproducible. */
  const azar = () => {
    semilla = (semilla * 1664525 + 1013904223) % 4294967296;
    return semilla / 4294967296;
  };
  const entre = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1));
  const elegir = <T,>(opciones: [T, number][]): T => {
    const total = opciones.reduce((s, [, peso]) => s + peso, 0);
    let n = azar() * total;
    for (const [valor, peso] of opciones) {
      n -= peso;
      if (n <= 0) return valor;
    }
    return opciones[opciones.length - 1][0];
  };

  const paginas: [string, number][] = [
    ["/", 30],
    ["/productos", 16],
    ["/productos/diesel-2", 12],
    ["/productos/fuel-oil", 9],
    ["/productos/mdo2-nacional", 8],
    ["/contacto", 8],
    ["/servicios", 6],
    ["/preguntas-frecuentes", 5],
    ["/nosotros", 4],
    ["/ingresar", 3],
    ["/registro", 2],
    ["/politica-de-datos", 1],
  ];

  const fuentes: [string, number][] = [
    ["busqueda", 44],
    ["directo", 29],
    ["referencia", 13],
    ["redes", 11],
    ["campana", 3],
  ];

  const referentesPorFuente: Record<string, string[]> = {
    busqueda: ["google.com", "bing.com", "duckduckgo.com"],
    redes: ["facebook.com", "linkedin.com", "instagram.com"],
    referencia: [
      "camaradeindustrias.org.ec",
      "guayaquilpuerto.com",
      "directorionaviero.ec",
      "paginasamarillas.ec",
    ],
    campana: ["google.com"],
    directo: [],
  };

  const dispositivos: [string, number][] = [
    ["escritorio", 57],
    ["movil", 37],
    ["tableta", 6],
  ];

  const insertarVista = db.prepare(`
    INSERT INTO page_views
      (view_id, visit_id, path, source, referrer_host, device, user_id, duration_ms, created_at)
    VALUES (@view_id, @visit_id, @path, @source, @referrer_host, @device, NULL, @duration_ms, @created_at)
  `);

  const DIAS = 90;
  let vistas = 0;

  const cargar = db.transaction(() => {
    for (let d = DIAS - 1; d >= 0; d--) {
      const fecha = new Date(Date.now() - d * 86_400_000);
      const finDeSemana = [0, 6].includes(fecha.getDay());
      // El tráfico B2B cae el fin de semana y crece despacio a lo largo del trimestre.
      const base = finDeSemana ? 14 : 38;
      const tendencia = 1 + ((DIAS - d) / DIAS) * 0.35;
      const visitasDia = Math.max(3, Math.round(base * tendencia * (0.75 + azar() * 0.5)));

      for (let v = 0; v < visitasDia; v++) {
        const visitId = `sem-${d}-${v}`;
        const fuente = elegir(fuentes);
        const hosts = referentesPorFuente[fuente];
        const referrerHost = hosts.length ? hosts[entre(0, hosts.length - 1)] : null;
        const device = elegir(dispositivos);

        // La mayoría mira una o dos páginas; unas pocas visitas recorren el sitio.
        const cuantas = elegir<number>([[1, 46], [2, 24], [3, 15], [4, 9], [5, 6]]);
        // Hora laboral con algo de dispersión.
        const hora = entre(8, 18);
        const minuto = entre(0, 59);

        const vistasVisita = new Set<string>();
        for (let i = 0; i < cuantas; i++) {
          // La primera página es la de entrada; las siguientes, navegación.
          const path = i === 0 && azar() < 0.55 ? "/" : elegir(paginas);
          if (vistasVisita.has(path)) continue;
          vistasVisita.add(path);

          const momento = new Date(fecha);
          momento.setHours(hora, minuto + i * entre(1, 4), entre(0, 59), 0);

          insertarVista.run({
            view_id: `${visitId}-${i}`,
            visit_id: visitId,
            path,
            source: fuente,
            referrer_host: referrerHost,
            device,
            // El tiempo de lectura depende de la página: una ficha técnica
            // retiene mucho más que la portada.
            duration_ms:
              (path.startsWith("/productos/") || path === "/preguntas-frecuentes"
                ? entre(60, 260)
                : entre(15, 110)) * 1000,
            created_at: momento.toISOString().slice(0, 19).replace("T", " "),
          });
          vistas++;
        }
      }
    }
  });

  cargar();
  console.log(`  visitas de ejemplo .. ${vistas} páginas en ${DIAS} días`);
}

seedAnalytics();

/* ---------------------------------------------------------- histórico de -- */

/**
 * Catorce meses de ventas para que la analítica del negocio tenga de qué
 * hablar desde el primer arranque. Mismo generador con semilla fija que la
 * audiencia: reproducible en todas las instalaciones.
 *
 * Refleja cómo funciona el negocio de verdad: la mayoría de los pedidos no
 * entran por el portal sino por teléfono, WhatsApp o una visita del ejecutivo,
 * y los registra alguien del equipo. Los precios se mueven mes a mes, que es lo
 * que hace que estas ventas se coticen caso por caso.
 */
function seedVentas(): void {
  let semilla = 991177;
  const azar = () => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
  };
  const entre = (min: number, max: number) => min + Math.floor(azar() * (max - min + 1));
  const elegir = <T,>(opciones: [T, number][]): T => {
    const total = opciones.reduce((s, [, peso]) => s + peso, 0);
    let n = azar() * total;
    for (const [valor, peso] of opciones) { n -= peso; if (n <= 0) return valor; }
    return opciones[opciones.length - 1][0];
  };

  const uid = (email: string) =>
    (db.prepare("SELECT id FROM users WHERE email = ?").get(email) as { id: number }).id;
  const prod = (slug: string) =>
    db.prepare("SELECT id, unit, min_order FROM products WHERE slug = ?").get(slug) as {
      id: number; unit: string; min_order: number;
    };

  const maria = uid("cliente@navieraguayas.com");
  const jorge = uid("compras@cementoslitoral.com");
  const carla = uid("operaciones@pesqueramanta.com");
  const ana = uid("soporte@distrisel.com.ec");
  const luis = uid("ventas@distrisel.com.ec");

  const diesel = prod("diesel-2");
  const fuel = prod("fuel-oil");
  const mdo = prod("mdo2-nacional");

  /** Cada cliente compra lo suyo, en los volúmenes que le corresponden. */
  const perfiles = [
    {
      user: jorge, ejecutivo: luis,
      direccion: "Km 14.5 vía a Daule, Planta Norte",
      compras: [{ p: fuel, min: 18000, max: 28000, peso: 8 }, { p: diesel, min: 2000, max: 5000, peso: 2 }],
      porMes: 2,
    },
    {
      user: maria, ejecutivo: luis,
      direccion: "Muelle 3, Puerto Marítimo de Guayaquil",
      compras: [{ p: mdo, min: 6000, max: 12000, peso: 7 }, { p: diesel, min: 3000, max: 6000, peso: 3 }],
      porMes: 2,
    },
    {
      user: carla, ejecutivo: ana,
      direccion: "Terminal Pesquero de Manta, Muelle 2",
      compras: [{ p: mdo, min: 4000, max: 9000, peso: 10 }],
      porMes: 1,
    },
  ];

  /** Precio de referencia por galón; se mueve mes a mes. */
  const precioBase: Record<number, number> = {
    [diesel.id]: 2.05, [fuel.id]: 1.42, [mdo.id]: 2.55,
  };

  const canales: [string, number][] = [
    ["telefono", 38], ["whatsapp", 24], ["visita", 16], ["web", 14], ["correo", 8],
  ];

  const insertar = db.prepare(`
    INSERT INTO orders
      (code, user_id, product_id, quantity, unit, delivery_address, delivery_date, notes,
       status, quoted_total, unit_price, channel, created_by, assigned_to, created_at, updated_at)
    VALUES (@code, @user_id, @product_id, @quantity, @unit, @delivery_address, @delivery_date,
            @notes, @status, @quoted_total, @unit_price, @channel, @created_by, @assigned_to,
            @created_at, @updated_at)
  `);

  const MESES = 14;
  const hoy = new Date();
  let n = 0;
  let secuencia = 100; // los códigos SC-…-0001..0004 ya los usó la siembra base

  const cargar = db.transaction(() => {
    for (let m = MESES - 1; m >= 0; m--) {
      const mes = new Date(hoy.getFullYear(), hoy.getMonth() - m, 1);
      // Deriva de precio: ±6 % alrededor de la referencia, con tendencia suave.
      const deriva = 1 + (azar() - 0.45) * 0.12 + ((MESES - m) / MESES) * 0.04;

      for (const perfil of perfiles) {
        const cuantos = perfil.porMes + (azar() < 0.35 ? 1 : 0);
        for (let i = 0; i < cuantos; i++) {
          const compra = elegir(perfil.compras.map((c) => [c, c.peso] as [typeof c, number]));
          const cantidad = Math.round(entre(compra.min, compra.max) / 100) * 100;
          const precio = Math.round(precioBase[compra.p.id] * deriva * 10000) / 10000;
          const total = Math.round(cantidad * precio * 100) / 100;

          const dia = entre(1, 27);
          const creado = new Date(mes.getFullYear(), mes.getMonth(), dia, entre(8, 17), entre(0, 59));
          if (creado > hoy) continue;

          const diasDesde = Math.floor((hoy.getTime() - creado.getTime()) / 86_400_000);
          // Lo antiguo ya se entregó; lo reciente sigue en camino. Alguna se cae.
          const status =
            azar() < 0.06 ? "cancelado"
            : diasDesde > 45 ? "entregado"
            : diasDesde > 20 ? elegir([["entregado", 7], ["despachado", 3]])
            : diasDesde > 8 ? elegir([["despachado", 4], ["confirmado", 6]])
            : elegir([["confirmado", 4], ["cotizado", 4], ["pendiente", 2]]);

          const sinCotizar = status === "pendiente";
          const canal = elegir(canales);
          // Lo que entra por el portal lo registra el propio cliente.
          const registradoPor = canal === "web" ? null : perfil.ejecutivo;

          const actualizado = new Date(
            creado.getTime() + entre(4, 96) * 3_600_000,
          );

          secuencia++;
          insertar.run({
            code: `SC-${mes.getFullYear()}-${String(secuencia).padStart(4, "0")}`,
            user_id: perfil.user,
            product_id: compra.p.id,
            quantity: cantidad,
            unit: compra.p.unit,
            delivery_address: perfil.direccion,
            delivery_date: new Date(creado.getTime() + entre(3, 12) * 86_400_000)
              .toISOString().slice(0, 10),
            notes: "",
            status,
            quoted_total: sinCotizar ? null : total,
            unit_price: sinCotizar ? null : precio,
            channel: canal,
            created_by: registradoPor,
            assigned_to: perfil.ejecutivo,
            created_at: creado.toISOString().slice(0, 19).replace("T", " "),
            updated_at: (actualizado > hoy ? creado : actualizado)
              .toISOString().slice(0, 19).replace("T", " "),
          });
          n++;
        }
      }
    }
  });

  cargar();
  console.log(`  ventas de ejemplo ... ${n} solicitudes en ${MESES} meses`);
}

seedVentas();
seedFotosEquipos();

/**
 * Las fotografías de los equipos que vienen con el repositorio.
 *
 * Se cargan en la base porque es de ahí de donde las sirve la plataforma, y así
 * `npm run db:reset` devuelve las originales después de que alguien las haya
 * cambiado desde administración.
 */
function seedFotosEquipos() {
  const carpeta = path.resolve(process.cwd(), "seed", "equipos");
  if (!existsSync(carpeta)) return;

  const guardar = db.prepare(
    `INSERT INTO equipment_photos (key, mime, bytes, updated_by)
     VALUES (?, 'image/jpeg', ?, 'semilla')
     ON CONFLICT(key) DO NOTHING`,
  );
  let n = 0;
  for (const archivo of readdirSync(carpeta)) {
    if (!archivo.endsWith(".jpg")) continue;
    const clave = path.parse(archivo).name;
    if (guardar.run(clave, readFileSync(path.join(carpeta, archivo))).changes) n++;
  }
  if (n) console.log(`  fotografías de equipos: ${n}`);
}

const count = (t: string) =>
  (db.prepare(`SELECT COUNT(*) AS n FROM ${t}`).get() as { n: number }).n;

console.log(`
Base de datos creada correctamente.

  productos ............ ${count("products")}
  usuarios ............. ${count("users")}
  preferencias ......... ${count("preferences")}
  pedidos .............. ${count("orders")}
  tickets .............. ${count("tickets")}
  mensajes de ticket ... ${count("ticket_messages")}
  preguntas frecuentes . ${count("faqs")}
  mensajes de contacto . ${count("contact_messages")}
  fotos de equipos ..... ${count("equipment_photos")}

Cuentas de demostración
  Administrador  admin@distrisel.com.ec        Admin2026!
  Empleado       soporte@distrisel.com.ec      Soporte2026!
  Empleado       ventas@distrisel.com.ec       Ventas2026!
  Cliente        cliente@navieraguayas.com     Cliente2026!
  Cliente        compras@navieraguayas.com     Cliente2026!   (misma empresa)
  Cliente        compras@cementoslitoral.com   Cliente2026!
`);
