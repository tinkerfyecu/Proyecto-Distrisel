/**
 * Fuente única de los datos de la demostración.
 *
 * De aquí salen dos cosas: los documentos que se cargan en el almacén del
 * artefacto (docs/*.json, vía write_db) y la copia de respaldo que se incrusta
 * en la página para que el sitio público nunca se vea vacío si el almacén no
 * está disponible en una vista concreta. Al venir del mismo objeto no pueden
 * quedar desincronizados.
 *
 * Las marcas de tiempo sembradas se guardan como `h` — horas antes del momento
 * en que se mira la página — y no como fechas absolutas: así la demostración
 * no envejece («hace 2 días» sigue diciendo «hace 2 días» dentro de un mes).
 * Lo que crean las personas que usan la demostración sí lleva fecha absoluta.
 */

import { DESTACADOS_PORTADA, PRODUCTOS_INICIALES, SECTORES_CATALOGO } from "../src/lib/catalogo-inicial.ts";
import { hojaSeguridad } from "../src/lib/hojas-seguridad.ts";
import { PREDEFINIDAS_INICIALES } from "../src/lib/mesa/predefinidas-iniciales.ts";

// El catálogo es el mismo de la plataforma (src/lib/catalogo-inicial.ts), sin
// copiarlo: la revisión de contenido de Distrisel se aplica a los dos a la vez.
// La demostración es un solo archivo sin servidor, así que la hoja de
// seguridad enlaza a la original en EP PETROECUADOR en vez de a una copia.
export const products = PRODUCTOS_INICIALES.map((p) => {
  const hoja = hojaSeguridad(p.hoja_seguridad);
  return {
    ...p,
    id: p.slug,
    active: 1,
    hoja: hoja ? { titulo: hoja.titulo, url: hoja.origen, paginas: hoja.paginas, version: hoja.version } : null,
  };
});

export { SECTORES_CATALOGO, DESTACADOS_PORTADA };

export const users = [
  {
    id: "u-admin",
    email: "admin@distrisel.com.ec",
    name: "Fernando Hidalgo",
    role: "admin",
    company: "Distrisel S.A.",
    ruc: "0990123456001",
    phone: "+593 4 244 0380",
    job_title: "Presidente Ejecutivo",
    status: "active",
    h: 24 * 400,
  },
  {
    id: "u-ana",
    email: "soporte@distrisel.com.ec",
    name: "Ana Vera",
    role: "employee",
    company: "Distrisel S.A.",
    ruc: null,
    phone: "+593 4 234 3168",
    job_title: "Analista de Servicio al Cliente",
    status: "active",
    h: 24 * 380,
  },
  {
    id: "u-luis",
    email: "ventas@distrisel.com.ec",
    name: "Luis Chávez",
    role: "employee",
    company: "Distrisel S.A.",
    ruc: null,
    phone: "+593 4 234 3168 ext. 112",
    job_title: "Ejecutivo Comercial",
    status: "active",
    h: 24 * 365,
  },
  {
    id: "u-maria",
    email: "cliente@navieraguayas.com",
    name: "María Salazar",
    role: "customer",
    company: "Naviera Guayas S.A.",
    ruc: "0991234567001",
    phone: "+593 99 812 4471",
    job_title: "Jefa de Operaciones",
    status: "active",
    h: 24 * 210,
    prefs: {
      default_product: "diesel-2-nacional",
      delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
      city: "Guayaquil",
      contact_person: "María Salazar",
      contact_phone: "+593 99 812 4471",
      sector: "Naviero / marítimo",
      notify_email: 1,
      notify_price: 1,
      notify_marketing: 0,
    },
  },
  {
    id: "u-jorge",
    email: "compras@cementoslitoral.com",
    name: "Jorge Peñafiel",
    role: "customer",
    company: "Cementos del Litoral C.A.",
    ruc: "0992345678001",
    phone: "+593 98 445 2210",
    job_title: "Jefe de Compras",
    status: "active",
    h: 24 * 160,
    prefs: {
      default_product: "fuel-oil",
      delivery_address: "Km 14.5 vía a Daule, Planta Norte",
      city: "Guayaquil",
      contact_person: "Jorge Peñafiel",
      contact_phone: "+593 98 445 2210",
      sector: "Industrial",
      notify_email: 1,
      notify_price: 1,
      notify_marketing: 1,
    },
  },
  {
    id: "u-carla",
    email: "operaciones@pesqueramanta.com",
    name: "Carla Zambrano",
    role: "customer",
    company: "Pesquera Manta S.A.",
    ruc: "1391234567001",
    phone: "+593 99 003 7788",
    job_title: "Coordinadora de Flota",
    status: "pending",
    h: 24 * 16,
    prefs: {
      default_product: "diesel-2-nacional",
      delivery_address: "Terminal Pesquero de Manta, Muelle 2",
      city: "Manta",
      contact_person: "Carla Zambrano",
      contact_phone: "+593 99 003 7788",
      sector: "Pesquero",
      notify_email: 1,
      notify_price: 0,
      notify_marketing: 0,
    },
  },
];

