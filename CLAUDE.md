# Notas para trabajar en este repositorio

Plataforma web de **Distrisel S.A.**, comercializadora de combustible de Guayaquil:
reemplazo de ferhing.com con catálogo público, portal de clientes, mesa de ayuda
interna, administración y asistente virtual. Next.js 15 (App Router) + React 19 +
SQLite (`better-sqlite3`) + Tailwind 4 sobre tokens propios.

El **README es la documentación del proyecto** y se mantiene al día: cada cosa que
se añade se explica ahí, con el porqué y no solo el qué. Si un cambio deja el README
desactualizado, el cambio no está terminado.

## Idioma

Todo en español: código, comentarios, nombres de funciones y variables nuevas,
mensajes de commit, README y textos de la interfaz. Los comentarios explican **por
qué**, no qué hace la línea siguiente.

## Cómo levantarlo

```bash
npm install
npm run setup:demo   # .env.local + la base de demostración, que es la que usan los recorridos
npm run build && PORT=3100 npm start
```

Los recorridos necesitan dos paquetes que **no** son dependencias del proyecto —solo
hacen falta para verificar—. **Se instalan en la misma orden**: cada
`npm install --no-save` poda lo que el anterior dejó, así que instalarlos por separado
borra el primero.

```bash
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install --no-save playwright jsqr
```

Ojo: un `npm install` posterior que guarde dependencias los borra igual, porque quedan
como paquetes ajenos al manifiesto. Si un recorrido falla nada más empezar, es eso.
El navegador ya está en la imagen, en `/opt/pw-browsers/chromium`.

## Cómo se verifica

Casi no hay pruebas unitarias: se comprueba recorriendo la plataforma en Chromium de
verdad y contrastando contra la base de datos. **1298 comprobaciones** en veintiún
recorridos; con el servidor en marcha en el puerto 3100:

| Recorrido | Qué cubre |
| --- | --- |
| `node scripts/prueba-portada.mjs` | la llegada, el botón de llamar, los equipos, sus fotografías desde administración (45) |
| `node scripts/prueba-difusion.mjs` | robots.txt, mapa del sitio, canónicas, tarjeta de enlaces, datos estructurados (71) |
| `node scripts/prueba-negocio.mjs` | registro de ventas y analítica del negocio, las cifras del portal como atajos (43) |
| `node scripts/prueba-analitica.mjs` | analítica de audiencia (24) |
| `node scripts/prueba-empresas.mjs` | varias cuentas en una empresa: solicitudes compartidas, aviso de duplicados, unirse por el RUC con aprobación (53) |
| `node scripts/prueba-seguridad.mjs` | contraseña, segundo factor, caducidad, límite de intentos, cabeceras y política de contenido, la recomendación a los clientes (160) — **necesita el servidor con `SESSION_IDLE_MINUTES=1`** |
| `node scripts/prueba-segmentos.mjs` | quién llega a qué: el código (cada acción y página comprueba la sesión) y cada página privada con cada figura; un solo formato de campo en todas (13) |
| `node scripts/prueba-acceso.mjs` | entrar con correo o nombre de usuario, el límite por cuenta, y las llaves de acceso con el autenticador virtual de Chromium (40) |
| `node scripts/prueba-privacidad.mjs` | LOPDP: política, consentimientos, Mis datos, solicitudes con plazo, anonimizar, conservación, no medirme (38) |
| `node scripts/prueba-arranque.mjs` | la cuenta de arranque admin/admin sobre una base de lanzamiento, con **su propio servidor en el 3101** —necesita `npm run build` antes— (20) |
| `node scripts/prueba-integraciones.mjs` | la bandeja hacia Listo Soft, sin duplicados allí (clientes por RUC, facturas cuya respuesta se perdió), el aviso firmado de entrada con hora y sin repeticiones, con **su propio servidor en el 3102 y un Listo Soft falso en el 3999** —necesita `npm run build` antes— (34) |
| `node scripts/prueba-asistente.mjs` | el asistente solo del negocio: barrera de temas e inyección, clasificador, guardia de salida contra datos inventados, historial desde la base, tickets vigilados, la invitación a hacerse cliente; con **su propio servidor en el 3103 y una API de Anthropic falsa en el 3998** —necesita `npm run build` antes— (42) |
| `node scripts/prueba-blindaje.mjs` | freno y campo trampa en registro y contacto, confirmar la identidad antes de lo grave, la bitácora sellada (21) |
| `node scripts/prueba-cotizaciones.mjs` | cotizaciones de punta a punta: pedir sin cuenta, enlace con código, negociar, solo la versión vigente, aceptar sin pedido, la cuenta se la lleva al aprobarla, un pedido una vez, críticas, vencer, recuperar, borrar, retenciones, avisos sin precios (94) |
| `node scripts/prueba-pedidos.mjs` | precio aprobado por el cliente y fijado al confirmar, etapas con historial y correcciones con motivo, cancelaciones, el seguimiento privado: código, nada comercial, no abre cuentas ni cotizaciones, bloqueo, revocar (43) |
| `node scripts/prueba-catalogo.mjs` | la revisión de contenido de Distrisel punto por punto: portada, tarjeta, catálogo por sectores, fichas, hojas de seguridad (PDF sin la política de las páginas), pie y ministerio, direcciones viejas, administración; y una base vieja que se pone al día sin pisar lo editado (58) |
| `node scripts/prueba-codigos.mjs` | códigos automáticos de los enlaces: el enlace sale solo por correo al emitir, el código por WhatsApp o SMS al pedirlo, cifrado en la bandeja, uso único, vencer, regenerar, espera, topes por enlace y por red, cinco intentos, fallo del proveedor, renovar un enlace vencido, el seguimiento del receptor, y sin proveedor de correo nada automático; con **su propio servidor en el 3104 y proveedores falsos (correo, Twilio, Meta) en el 3996** —necesita `npm run build` antes— (73) |
| `node scripts/prueba-mesa.mjs` | la mesa de ayuda: «Mensajes web» convertidos en tickets, el formulario que abre uno, WhatsApp entrante firmado y sin duplicados, el redactor con sus tres destinos, WhatsApp saliente y la ventana de 24 horas, sugerencias sin datos de otro cliente, predefinidas, borradores con IA seudonimizados, la campana; con **su propio servidor en el 3105, un WhatsApp falso en el 3995 y una API de Anthropic falsa en el 3994** —necesita `npm run build` antes— (69) |
| `node scripts/prueba-retencion.mjs` | fechas en hora de Guayaquil, importes al centavo, qué permite cada estado, qué protege del borrado, y en una base temporal: borrar vuelve a mirar, códigos que no se repiten, una aceptación por versión, un pedido por cotización, la tabla de consentimientos de una base vieja; móviles y peticiones a Twilio y Meta (71) — **no necesita servidor** |
| `node scripts/prueba-cripto.mjs` | TOTP y QR contra referencias ajenas; la ventana de sesión; las siembras; la clave de sesión; la comparación de contraseñas; tipo de imagen por sus bytes, https hacia fuera, destinos tras entrar (46) — **no necesita servidor** |
| `node demo/build.mjs && node demo/prueba.mjs` | demostración de un solo archivo, con su auditoría de campos, las barreras del asistente, su invitación a hacerse cliente, el catálogo por sectores y la mesa de ayuda con su campana (240) |

