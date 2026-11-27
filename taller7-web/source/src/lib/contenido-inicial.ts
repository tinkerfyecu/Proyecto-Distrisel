/**
 * El contenido de Distrisel con que empieza cualquier base: las preguntas
 * frecuentes y los ajustes de la empresa. El catálogo está en
 * `catalogo-inicial.ts` y las respuestas predefinidas en
 * `mesa/predefinidas-iniciales.ts`.
 *
 * Lo siembran la base de lanzamiento (`scripts/produccion.mjs`) y la de
 * demostración (`scripts/seed.ts`), las dos con `scripts/contenido.mjs`: antes
 * vivía dentro de la siembra de demostración, y preparar una base para publicar
 * obligaba a sembrar también las cuentas de muestra y borrarlas después.
 * Después de sembrar, el contenido es de administración: no se vuelve a
 * escribir desde aquí.
 */

export const PREGUNTAS_INICIALES: { category: string; question: string; answer: string }[] = [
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
      "Vendemos combustibles para dos sectores. Al sector industrial: Diesel 2 Industrial, Diesel 2 Camaronero, Diesel Premium Industrial, Diesel Premium Camaronero, Gasolina Extra con Etanol Industrial y Camaronero, y Fuel Oil. Al sector naviero: Diesel 2 Nacional, Diesel Premium Marino o Nacional, Diesel 2 Pesquero y Diesel 2 Atunero. La ficha de cada producto, en la sección Productos, tiene su hoja de seguridad de EP PETROECUADOR.",
  },
  {
    category: "Productos",
    question: "¿Qué producto conviene a una caldera industrial?",
    answer:
      "Para generación de vapor se utilizan tanto Diesel 2 como Fuel Oil. El Fuel Oil resulta más económico por unidad de energía y es habitual en industria pesada como cementeras e ingenios azucareros, pero exige precalentamiento para su bombeo. El Diesel 2 simplifica el manejo y es preferible cuando no se dispone de sistema de precalentamiento. Nuestro equipo técnico puede evaluar su instalación y recomendar la mejor opción.",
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
      "El volumen mínimo depende del producto y de la modalidad de entrega. De forma referencial: 1.000 galones para Diesel 2, 2.000 galones para el diesel naviero nacional y 4.000 galones para Fuel Oil; en los demás productos se acuerda al cotizar. Los clientes registrados pueden solicitar una cotización desde su panel y nuestro equipo comercial confirma disponibilidad y condiciones.",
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

/** Los ajustes de la plataforma; se editan en /admin/ajustes. */
export const AJUSTES_INICIALES: Record<string, string> = {
  company_name: "Distrisel",
  company_legal: "Distrisel S.A. — Comercializadora de Combustible del Ecuador",
  tagline: "Combustible para el sector industrial y naviero nacional del Ecuador",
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