const faqPairs = [
  [
    "Ser cliente",
    "¿Cómo puedo convertirme en cliente de Distrisel?",
    "Debe presentar un oficio dirigido al Presidente Ejecutivo de la Comercializadora expresando su interés de adquirir combustibles, indicando los productos requeridos, los volúmenes promedio mensuales y el uso que se les dará. Junto al oficio se adjunta la documentación de persona natural o jurídica según corresponda. Una vez cumplidos los requisitos, Distrisel solicita a EP PETROECUADOR la asignación de su código de consumo.",
  ],
  [
    "Ser cliente",
    "¿Qué documentos necesita una persona natural?",
    "Registro Único de Contribuyentes (RUC) indicando la dirección de la matriz y las direcciones de consumo; cédula de ciudadanía y certificado de votación; nombre del propietario con números de teléfono y fax; dirección del cliente y del lugar de consumo; e información técnica: capacidad de almacenamiento y detalle de la maquinaria con número de serie, marca y consumo de combustible por hora y por día.",
  ],
  [
    "Ser cliente",
    "¿Qué documentos necesita una persona jurídica?",
    "Copia del nombramiento del Representante Legal registrado en la Superintendencia de Compañías; copia de su cédula de identidad; Registro Único de Contribuyentes indicando la dirección de la matriz y las direcciones de consumo; copia de las escrituras de constitución de la empresa; e información técnica: capacidad de almacenamiento y detalle de la maquinaria con número de serie, marca y consumo por hora y por día.",
  ],
  [
    "Ser cliente",
    "¿Qué permisos habilitantes debo incluir?",
    "Debe incluir todos los permisos habilitantes vigentes solicitados por los entes de control según el segmento al que corresponda: por ejemplo, Autorización de Catastro Industrial, permiso de pesca, permiso de tráfico o matrículas de armador. También debe indicar el nombre de la persona delegada por la empresa para el trámite, con sus números de contacto y correo electrónico.",
  ],
  [
    "Productos",
    "¿Qué productos comercializa Distrisel?",
    "Vendemos combustibles para dos sectores. Al sector industrial: Diesel 2 Industrial, Diesel 2 Camaronero, Diesel Premium Industrial, Diesel Premium Camaronero, Gasolina Extra con Etanol Industrial y Camaronero, y Fuel Oil. Al sector naviero: Diesel 2 Nacional, Diesel Premium Marino o Nacional, Diesel 2 Pesquero y Diesel 2 Atunero. La ficha de cada producto, en la sección Productos, tiene su hoja de seguridad de EP PETROECUADOR.",
  ],
  [
    "Productos",
    "¿Qué producto conviene a una caldera industrial?",
    "Para generación de vapor se utilizan tanto Diesel 2 como Fuel Oil. El Fuel Oil resulta más económico por unidad de energía y es habitual en industria pesada como cementeras e ingenios azucareros, pero exige precalentamiento para su bombeo. El Diesel 2 simplifica el manejo y es preferible cuando no se dispone de sistema de precalentamiento. Nuestro equipo técnico puede evaluar su instalación y recomendar la mejor opción.",
  ],
  [
    "Productos",
    "¿Qué es el IFO y cómo se prepara?",
    "El IFO (Intermediate Fuel Oil) es el combustible que utiliza el sector naviero internacional para el consumo de máquinas principales. Se obtiene diluyendo Fuel Oil con Diesel 1 o Diesel 2 hasta alcanzar la viscosidad requerida por el motor. Distrisel brinda asesoría técnica para definir la mezcla adecuada.",
  ],
  [
    "Pedidos",
    "¿Cuál es el volumen mínimo de pedido?",
    "El volumen mínimo depende del producto y de la modalidad de entrega. De forma referencial: 1.000 galones para Diesel 2, 2.000 galones para el diesel naviero nacional y 4.000 galones para Fuel Oil; en los demás productos se acuerda al cotizar. Los clientes registrados pueden solicitar una cotización desde su panel y nuestro equipo comercial confirma disponibilidad y condiciones.",
  ],
  [
    "Pedidos",
    "¿Cómo solicito una cotización?",
    "Si ya es cliente registrado, ingrese a su panel y use la opción «Nueva solicitud» indicando producto, volumen, dirección de entrega y fecha deseada. Recibirá la cotización a través de la misma plataforma. Si aún no es cliente, escríbanos desde la página de contacto y le indicaremos el proceso de habilitación.",
  ],
  [
    "Facturación",
    "¿Distrisel emite factura electrónica?",
    "Sí. Distrisel emite comprobantes electrónicos conforme a la normativa del SRI. Los clientes registrados pueden consultar y descargar sus comprobantes desde el portal, y reciben una copia en el correo electrónico registrado en sus preferencias.",
  ],
  [
    "Soporte",
    "¿Cómo contacto al equipo de soporte?",
    "Puede abrir un ticket desde su panel de cliente, escribirnos desde la página de contacto o conversar con nuestro asistente virtual. Si el asistente no resuelve su consulta, la deriva automáticamente a un ejecutivo humano creando un ticket con todo el historial de la conversación.",
  ],
  [
    "Soporte",
    "¿Dónde están ubicados y cuál es su horario?",
    "Nuestras oficinas están en General Robles 415 y Francisco Segura, Guayaquil, Ecuador. Atendemos de lunes a viernes de 08:00 a 17:00. PBX: (04) 244 0380 / (04) 234 3168. Celular: 099 795 9852. Correo: ferhing@iclaro.com.ec.",
  ],
  [
    "Empresa",
    "¿Cuál es la misión de Distrisel?",
    "Somos una comercializadora de combustibles, con un equipo profesional, que asume el compromiso de distribuir nuestros productos al sector industrial y naviero del Ecuador de una manera responsable.",
  ],
  [
    "Empresa",
    "¿Qué servicios adicionales ofrecen?",
    "Además de la venta de combustible brindamos asesoría técnica, coordinación logística de despachos y acompañamiento en los trámites ante los entes de control. También ofrecemos facturación electrónica y acceso al sistema de gestión para clientes.",
  ],
];