El de seguridad quiere la base recién sembrada y una ventana de inactividad corta:

```bash
npm run db:reset && SESSION_IDLE_MINUTES=1 PORT=3100 npm start
```

**`db:reset` con el servidor en marcha no reinicia nada**: borra el archivo, pero el
servidor sigue con el anterior abierto y escribe en él. Se ven fallar recorridos que no
tienen nada roto. Pare el servidor, reinicie la base y vuelva a arrancarlo.

Más `npm run typecheck` y `npm run lint`, que tienen que salir limpios.

Una comprobación nueva no vale si no falla cuando el error vuelve: al añadirla,
compruebe que rechaza el comportamiento antiguo.

## Al terminar un cambio

Además de publicar el artefacto, **se entrega la carpeta completa**: el cliente
quiere poder descargar el sitio entero y levantarlo por su cuenta, no solo verlo.

```bash
node demo/build.mjs        # la demostración, al día
node scripts/paquete.mjs   # → paquetes/distrisel-<fecha>-<commit>.zip
```

Se adjunta ese ZIP al final de la respuesta. Lleva lo versionado más la
demostración compilada, y nada de lo que se genera —`node_modules`, `.next`, la
base de datos, los originales de las fotografías—. Conviene confirmar los
cambios antes: el paquete sale del último commit y el script avisa si el árbol
está sucio.

## Detalles que cuesta redescubrir

- **`npm run setup` ya no siembra la demostración**: deja la base de publicar, sin ninguna
  cuenta. La de demostración es `npm run setup:demo`, y `scripts/seed.ts` se niega a correr
  con `NODE_ENV=production` salvo que lo llame `produccion.mjs` (`PERMITIR_DEMO=1`). El
  contenedor tampoco la siembra: antes publicaba un administrador con contraseña conocida.
- **`admin`/`admin` existe en dos sitios, los dos a petición del cliente.** En la
  demostración de un solo archivo (`USUARIO_ADMIN_DEMO`, `CLAVE_ADMIN_DEMO` en
  `demo/page.html`, que lleva el hash), para enseñar el panel. Y en la plataforma, como
  **cuenta de arranque** que crea `scripts/produccion.mjs` (`npm run setup` y el contenedor):
  `users.cuenta_arranque = 1`, `debe_cambiar_contrasena = 1` y el plazo del segundo factor
  ya vencido, así que vale para una sola entrada. Una banda en administración ofrece
  borrarla cuando hay otro administrador. No le quite ninguna de esas tres cosas.
- **Ninguna contraseña de demostración sale del servidor.** Ni panel en `/ingresar`, ni en
  la demostración de un solo archivo, ni en el README. La demostración tampoco tiene
  botones para entrar sin contraseña —los hubo para probarla—: su recorrido le pone una a
  cada cuenta con `ingresarConClave()` y entra por el formulario. Solo viven en `scripts/seed.ts`, y
  el recorrido de seguridad busca en la página y en cada guion que descarga.
- **Cada acción de servidor y cada página privada comprueba la sesión por su cuenta**, aunque
  el middleware y la plantilla ya lo hagan: una plantilla no se vuelve a ejecutar al pasar
  de una página a otra, y una acción se puede llamar sin pasar por ninguna página.
  `prueba-segmentos.mjs` lo lee del código; si añade una acción pública a propósito, póngala
  en su lista `ACCIONES_PUBLICAS` con el motivo.
- **El código va por temas**: consultas en `src/lib/datos/<tema>.ts` (`data.ts` solo los
  reúne) y acciones de administración en `src/app/actions/admin/<área>.ts` (`index.ts` las
  reúne). Un archivo «use server» solo puede exportar funciones asíncronas: los tipos que
  comparten van en `estado.ts`, y las ayudas síncronas compartidas, en la capa de datos.
- **Lo que la plataforma promete sobre los datos está en `src/lib/privacidad.ts`** —plazos
  de conservación, días para responder, versión de la política— y la política publicada lo
  lee de ahí. Si cambia el texto de la política, suba `VERSION_POLITICA`: cada
  consentimiento guarda la versión a la que dijo que sí.
- **Con `useActionState` no se fíe del name y value del botón pulsado.** En el formulario de
  Privacidad React no los incluyó en el envío, ni envolviendo la acción, y el servidor
  recibía la respuesta sin la decisión. La decisión va en un campo oculto que rellena el
  `onClick` del botón. (En la nueva solicitud sí llega, y el recorrido lo comprueba.)
