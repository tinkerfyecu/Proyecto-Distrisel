/**
 * Las respuestas predefinidas con que empieza la mesa de ayuda. Las leen la
 * siembra de la plataforma y la demostración, para que las dos ofrezcan las
 * mismas; después, cada equipo las cambia desde «Respuestas».
 *
 * Pura y sin dependencias: `demo/data.mjs` la importa tal cual.
 */
export const PREDEFINIDAS_INICIALES: { titulo: string; cuerpo: string; usos: number }[] = [
  {
    titulo: "Requisitos para habilitarse como cliente",
    cuerpo:
      "Estimado {nombre}, gracias por su interés en Distrisel. Para habilitarse como cliente necesitamos: el oficio dirigido al Presidente Ejecutivo con los productos, los volúmenes mensuales y el uso; el RUC con las direcciones de consumo; la documentación del representante legal; los permisos del sector; y la información técnica de su equipo y almacenamiento. Con el expediente completo solicitamos a EP PETROECUADOR su código de consumo. Quedo atento a cualquier duda.",
    usos: 7,
  },
  {
    titulo: "Cotización en preparación",
    cuerpo:
      "Estimado {nombre}, recibimos su solicitud y ya estamos preparando la cotización. Para ajustarla necesitamos confirmar el volumen, el punto de entrega y la fecha deseada. Le escribimos en cuanto esté lista, citando el código {codigo}.",
    usos: 5,
  },
  {
    titulo: "Certificado de calidad del despacho",
    cuerpo:
      "Estimado {nombre}, ya pedimos el certificado de calidad del despacho al laboratorio. En cuanto esté firmado por el responsable técnico se lo enviamos por este mismo medio.",
    usos: 3,
  },
  {
    titulo: "Comprobante electrónico",
    cuerpo:
      "Estimado {nombre}, lamentamos el inconveniente con el comprobante. Ya lo estamos revisando con facturación; mientras tanto le enviamos el XML y el PDF por correo. Le avisamos cuando la descarga desde el portal vuelva a funcionar.",
    usos: 2,
  },
  {
    titulo: "Hoja de seguridad del producto",
    cuerpo:
      "Estimado {nombre}, las hojas de seguridad de nuestros productos son las que publica EP PETROECUADOR y puede descargarlas desde la ficha de cada producto en nuestra web. Si necesita la de un producto que no la tiene publicada, se la conseguimos.",
    usos: 1,
  },
  {
    titulo: "Cierre del caso",
    cuerpo:
      "Estimado {nombre}, damos por resuelto su caso {codigo}. Si necesita algo más, responda a este mensaje y lo retomamos. Saludos cordiales, {ejecutivo}.",
    usos: 4,
  },
];