export const faqs = faqPairs.map(([category, question, answer], i) => ({
  id: `faq-${String(i + 1).padStart(2, "0")}`,
  category,
  question,
  answer,
  active: 1,
  sort_order: (i + 1) * 10,
}));

export const ordersBase = [
  {
    id: "SC-2026-0001",
    code: "SC-2026-0001",
    user_id: "u-maria",
    product_id: "diesel-2-nacional",
    quantity: 8000,
    unit: "galón",
    delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
    delivery_in_days: 7,
    notes: "Abastecimiento a costado de buque, motonave «Santa Elena».",
    status: "cotizado",
    quoted_total: 24800,
    assigned_to: "u-luis",
    h: 24 * 6,
    updated_h: 24 * 5,
  },
  {
    id: "SC-2026-0002",
    code: "SC-2026-0002",
    user_id: "u-jorge",
    product_id: "fuel-oil",
    quantity: 25000,
    unit: "galón",
    delivery_address: "Km 14.5 vía a Daule, Planta Norte",
    delivery_in_days: 9,
    notes: "Descarga en tanque 2. Requiere precalentamiento a 60 °C.",
    status: "confirmado",
    quoted_total: 61250,
    assigned_to: "u-luis",
    h: 24 * 10,
    updated_h: 24 * 4,
  },
  {
    id: "SC-2026-0003",
    code: "SC-2026-0003",
    user_id: "u-maria",
    product_id: "diesel-2-industrial",
    quantity: 4000,
    unit: "galón",
    delivery_address: "Muelle 3, Puerto Marítimo de Guayaquil",
    delivery_in_days: 14,
    notes: "Para preparación de IFO junto al Fuel Oil del despacho anterior.",
    status: "pendiente",
    quoted_total: null,
    assigned_to: null,
    h: 20,
    updated_h: 20,
  },
  {
    id: "SC-2026-0004",
    code: "SC-2026-0004",
    user_id: "u-jorge",
    product_id: "fuel-oil",
    quantity: 25000,
    unit: "galón",
    delivery_address: "Km 14.5 vía a Daule, Planta Norte",
    delivery_in_days: -27,
    notes: "Despacho mensual programado.",
    status: "entregado",
    quoted_total: 60500,
    assigned_to: "u-luis",
    h: 24 * 34,
    updated_h: 24 * 27,
  },
];