- **Node y Chromium no escriben igual las horas**: Node pone «p.\u00a0m.» con espacio duro.
  Se ve igual y rompe la hidratación de cualquier hora pintada en un componente de cliente.
  Todo lo que sale de `Intl` pasa por `espaciosNormales()` en `src/lib/format.ts`.
- **Un cliente lee solicitudes solo por `solicitudesVisibles()`** (`src/lib/data.ts`): las
  de su empresa si está vinculado, si no las suyas. Una página nueva de cliente que llame a
  `listOrders()` por su cuenta puede enseñar las de otra empresa o esconder las de un
  colega. Cancelar, en cambio, sigue siendo solo del dueño (`order.user_id`).
- **El RUC pide, no vincula.** Coincidir crea una fila en `pedidos_empresa` (al registrarse,
  o con «Pedir unirme»), y solo `resolverPedidoEmpresaAction` —administración— pone
  `users.empresa_id`. El RUC lo escribe quien se registra: no lo «arregle» vinculando solo.
  Un rechazo bloquea volver a pedir esa empresa (`empresaQuePuedePedir`).
- **React vacía un formulario con `action` después de cada envío**, y un `<select>`
  controlado vuelve a su opción por defecto aunque el estado diga otra. En la nueva
  solicitud eso hacía que «Enviar de todos modos» mandara el producto equivocado; ahora el
  formulario se vuelve a montar (`key`) con lo enviado. Pasa en cualquier formulario que
  vuelva con un aviso.
- **Las solicitudes de la siembra base tienen código fijo** (`SC-2026-0001` a `0005`) y los
  recorridos los usan; las históricas empiezan en 0100.
- **La base la elige `DATABASE_PATH`.** Las órdenes de consola leían `DB` mientras la
  aplicación leía `DATABASE_PATH`: con la base fuera de su sitio, `npm run usuario crear`
  creaba la cuenta en otro archivo. Los recorridos aún leen `DB`.
- **Next rellena `X-Forwarded-For` con la dirección del socket si no viene.** En local todo
  llega como `::1` y comparte cajón en el límite por red (cincuenta fallos en un cuarto de
  hora). Por eso las pruebas del límite mandan cada una su propia cabecera.
- **El límite de intentos no tiene carrera porque bcrypt es síncrono**: entre
  `comprobarPermitido()` y `registrarFallo()` no hay ningún `await`. Si alguien mete uno,
  cien peticiones a la vez pasarían antes del bloqueo.
- **El hash señuelo de `compararContrasena` tiene que ser un hash de verdad.** Uno con
  forma de hash y longitud inválida hace que bcryptjs conteste en 0 ms, y se sabe quién
  tiene cuenta cronometrando. Se mide en `prueba-cripto.mjs`, en el mismo proceso, y por
  eso vive en `src/lib/contrasenas.ts` y no en `auth.ts`, que no se deja importar. Desde
  el navegador no se puede: cada respuesta tarda de 50 a 230 ms en pintarse y la
  comprobación fallaba con el código bueno, alternando o no.
- **`upgrade-insecure-requests` solo va cuando la página llegó por https**
  (`x-forwarded-proto`). Por http mandaba las redirecciones a `/ingresar` a un https que no
  existe; solo se veía como error de consola, y por eso el recorrido de seguridad falla
  ahora con cualquier error de consola.
- **La clave de sesión de `.env.example` está prohibida en producción** (`CLAVES_PUBLICAS`
  en `src/lib/session.ts`), igual que la de desarrollo. Si cambia el texto de ejemplo, hay
  que cambiarlo también ahí y en `scripts/ensure-env.mjs`, que la sustituye al encontrarla.
- **Un guion en línea nuevo necesita el nonce** (`(await headers()).get("x-nonce")`), o la
  política de contenido lo bloquea en producción sin más aviso que la consola. Los de
  datos estructurados (`application/ld+json`) no se ejecutan y no lo necesitan, pero tienen
  que pasar por `etiquetaJsonLd`, que escapa `<`, `>` y `&`.
- **En `demo/prueba.mjs`, para tocar el estado guardado hay que tocar también `E`** en
  memoria y llamar a `guardar()`: la página guarda por su cuenta y pisa lo que se haya
  escrito solo en `localStorage` antes de recargar.

- **El servidor no muere con `pkill -f "next start"`**: eso mata el envoltorio de npm
  y deja vivo el proceso `next-server`, que sigue sirviendo la compilación anterior.
  Se mide con un puerto ocupado y se depura persiguiendo un fantasma. Use
  `pkill -f "[n]ext-server"` —con el corchete, o el patrón se encuentra a sí mismo—.
- **Declarar `openGraph` en una página sustituye entero al de la raíz**, imagen
  incluida. Si una página nueva lo declara, tiene que repetir lo que no cambia.
- **La dirección canónica va página por página**, nunca en la plantilla común: heredada,
  todas dirían ser la portada.
- **La dirección del sitio** sale de `NEXT_PUBLIC_SITE_URL`, si no de
  `RENDER_EXTERNAL_URL`, y si no del dominio de la empresa (`src/lib/site-url.ts`).
  Se lee al arrancar, así que basta configurarla en la plataforma de despliegue.
- **La demostración tiene dos variantes** (`demo/build.mjs`): la pública, sin IA y con
  enlace abierto, y `--con-ia`, que solo se comparte con personas concretas. Un
  artefacto que pide la capacidad de IA no admite enlace público.
- **La llegada del autotanque va atada al desplazamiento**, no al reloj:
  `LlegadaAlEntrar` escribe `--avance` (0 a 1) y el CSS lo convierte en posición
  y giro. El valor de reserva es **1** —el camión aparcado—, porque es la única
  posición que se sostiene sin JavaScript o con movimiento reducido.
- **Al comprobar algo que depende del desplazamiento, `scrollTo` necesita
  `behavior: "instant"`**: el sitio usa `scroll-behavior: smooth` y si no se mide
  a mitad del salto. Cuesta una hora de desconcierto.
- **El reinicio de movimiento reducido tiene que anular también el retardo.**
  Recortar solo la duración deja una animación con `fill: both` esperando en su
  primer fotograma —el autotanque, fuera del encuadre— el tiempo del retardo.
- **El teléfono no se escribe en la plantilla**: sale de los ajustes y se
  convierte en enlace con `telHref` (`src/lib/format.ts`). Escrito a mano,
  cambiarlo en administración cambia lo que se lee pero no lo que se marca.
- **Los enlaces de la portada navegan del lado del cliente**: al comprobarlos,
  `waitForLoadState` no sirve —no hay carga— y hay que esperar a que cambie la
  dirección con `waitForURL`.
- **Las fotografías de los equipos viven en la base** (`equipment_photos`) y se
  sirven por `/equipos/[clave]`, no desde `public/`: de ahí solo se publica lo
  que existía al compilar, así que una foto subida desde `/admin/equipos` no se
  vería. Las del repositorio están en `seed/equipos/` y las carga la semilla, de
  modo que `npm run db:reset` devuelve las originales.
- **El sector agrícola lleva dibujo propio** (`escena: "campo"` en `src/lib/equipos.ts`):
  lo alimenta el Diesel 2, cuya escena es un autotanque, y una tarjeta de campo con un
  camión no dice «campo». Los demás siguen heredando la escena de su producto.
- **Los recorridos suben la fotografía de prueba a `industrial`**, que es el equipo que
  viene sin ninguna. Si algún día se le pone una, hay que mover esa prueba al siguiente
  equipo sin fotografía o dejará de comprobar el antes y el después.
- **El recorte de las fotografías se hace en el navegador**, tanto en
  administración como en `scripts/fotos-equipos.mjs` (que usa Chromium): así no
  entra ninguna biblioteca de imágenes en el servidor.
- **Chromium no carga `file://` en una página en blanco**: para procesar una
  imagen hay que pasarla como `data:` desde Node, no como ruta.
- **La compilación abre la base** y crea un archivo vacío con el esquema, aunque no
  necesita ningún dato.
- **Los recorridos que entran al portal tienen que resolver el segundo factor**, porque
  el personal lo tiene obligatorio. Lo hace `scripts/ayuda-sesion.mjs`: enrola por la
  interfaz la primera vez y teclea el código las siguientes, leyendo el secreto ya
  guardado de la base cuando el proceso es nuevo. No entre a mano en un recorrido nuevo.
- **El mismo código TOTP no vale dos veces**, ni siquiera dentro de sus 30 segundos: se
  guarda `ultimo_paso`. En un recorrido hay que esperar al paso siguiente, y es la causa
  más probable de que un código «correcto» sea rechazado justo después de enrolar.
- **La colocación de la información de formato del QR no es simétrica**: el bit *i* va a
  una casilla distinta en cada una de las dos copias. Intercambiar fila y columna produce
  un código que se dibuja perfectamente y que ningún lector reconoce. Por eso el recorrido
  lo decodifica con jsQR en vez de mirarlo.
- **Encadenar dos redirecciones en la misma navegación del cliente deja la pantalla en
  blanco.** Pasaba al entrar un empleado sin segundo factor: la acción redirigía a
  `/portal` y la plantilla, acto seguido, a `/portal/seguridad`. La dirección quedaba
  bien y el cuerpo vacío, así que comprobar solo la URL no lo delata. Ahora la acción de
  ingreso lleva derecho a la pantalla de seguridad.
- **El reloj de inactividad y el refresco de la cookie se derivan de la ventana**, no son
  un minuto fijo. Con una ventana corta —la de los recorridos— un minuto fijo significa
  que el primer refresco posible llega cuando la sesión ya caducó, y no hay forma de
  mantenerla viva trabajando.
- **La caducidad por inactividad está garantizada dos veces**: por `caducidad()` y por el
  vencimiento del propio JWT, que se firma con la duración de la ventana. Romper una sola
  no se nota en el navegador. El tope absoluto, en cambio, solo lo impone `caducidad()`
  —el vencimiento se renueva en cada señal de vida—, y por eso se comprueba aparte, como
  función pura, en `prueba-cripto.mjs`.
- **El segundo factor obligatorio tiene plazo, y el plazo se abre al entrar.** Por eso
  `destinoTrasEntrar()` lee la fila de la base y no el usuario que llega: `abrirSesion()`
  acaba de abrir el plazo si era el primer ingreso, y el row anterior lo tendría nulo.
  Mirarlo ahí mandaría a todo el mundo al muro en su primer ingreso.
- **Quien decide a dónde se va tras entrar es `destinoTrasEntrar()`, no las plantillas.**
  Las plantillas siguen vigilando —son la barrera de verdad—, pero si el destino lo
  eligieran ellas se encadenarían dos redirecciones en una navegación del cliente y la
  pantalla saldría en blanco.
- **El primer administrador se crea con `npm run usuario`**, no por el navegador: las
  cuentas se dan de alta desde `/admin/usuarios` y ahí solo entra un administrador, que
  en una instalación nueva no existe. Mismo guion para el caso de quedarse fuera.
- **La verificación obligatoria se cierra sobre sí misma**: un administrador sin segundo
  factor no llega a los ajustes para desactivarla, así que desde el navegador no hay
  salida. La llave de repuesto es `npm run 2fa` (`estado`, `reiniciar <correo>`,
  `exigir personal|todos|nadie`), que necesita acceso al archivo de la base. Al probar en
  local sin teléfono, `npm run 2fa exigir nadie`.
- **Node 22.18 o superior, no 20.11**: el sembrado lee TypeScript con
  `--experimental-strip-types` —que no existe antes de la 22.6— y los recorridos importan
  módulos `.ts` sin bandera, que solo funciona desde la 22.18. El `Dockerfile` usa
  `node:22` y por eso nadie lo notó: `package.json` y el README decían 20.11 y era falso.