/* --------------------------------------------------- histórico de ventas -- */

/**
 * Catorce meses de ventas para que la analítica del negocio tenga de qué
 * hablar. Se generan con un generador de semilla fija —el archivo sale idéntico
 * en cada compilación— y con antigüedad en horas en vez de fechas absolutas,
 * para que la demostración no envejezca.
 *
 * Refleja cómo entra el negocio de verdad: la mayoría de los pedidos no llegan
 * por el portal sino por teléfono, WhatsApp o una visita del ejecutivo.
 */
function generarVentas() {
  let semilla = 991177;
  const azar = () => {
    semilla = (semilla * 1103515245 + 12345) % 2147483648;
    return semilla / 2147483648;
  };
  const entre = (min, max) => min + Math.floor(azar() * (max - min + 1));
  const elegir = (opciones) => {
    const total = opciones.reduce((s, [, peso]) => s + peso, 0);
    let n = azar() * total;
    for (const [valor, peso] of opciones) { n -= peso; if (n <= 0) return valor; }
    return opciones[opciones.length - 1][0];
  };

  const perfiles = [
    {
      user: "u-jorge", ejecutivo: "u-luis",
      direccion: "Km 14.5 vía a Daule, Planta Norte",
      compras: [["fuel-oil", 18000, 28000, 8], ["diesel-2-industrial", 2000, 5000, 2]],
      porMes: 2,
    },
    {
      user: "u-maria", ejecutivo: "u-luis",
      direccion: "Muelle 3, Puerto Marítimo de Guayaquil",
      compras: [["diesel-2-nacional", 6000, 12000, 7], ["diesel-2-industrial", 3000, 6000, 3]],
      porMes: 2,
    },
    {
      user: "u-carla", ejecutivo: "u-ana",
      direccion: "Terminal Pesquero de Manta, Muelle 2",
      compras: [["diesel-2-nacional", 4000, 9000, 10]],
      porMes: 1,
    },
  ];

  const precioBase = { "diesel-2-industrial": 2.05, "fuel-oil": 1.42, "diesel-2-nacional": 2.55 };
  const canales = [["telefono", 38], ["whatsapp", 24], ["visita", 16], ["web", 14], ["correo", 8]];

  const MESES = 14;
  const salida = [];
  let secuencia = 100;

  for (let m = MESES - 1; m >= 0; m--) {
    const deriva = 1 + (azar() - 0.45) * 0.12 + ((MESES - m) / MESES) * 0.04;
    for (const perfil of perfiles) {
      const cuantos = perfil.porMes + (azar() < 0.35 ? 1 : 0);
      for (let i = 0; i < cuantos; i++) {
        const [slug, min, max] = elegir(perfil.compras.map((c) => [c, c[3]]));
        const cantidad = Math.round(entre(min, max) / 100) * 100;
        const precio = Math.round(precioBase[slug] * deriva * 10000) / 10000;

        // Antigüedad: un punto cualquiera dentro de ese mes, en horas.
        const h = m * 730 + entre(0, 700);
        const dias = h / 24;
        const status =
          azar() < 0.06 ? "cancelado"
          : dias > 45 ? "entregado"
          : dias > 20 ? elegir([["entregado", 7], ["en_ruta", 3]])
          : dias > 8 ? elegir([["en_ruta", 4], ["confirmado", 6]])
          : elegir([["confirmado", 4], ["cotizado", 4], ["pendiente", 2]]);

        const sinCotizar = status === "pendiente";
        const canal = elegir(canales);
        secuencia++;

        salida.push({
          id: `SC-H-${secuencia}`,
          code: `SC-H-${String(secuencia).padStart(4, "0")}`,
          user_id: perfil.user,
          product_id: slug,
          quantity: cantidad,
          unit: "galón",
          delivery_address: perfil.direccion,
          delivery_in_days: -Math.round(dias) + entre(3, 12),
          notes: "",
          status,
          quoted_total: sinCotizar ? null : Math.round(cantidad * precio * 100) / 100,
          unit_price: sinCotizar ? null : precio,
          channel: canal,
          // Lo que entra por el portal lo registra el propio cliente.
          created_by: canal === "web" ? null : perfil.ejecutivo,
          assigned_to: perfil.ejecutivo,
          h,
          updated_h: Math.max(0, h - entre(4, 96)),
        });
      }
    }
  }
  return salida;
}