- **Cambiar la contraseña invalida las demás sesiones por `users.password_changed_at`**:
  cada vale lleva la marca que conocía (`pwd`) y `getCurrentUser()` rechaza los más viejos.
  Quien firme una sesión nueva tiene que poner esa marca o la sesión se invalidará a sí
  misma al instante; por eso `abrirSesion()` la lee de la base y el middleware la arrastra
  al refrescar.
- **Una página que rechaza la sesión tiene que avisar al middleware.** Desde el Edge la
  cookie parece buena —firma válida, sin inactividad—, así que si la página redirige a
  `/ingresar` a secas, el middleware devuelve a la persona a su panel y el navegador entra
  en un bucle. `requireUser()` manda `?caducada=credenciales` y el middleware, al verlo,
  suelta la cookie en vez de redirigir. Pasaba ya al suspender una cuenta, antes de que
  existiera el cambio de contraseña.
- **Tras restaurar archivos hay que recompilar antes de volver a medir.** `tsc --noEmit`
  pasa con el código bueno mientras `npm start` sigue sirviendo la compilación anterior:
  se ven fallar comprobaciones que ya estaban arregladas y se busca el error donde no está.
- **El conector de Listo Soft es una suposición**: su API no está publicada. Todo lo que
  depende de ella —rutas, autenticación, nombres de campo— está en
  `src/lib/integraciones/listosoft.ts`, marcado «POR CONFIRMAR». El resto de la plataforma
  habla con el contrato de `tipos.ts`; no meta nombres de Listo Soft fuera de ese archivo.
- **Que una venta se facture una sola vez lo asegura la base**, con el índice único
  `idx_integracion_venta_unica`, no el código: `encolarVenta` hace `INSERT OR IGNORE`.
  Si cambia la tabla, conserve el índice; el recorrido lo comprueba despachando y
  entregando la misma solicitud.
- **Nada se crea a ciegas en Listo Soft.** Un cliente se actualiza si la plataforma sabe
  qué registro es (`clientes_enlazados`, por RUC, no por cuenta: dos colegas son un
  cliente) o si lo encuentra buscando; solo si no, se crea. Una factura con un intento
  previo se busca antes de emitirla, porque la respuesta pudo perderse con la factura ya
  emitida. Por eso `anotarIntento()` va **antes** de la llamada, y el estado «error»
  cuenta como intento aunque «Enviar lo pendiente» ponga los contadores a cero. Que
  Listo Soft permite esas dos búsquedas (clientes por RUC, facturas por nuestra
  referencia) lo confirmó Distrisel; la forma exacta, no todavía.
- **Las acciones no esperan a Listo Soft**: anotan en `integracion_eventos` y lanzan el
  envío sin `await` (`avisarCliente`, `avisarVenta`). Si el sistema externo cae, el
  despacho termina igual y el fallo queda en la bandeja. No lo convierta en una espera.
- **Lo que llega de un sistema externo no vincula cuentas**, por lo mismo que el RUC: se
  guarda en `clientes_externos` para que lo vea administración, y nada más.
- **En `prueba-seguridad.mjs`, a partir de la mitad el administrador tiene el segundo
  factor bloqueado** (el bloque «Límite de intentos» lo provoca) **y ventas ya cambió su
  contraseña**. Una comprobación nueva que necesite entrar con ellas tiene que ir antes,
  o usar otra cuenta y otro contexto del navegador; usar `p` además retrasa el bloque de
  inactividad, que cuenta segundos.
- **El texto que recomienda el segundo factor dice «No es obligatoria»**: una comprobación
  que busque `/obligatoria/` para saber si se exige lo encuentra. Busque «verificación es
  obligatoria».
- **Una tarjeta que enlaza tiene que llevar a una lista que sume lo mismo.** Si cambia lo
  que cuenta una cifra del panel (`src/lib/datos/paneles.ts`), cambie el filtro de su
  `href`; los recorridos cuentan las filas al llegar. El contorno al pasar por encima es
  `.tarjeta-atajo` en `globals.css`, y `.baldosa-enlace` en la demostración.
- **`Card` pasa los atributos que no conoce** (`data-*`, `aria-*`, `id`). Antes los
  tiraba en silencio —TypeScript deja escribir `data-*` en cualquier componente— y una
  comprobación que esperaba `[data-codigos-respaldo]` agotaba el tiempo con la tarjeta a
  la vista. Si un componente propio recibe `data-*`, que los pase.
- **Una regla de campos con muchos `:not()` pesa más que `:hover` y `:focus`.** En la
  demostración, `input:not([type=checkbox]):not(...)` ganaba a `input:hover` y el borde
  no cambiaba nunca. La exclusión va dentro de `:where()`, que no suma especificidad.
- **`querySelectorAll(":hover")` no sirve en Chromium sin cabeza**: devuelve vacío aunque
  el estilo de `:hover` se aplique. Para comprobar un estado al pasar por encima, mida el
  estilo calculado, y espere a que termine la transición (0,15 s) o medirá un color a
  medio camino.
- **Las llaves de acceso se prueban con el autenticador virtual de Chromium** (CDP
  `WebAuthn.addVirtualAuthenticator`, por pestaña). Valen en `http://localhost` porque es
  contexto seguro; con otra dirección por http el navegador no las ofrece.
- **Una llave vale para un dominio.** El sitio se toma de la petición o de
  `WEBAUTHN_ORIGEN`; si el sitio cambia de dirección, las llaves creadas no sirven allí.
- **El usuario nunca lleva «@» y «admin» está reservado**: es lo que hace que
  `cuentaPorIdentificador()` no pueda devolver dos cuentas para lo mismo escrito. El
  límite de intentos se lleva con el correo de la cuenta, no con lo escrito.
- **Guardar una dependencia con `npm install` borra playwright y jsqr** (van sin guardar).
  Tras añadir SimpleWebAuthn hubo que volver a instalarlos.