/** Las cuatro de la siembra base, con canal y precio, más el histórico. */
export const orders = [
  ...ordersBase.map((o, i) => ({
    ...o,
    channel: ["web", "telefono", "web", "visita"][i] ?? "web",
    unit_price: o.quoted_total ? Math.round((o.quoted_total / o.quantity) * 10000) / 10000 : null,
    created_by: ["web", "telefono", "web", "visita"][i] === "web" ? null : o.assigned_to,
  })),
  ...generarVentas(),
];

export const tickets = [
  {
    id: "TK-2026-0001",
    code: "TK-2026-0001",
    user_id: "u-maria",
    guest_name: null,
    guest_email: null,
    subject: "Certificado de calidad del último despacho de diesel naviero",
    category: "Calidad de producto",
    priority: "media",
    status: "en_progreso",
    source: "web",
    canal: "portal",
    assigned_to: "u-ana",
    h: 24 * 4,
    updated_h: 24 * 3,
  },
  {
    id: "TK-2026-0002",
    code: "TK-2026-0002",
    user_id: "u-jorge",
    guest_name: null,
    guest_email: null,
    subject: "Error al descargar comprobante electrónico de julio",
    category: "Facturación electrónica",
    priority: "alta",
    status: "abierto",
    source: "web",
    canal: "portal",
    assigned_to: null,
    h: 24 * 2,
    updated_h: 24 * 2,
  },
  {
    id: "TK-2026-0003",
    code: "TK-2026-0003",
    user_id: null,
    guest_name: "Ricardo Mendoza",
    guest_email: "rmendoza@camaroneradelsur.ec",
    subject: "Requisitos para habilitarnos como cliente industrial",
    category: "Documentación y permisos",
    priority: "media",
    status: "esperando_cliente",
    source: "chatbot",
    canal: "asistente",
    assigned_to: "u-luis",
    h: 24 * 5,
    updated_h: 119,
  },
  {
    id: "TK-2026-0004",
    code: "TK-2026-0004",
    user_id: "u-maria",
    guest_name: null,
    guest_email: null,
    subject: "Reprogramar despacho de la motonave Santa Elena",
    category: "Pedidos y despachos",
    priority: "baja",
    status: "resuelto",
    source: "web",
    canal: "portal",
    assigned_to: "u-ana",
    h: 24 * 32,
    updated_h: 24 * 31,
  },
  {
    id: "TK-2026-0005",
    code: "TK-2026-0005",
    user_id: "u-carla",
    guest_name: null,
    guest_email: null,
    subject: "Estado de la solicitud de registro de Pesquera Manta",
    category: "Documentación y permisos",
    priority: "urgente",
    status: "abierto",
    source: "web",
    canal: "portal",
    assigned_to: null,
    h: 3,
    updated_h: 3,
  },
  // Un WhatsApp que nadie ha atendido: lo que la campana enseña en «Pendiente ahora».
  {
    id: "TK-2026-0006",
    code: "TK-2026-0006",
    user_id: null,
    guest_name: "Héctor Villamar",
    guest_email: null,
    guest_phone: "+593991234567",
    subject: "WhatsApp: ¿Despachan Diesel 2 a costado de buque en Manta?",
    category: "General",
    priority: "media",
    status: "abierto",
    source: "telefono",
    canal: "whatsapp",
    assigned_to: null,
    h: 1,
    updated_h: 0.8,
  },
  // Los mensajes del formulario de contacto son tickets del canal «Web».
  {
    id: "TK-2026-0007",
    code: "TK-2026-0007",
    user_id: null,
    guest_name: "Patricia Loor",
    guest_email: "ploor@ingeniosanmiguel.com",
    guest_phone: "+593 96 220 1180",
    guest_company: "Ingenio San Miguel",
    subject: "Suministro de Fuel Oil para la caldera durante la zafra",
    category: "General",
    priority: "media",
    status: "abierto",
    source: "web",
    canal: "contacto",
    assigned_to: null,
    h: 21,
    updated_h: 21,
  },
  {
    id: "TK-2026-0008",
    code: "TK-2026-0008",
    user_id: null,
    guest_name: "Andrés Cedeño",
    guest_email: "acedeno@remolcadoresdelpacifico.ec",
    guest_phone: "+593 99 771 4402",
    guest_company: "Remolcadores del Pacífico",
    subject: "Condiciones de abastecimiento de diesel naviero para remolcadores",
    category: "General",
    priority: "media",
    status: "resuelto",
    source: "web",
    canal: "contacto",
    assigned_to: "u-luis",
    h: 24 * 7,
    updated_h: 24 * 6,
  },
];

const msgRows = [
  [
    "TK-2026-0001",
    "u-maria",
    "María Salazar",
    "customer",
    "Buenos días. Necesitamos el certificado de calidad del despacho de la semana pasada para presentarlo en la inspección de la nave. ¿Me lo pueden enviar hoy?",
    0,
    24 * 4,
  ],
  [
    "TK-2026-0001",
    "u-ana",
    "Ana Vera",
    "employee",
    "Buenos días, María. Confirmo la recepción de su solicitud. Estoy pidiendo el certificado al laboratorio y se lo adjunto en el transcurso del día.",
    0,
    95,
  ],
  [
    "TK-2026-0001",
    "u-ana",
    "Ana Vera",
    "employee",
    "Nota interna: el laboratorio confirma que el análisis está listo, falta la firma del responsable técnico. Seguimiento para mañana.",
    1,
    88,
  ],
  [
    "TK-2026-0001",
    "u-maria",
    "María Salazar",
    "customer",
    "Gracias Ana. La inspección quedó reprogramada para el lunes, así que tenemos algo más de margen.",
    0,
    24 * 3,
  ],
  [
    "TK-2026-0002",
    "u-jorge",
    "Jorge Peñafiel",
    "customer",
    "Al intentar descargar el comprobante de la factura del último despacho el sistema devuelve un error. Necesitamos el XML y el PDF para el cierre contable de este mes.",
    0,
    24 * 2,
  ],
  [
    "TK-2026-0003",
    null,
    "Ricardo Mendoza",
    "visitor",
    "Consulta derivada del asistente virtual.\n\nSomos una camaronera en Durán y queremos comprar Diesel 2 directamente. ¿Qué necesitamos para habilitarnos y en cuánto tiempo sale el código de consumo?",
    0,
    24 * 5,
  ],
  [
    "TK-2026-0003",
    "u-luis",
    "Luis Chávez",
    "employee",
    "Estimado Ricardo, gracias por su interés. Para habilitarse necesitamos el oficio dirigido al Presidente Ejecutivo, el RUC con las direcciones de consumo, la documentación del representante legal y la información técnica de su flota y almacenamiento. El código de consumo lo asigna EP PETROECUADOR una vez completado el expediente. ¿Podría indicarnos el volumen mensual estimado?",
    0,
    119,
  ],
  [
    "TK-2026-0004",
    "u-maria",
    "María Salazar",
    "customer",
    "La nave llega con un día de retraso. ¿Podemos mover el abastecimiento veinticuatro horas?",
    0,
    24 * 32,
  ],
  [
    "TK-2026-0004",
    "u-ana",
    "Ana Vera",
    "employee",
    "Listo, María. El despacho quedó reprogramado para el día siguiente a las 07:00 en el muelle 3. Coordinación logística ya fue notificada.",
    0,
    24 * 31,
  ],
  [
    "TK-2026-0005",
    "u-carla",
    "Carla Zambrano",
    "customer",
    "Enviamos la documentación hace dos semanas y nuestra cuenta sigue pendiente de aprobación. Tenemos tres embarcaciones que necesitan abastecerse la próxima semana. ¿Podrían revisar el estado?",
    0,
    3,
  ],
  [
    "TK-2026-0006",
    null,
    "Héctor Villamar",
    "visitor",
    "Buenas tardes. Tenemos una flota pesquera de cuatro barcos en Manta. ¿Ustedes despachan Diesel 2 a costado de buque? ¿Qué requisitos necesitamos para comprarles?",
    0,
    1,
    "whatsapp",
  ],
  ["TK-2026-0006", null, "Héctor Villamar", "visitor", "Consumimos unos 20.000 galones al mes entre los cuatro.", 0, 0.8, "whatsapp"],
  [
    "TK-2026-0007",
    null,
    "Patricia Loor",
    "visitor",
    "Buenas tardes, quisiera información sobre el suministro de Fuel Oil para nuestra caldera durante la zafra. Consumimos alrededor de 30.000 galones mensuales.",
    0,
    21,
    "web",
  ],
  [
    "TK-2026-0008",
    null,
    "Andrés Cedeño",
    "visitor",
    "Necesito conocer las condiciones para abastecimiento de diesel naviero a nuestros remolcadores en el puerto de Guayaquil.",
    0,
    24 * 7,
    "web",
  ],
  [
    "TK-2026-0008",
    "u-luis",
    "Luis Chávez",
    "employee",
    "Estimado Andrés, gracias por escribirnos. Abastecemos a costado de buque en el puerto de Guayaquil con el Diesel 2 Nacional. Para cotizarle necesitamos el volumen mensual estimado, el muelle habitual y la frecuencia de despacho. Con eso le preparamos la oferta y le explicamos los requisitos para habilitarse como cliente.",
    0,
    24 * 6,
    "correo",
  ],
];