- **El botón de la aplicación dice «Activar la aplicación de autenticación»**, no
  «Activar verificación en dos pasos»: ahora hay dos métodos. Los recorridos y
  `ayuda-sesion.mjs` lo buscan por ese texto.
- **`verifySession()` reconstruye el vale campo a campo**: un campo nuevo del vale que no
  se nombre allí se pierde, también cuando el middleware lo vuelve a firmar. Pasó con
  `conf` (la confirmación de identidad): se guardaba y nadie la leía, y la acción volvía a
  pedir confirmar para siempre. Solo lo destapó el recorrido.
- **Nueve acciones de administración piden identidad reciente** (`exigirIdentidadReciente()`
  justo después de `requireRole("admin")`). Si añade una acción igual de grave, póngaselo.
  Los recorridos entran y actúan en minutos, así que no lo notan; el de blindaje fuerza una
  sesión vieja firmando el vale con `SESSION_SECRET`.
- **Toda escritura en `audit_log` pasa por el sello** (`sellarEntrada()`), también desde
  la consola y la semilla. Un `INSERT` suelto deja una entrada sin sello, que la pantalla
  cuenta aparte; una actualización o un borrado rompen la cadena. Los sellos no cubren
  `actor_id` a propósito: al borrar una cuenta la base lo pone a NULL.
- **La clave de los sellos sale de `SESSION_SECRET`**, y los guiones de consola la leen de
  `.env.local` si no está en el entorno. Si la leyeran distinta que el servidor, sus
  entradas saldrían «selladas con otra clave».
- **`setExtraHTTPHeaders` manda la cabecera a todos los sitios**, también al mapa de
  OpenStreetMap del contacto, que rechaza `x-forwarded-for` y llena la consola de errores.
  Para dar a una pestaña su propia red, `page.route()` solo sobre las peticiones a BASE.
- **El asistente no confía en el navegador para el historial**: solo usa el último mensaje
  de la persona y lee lo anterior de `chat_messages` (sin lo `bloqueado`). No vuelva a
  construir `messages` desde `parsed.messages`: así se colaban respuestas de la asistente
  inventadas. La transcripción de los tickets, igual, en las dos rutas.
- **Las barreras del asistente son puras y compartidas** (`src/lib/asistente/tema.ts` y
  `salida.ts`): sin «server-only», sin propiedades en el constructor —Node no las admite al
  quitar los tipos— e importándose entre sí con `.ts`. `demo/build.mjs` las incrusta en la
  demostración, así que un cambio en ellas cambia las dos.
- **La guardia de salida no suelta nada hasta que el clasificador contesta**, y el
  clasificador tiene su propio `AbortController`: cortar la respuesta porque una frase no
  pasó no debe cortarlo a él. Compartían uno y una respuesta frenada acababa en «el asistente
  no está disponible».
- **Un dato técnico solo puede decirse si su cifra y su unidad están en la base de
  conocimiento**, que ahora lleva las fichas (`specs`). Si se añade una unidad a
  `UNIDAD_TECNICA`, las fichas tienen que escribirla igual o el asistente no podrá citarlas.
- **La siembra trae ya un ticket del asistente** (`TK-2026-0003`): cuente los tickets
  antes y después, no en absoluto.
- **Los recorridos del asistente no usan una clave de verdad**: `ANTHROPIC_BASE_URL` apunta
  a una API falsa que imita el streaming. Si cambia la forma de llamar a la API, hay que
  enseñársela también a ella.
- **Los comentarios del esquema SQL no admiten acentos graves**: van dentro de una
  plantilla de texto y la cortan. Ya pasó dos veces.

- **Una cotización no es un estado del pedido.** Vive en `cotizaciones`, con sus versiones
  (inmutables: una oferta nueva es una fila nueva), mensajes, aceptaciones y retenciones.
  Las reglas sin base están en `src/lib/cotizaciones/reglas.ts` y las leen página y
  operación; las operaciones, en `operaciones.ts`, cada una dentro de `enTransaccion()`
  (transacción **inmediata**, relee, comprueba estado y versión). No escriba en esas tablas
  desde otro sitio.
- **`orders.status` se deriva de `orders.etapa`**: la analítica, los paneles y la
  facturación siguen leyendo `status`. Una etapa solo se cambia con `cambiarEtapa()` y un
  precio con `fijarPrecio()` (`src/lib/pedidos/etapas.ts`); un `UPDATE orders SET status`
  suelto deja la etapa y el historial desfasados. Las filas viejas reciben su etapa en
  `migrate()`; el código usa `etapaDe()` por si alguna llega sin ella.
- **`nextCode()` lleva un contador por serie y año** (`contadores`). Antes contaba filas y,
  en cuanto se borraba una, repetía un código existente. Las cotizaciones se borran.
- **Aceptar no crea un pedido, nunca.** Un pedido de cotización lo crea el personal con
  `crearPedido()`, y el índice único `idx_orders_cotizacion` impide un segundo. No lo
  «simplifique» creando el pedido al aceptar: la especificación lo prohíbe expresamente.
- **Los enlaces privados guardan la huella, no el token**, y el código firmado con una clave
  derivada de `SESSION_SECRET`. La dirección y el código se enseñan una vez; para volver a
  compartir, se crea otro (revoca el anterior). La cookie de cotización va a `/` y no a
  `/cotizacion` porque el registro la lee para llevarse la cotización a la cuenta.
- **Las páginas de los enlaces van fuera de `(sitio)`**, para que no carguen la analítica ni
  el asistente. La analítica descarta además `/cotizacion` y `/seguimiento`, y el middleware
  les pone `noindex`, `no-referrer` y `no-store`. Una página nueva con token en la dirección
  necesita las tres cosas.
- **El seguimiento lee `vistaSeguimiento()`, columna a columna.** Nunca `ORDER_SELECT` ni
  `o.*`: un campo nuevo del pedido acabaría en una página que ve cualquiera con el enlace.