export const ticket_messages = msgRows.map(
  ([ticket, author_id, author_name, author_role, body, internal, h, via], i) => ({
    id: `msg-${String(i + 1).padStart(3, "0")}`,
    ticket,
    author_id,
    author_name,
    author_role,
    body,
    internal,
    // Por dónde viajó; el primero de un caso del asistente es su transcripción.
    via: via ?? (ticket === "TK-2026-0003" && author_role === "visitor" ? "asistente" : "portal"),
    h,
  }),
);

// Los mensajes del formulario ya no tienen bandeja aparte: son tickets del canal
// «Web» (TK-2026-0007 y 0008, arriba).

/** Las respuestas predefinidas de la mesa de ayuda: las mismas que la plataforma. */
export const predefinidas = PREDEFINIDAS_INICIALES.map((p, i) => ({
  id: `pre-${i + 1}`,
  ...p,
  h: 24 * (30 - i),
}));

/** Los avisos de la campana con que empieza cada persona del equipo. */
export const notificaciones = ["u-admin", "u-ana", "u-luis"].flatMap((usuario) => [
  { id: `av-${usuario}-1`, user_id: usuario, evento: "ticket_nuevo", titulo: "Nuevo ticket TK-2026-0007 (Web)",
    cuerpo: "Suministro de Fuel Oil para la caldera durante la zafra", enlace: "/portal/tickets/TK-2026-0007", leida: 0, h: 21 },
  { id: `av-${usuario}-2`, user_id: usuario, evento: "ticket_nuevo", titulo: "Nuevo ticket TK-2026-0005 (Portal)",
    cuerpo: "Estado de la solicitud de registro de Pesquera Manta", enlace: "/portal/tickets/TK-2026-0005", leida: 0, h: 3 },
  { id: `av-${usuario}-3`, user_id: usuario, evento: "whatsapp_nuevo", titulo: "Nuevo WhatsApp de Héctor Villamar sin atender",
    cuerpo: "¿Despachan Diesel 2 a costado de buque en Manta?", enlace: "/portal/tickets/TK-2026-0006", leida: 0, h: 1 },
]);

export const settings = {
  id: "app",
  company_name: "Distrisel",
  company_legal: "Distrisel S.A. — Comercializadora de Combustible del Ecuador",
  tagline: "Combustible para el sector industrial y naviero nacional del Ecuador",
  address: "General Robles 415 y Francisco Segura",
  city: "Guayaquil, Ecuador",
  phone_pbx: "(04) 244 0380 / (04) 234 3168",
  phone_mobile: "099 795 9852",
  email: "ferhing@iclaro.com.ec",
  hours: "Lunes a viernes, 08:00 – 17:00",
  chatbot_enabled: 1,
  chatbot_name: "Selva",
  chatbot_greeting:
    "¡Hola! Soy Selva, la asistente virtual de Distrisel. Puedo explicarle nuestros productos, ayudarle a elegir el combustible adecuado o guiarle en el proceso para ser cliente. ¿En qué le ayudo?",
  registration_open: 1,
  support_sla_hours: 24,
};

export const audit_log = [
  {
    id: "log-001",
    actor_name: "sistema",
    action: "seed",
    entity: "platform",
    detail: "Carga inicial de datos de demostración",
    h: 24 * 40,
  },
  {
    id: "log-002",
    actor_name: "Fernando Hidalgo",
    action: "ajustes.actualizar",
    entity: "settings",
    detail: "Horario de atención y teléfono celular",
    h: 24 * 12,
  },
  {
    id: "log-003",
    actor_name: "Luis Chávez",
    action: "pedido.cotizar",
    entity: "order",
    detail: "SC-2026-0002 cotizado en USD 61.250,00",
    h: 24 * 4,
  },
  {
    id: "log-004",
    actor_name: "Ana Vera",
    action: "ticket.tomar",
    entity: "ticket",
    detail: "TK-2026-0001 asignado a Ana Vera",
    h: 95,
  },
];

export const DATA = {
  products,
  users,
  faqs,
  orders,
  tickets,
  ticket_messages,
  predefinidas,
  notificaciones,
  audit_log,
  settings,
};