- **Las acciones del visitante comprueban con `exigirAccesoCotizacion()`**, que
  `prueba-segmentos.mjs` cuenta como comprobación. Los formularios de cotización comparten
  `leerCambios()` desde `src/lib/cotizaciones/formulario.ts` y no desde un «use server»:
  allí sería una acción pública más.
- **Cada acción llama a `requireRole`/`requireStaff`/`requireUser` en su propio cuerpo**,
  no dentro de un ayudante: `prueba-segmentos.mjs` lee el cuerpo de cada acción exportada.
  Los ayudantes (`propia()`, `delPersonal()`, `pedidoPropio()`) reciben la cuenta ya exigida.
- **El paso del tiempo no tiene proceso**: `mantenerSiToca()` corre en las plantillas del
  portal y de la cuenta y en el enlace, una vez por minuto como mucho (ajuste
  `cotizaciones_mantenimiento`). En un recorrido, para forzarlo, ponga ese ajuste a `0` y
  abra `/portal`; para hacer vencer algo, mueva `vence_el` o `respuesta_debida_el` en la base.
- **Proteger no es alargar**: una retención o una respuesta debida impiden el borrado, pero
  el precio vence igual. Al levantarse una protección con el plazo ya pasado,
  `plazoTrasProteccion()` da otra semana desde ese momento.
- **La lista de finalidades de `consentimientos` es un CHECK**, y SQLite no deja cambiarlo:
  `ampliarFinalidades()` (en `db.ts`) rehace la tabla una vez copiando las filas. Si añade
  otra finalidad, súbala al esquema y cambie la condición de esa función, o las bases ya
  creadas rechazarán el consentimiento —y antes de este arreglo, la solicitud se guardaba
  igual y la persona veía un error—.
- **El código automático se manda cuando la persona lo pide**, nunca al cargar la página ni
  con el correo del enlace: los programas que revisan correos abren los enlaces solos, y un
  código mandado con el correo puede vencer antes de leerse. Y se manda **esperando** al
  proveedor (`enviarMensajeAhora`), al revés que los avisos: la persona está delante, y si
  falla hay que decírselo y anular el código, no dejarlo reintentándose hasta que venza.
- **Un código va al móvil del enlace y a ningún otro.** Las páginas públicas no tienen campo
  para escribir un número ni un correo, y renovar un enlace vencido manda el nuevo al correo
  de la cotización, no a quien pulsa. No añada ese campo «para ayudar»: convertiría la página
  en una forma de mandar mensajes a cualquiera a costa de Distrisel.
- **Sin proveedor de correo no hay enlace automático**, aunque haya SMS: el enlace solo
  viaja por correo y nadie lo ve en pantalla, así que se quedaría en la bandeja. Lo exigen
  `enviarEnlaceAutomatico()`, la ficha del portal y el formulario público (que entonces no
  promete mensajes); en el seguimiento, el campo del correo del receptor ni aparece.
- **Un proceso muerto por una señal tiene `exitCode` nulo**: lo que se rellena es
  `signalCode`. Un recorrido que espere a que su servidor muera mirando solo `exitCode` se
  queda esperando para siempre (`prueba-codigos.mjs` lo reinicia a mitad, sin correo). Y
  para reiniciarlo a mitad de un recorrido, `SIGKILL`: con `SIGTERM` Next deja de escuchar
  pero sigue atendiendo las conexiones abiertas, Chromium reutiliza la suya, y la primera
  página la contesta todavía el servidor viejo con su configuración. Fallaba una vez de cada
  dos.
- **Un enlace automático no tiene `pin_hash`** y aun así pide código: lo que decide es
  `modo`. En el seguimiento, `pideCodigo` es `pin_hash || modo === "automatico"`; mirar solo
  `pin_hash` lo trataría como un enlace sin código.
- **Los proveedores de mensajes también pasan por `direccionSegura`**: https, o localhost para
  los falsos del recorrido. Si cambia la forma de llamar a Twilio o a Meta
  (`src/lib/avisos/mensajeria.ts`), hay que enseñársela también al proveedor falso de
  `prueba-codigos.mjs` y a las comprobaciones de `prueba-retencion.mjs`.
- **En `prueba-codigos.mjs`, el minuto de espera se salta moviendo `creado` de los retos hacia
  atrás**, no esperando; y `limpiarLimites()` borra `intentos_ingreso` entero, que es también
  donde viven las cuotas por red. El cifrado de la bandeja solo se ve mientras el mensaje
  espera: por eso los proveedores falsos leen la base en el instante de recibir la petición.
- **El catálogo de partida está en `src/lib/catalogo-inicial.ts`** y lo leen la semilla, la
  demostración (`demo/data.mjs` lo importa) y `revisarCatalogo()` en `db.ts`. Después de
  sembrar, el catálogo es de administración: no lo vuelva a escribir desde código. Si cambia
  el contenido de partida otra vez, `revisarCatalogo()` solo corre una vez por base (ajuste
  `catalogo_revision`): haga falta otra revisión, use otra marca y la misma regla —reescribir
  solo lo que conserva el nombre sembrado—.
- **Los productos se agrupan por `products.sector`** (`industrial`/`naviero`). Uno sin sector
  va a «Otros productos» en el catálogo y no sale en la portada ni en el pie: por eso el
  formulario de administración lo pide siempre.
- **Las direcciones de los productos cambiaron** (`diesel-2` → `diesel-2-industrial`,
  `mdo2-nacional` → `diesel-2-nacional`; `fuel-oil` sigue). Las viejas redirigen
  (`DIRECCIONES_ANTERIORES`). Los recorridos usan las nuevas: un `?producto=diesel-2` ya no
  preselecciona nada.
- **Las hojas de seguridad son copias** de las de EP PETROECUADOR en `public/hojas-seguridad/`
  (`src/lib/hojas-seguridad.ts` dice de dónde y de cuándo). El middleware excluye los `.pdf`:
  con la política de contenido de las páginas (`object-src 'none'`) el visor de Chrome los
  deja en blanco. El Fuel Oil no tiene: EP PETROECUADOR no la publica. `public/` no existía
  antes: el `Dockerfile` la copia ahora a la imagen final; sin esa línea, en Render las hojas
  darían 404 mientras en local funcionan.
- **Distrisel no vende a transporte pesado**: no lo vuelva a poner en equipos, sectores de
  registro, textos de productos ni en el asistente.
- **En una comprobación de la demostración, no busque un nombre de producto en todo el
  texto**: el pie los nombra todos en cualquier página. Mire el título (`h1`).
- **La invitación a hacerse cliente la añade el servidor**, no el modelo
  (`quiereSerCliente()` en `src/lib/asistente/intencion.ts`, que la demostración incrusta como
  las barreras): con IA se envía como un trozo más de texto al final y el `done` lleva
  `oferta: "registro"`. Solo a visitantes y con `registration_open`: sin esa condición, el
  botón lleva a un registro que lo rechaza. En `demo/prueba.mjs` la conversación sigue al
  entrar, así que mire solo la última burbuja: la de antes, con su invitación, sigue ahí.
- **Las tarjetas de sector de la portada enlazan a `/productos#<sector>`**, y en la
  demostración `ir()` parte la ruta por `#` y baja a la sección tras pintar. Un ancla nueva
  necesita el `id` en la sección y `scroll-margin-top`, o queda tapada por la cabecera.
- **Todos los canales abren tickets por `abrirTicket()`** (`src/lib/tickets.ts`), que pone el
  canal y avisa al personal. `tickets.source` es un CHECK de la primera versión que SQLite no
  deja ampliar: el canal va en `tickets.canal` (sin CHECK) y un WhatsApp se guarda con origen
  `telefono`. Los tickets viejos no tienen canal y `canalDe()` lo deduce; los filtros SQL
  hacen lo mismo con un `COALESCE`.
- **«Mensajes web» se unió a los tickets**: el formulario de contacto llama a
  `crearTicketContacto()` y `contactoATickets()` (en `db.ts`) convierte lo de antes en cada
  arranque **sin borrar** las filas, que apuntan a su ticket. Corre en una transacción
  inmediata que relee, porque la compilación abre la base desde varios procesos; y por lo
  mismo `migrate()` tolera «duplicate column name». `/admin/mensajes` redirige, y
  `prueba-segmentos.mjs` lo sabe por su lista `REDIRIGEN`.
- **El redactor de tickets envía con `onSubmit`, no con `action`**, para que un envío fallido
  —WhatsApp que no acepta— no vacíe el texto. La pestaña va en el campo oculto `modo`.
- **Un WhatsApp entrante no vincula cuentas** aunque el número coincida con el de una: se
  enseña como pista. Lo repetido lo frena el índice único `idx_tmsg_externo` (y una consulta
  antes); la ruta `/api/whatsapp` es pública a propósito y la protege la firma.
- **Responder por WhatsApp necesita solo el número y su clave** (`configuracionWhatsappCasos()`),
  no la plantilla de los códigos. Fuera de las 24 horas desde el último mensaje del cliente
  WhatsApp rechaza el texto libre: el redactor ofrece `wa.me` y registra el mensaje como
  `whatsapp_manual`.
- **Las sugerencias de la mesa son puras y compartidas** (`src/lib/mesa/similares.ts`): la
  demostración las incrusta en su propio ámbito `MESA`, porque repiten nombres de ayuda
  (`sinTildes`) con las barreras del asistente. Toda respuesta de otro caso pasa por
  `generalizar()` antes de sugerirse: sin eso saludaría a otro cliente y lo delataría.
- **Los borradores con IA de la mesa están apagados** (ajuste `mesa_ia`) y mandan el caso por
  `seudonimizar()` en **una sola pasada** con el borrador —dos pasadas darían la misma marca a
  dos cosas distintas—. El nombre va en la cabecera del caso como marca: sin él, el modelo no
  tenía a quién saludar. Los nombres se buscan sin distinguir tildes.
- **La campana pregunta a `/api/avisos`**, fuera del middleware, y así no renueva la sesión.
  Si la mueve a una ruta que pase por el middleware, una pestaña abierta no caducaría nunca.
  Hay dos campanas en la página (cabecera móvil y de escritorio): en un recorrido, use
  `[data-campana]:visible`.
- **En una página de cliente, el primer botón de envío es «Cerrar sesión»**, en la barra
  lateral: apunte al formulario (`form:has(textarea[name="body"])`).
- **Las tarjetas de los equipos amplían y desplazan su ilustración**: el marco
  (`.equipo-arte` en la demostración, el contenedor en la plataforma) necesita
  `overflow: hidden` o el dibujo se sale por debajo y tapa el texto.
- **Ningún aviso lleva precios.** `prueba-cotizaciones.mjs` revisa todos los correos de la
  bandeja contra los importes de todas las versiones; si añade un aviso, no ponga el total
  «para que sea más útil».

## Lo que falta antes de publicar

Está al final del README, en «Antes de publicar»: el proveedor de correo (los avisos se
generan y esperan en la bandeja), confirmar con Distrisel los volúmenes «a convenir» y las
interpretaciones del catálogo revisado, la hoja de seguridad del Fuel Oil, el proveedor de SMS o WhatsApp con su plantilla aprobada
(sin él, el código lo da el ejecutivo), la base de los impuestos de las ofertas, datos técnicos de los productos por validar, la dirección definitiva
del sitio, servirlo solo por https, ajustar el conector de Listo Soft a su API real, dar de
alta `/api/whatsapp` en el número de WhatsApp Business para la mesa de ayuda y decidir con el
asesor de datos si se activan los borradores con IA de los tickets. Lo que queda abierto en seguridad está en
«Seguridad»: el registro delata si un correo ya tiene cuenta (frenado por la cuota por red,
pero sin verificar el correo no se cierra), y lo que depende del alojamiento.
