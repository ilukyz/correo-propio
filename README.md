# 📬 Correo propio

Tu propio correo con dominio `.com.ar`, sin Gmail en el medio:

```
Dominio .com.ar → Cloudflare Email Routing → Worker → Firebase Firestore → Panel web privado
```

Cualquier dirección de tu dominio (por ejemplo `gtahub@tudominio.com.ar`) llega al panel.
El panel separa los correos por dirección, tiene buscador y, si el correo trae un código de verificación, lo muestra con un botón para copiarlo.

## Qué hay en el repo

| Archivo | Para qué sirve |
|---|---|
| `worker/worker.js` | El Worker de Cloudflare: recibe cada correo y lo guarda en Firestore. Se pega entero en Cloudflare. |
| `wrangler.toml` | Configuración del Worker (Cloudflare lo usa al publicar desde GitHub). |
| `panel/index.html` | El panel para leer los correos. |
| `panel/config.js` | **El único archivo del panel que tenés que editar** (datos de Firebase y tu Gmail). |
| `firestore.rules` | Reglas de seguridad: solo vos podés leer los correos. |

---

## Paso 1 — Firebase (proyecto nuevo)

Conviene un proyecto **nuevo**, separado de Boli Burger y Punto Distribuidora.

1. Entrá a <https://console.firebase.google.com> → **Agregar proyecto** → nombre, por ejemplo `mi-correo`.
2. Menú **Firestore Database** → **Crear base de datos** → modo producción → ubicación `southamerica-east1` (São Paulo).
3. Pestaña **Reglas** → pegá el contenido de `firestore.rules` tal cual → **Publicar**. (Por ahora nadie puede leer nada; tu UID se pone en el paso 4.)
4. Menú **Authentication** → **Comenzar** → **Google** → habilitar → guardar.
5. ⚙️ **Configuración del proyecto** → **Tus apps** → ícono `</>` (Web) → registrar → copiá el `firebaseConfig`.
6. En GitHub, editá `panel/config.js` y pegá el `firebaseConfig`.

## Paso 2 — Clave para el Worker (cuenta de servicio)

1. ⚙️ **Configuración del proyecto** → pestaña **Cuentas de servicio**.
2. **Generar nueva clave privada** → se descarga un archivo `.json`.
3. Guardalo bien y **no lo subas a GitHub nunca** (da acceso total a tu base de datos).

## Paso 3 — Crear el Worker en Cloudflare

1. Creá una cuenta gratis en <https://dash.cloudflare.com>.
2. **Workers & Pages** → **Create** → **Start with Hello World** → nombre `correo-propio` → **Deploy**.
3. **Edit code** → borrá todo → pegá el contenido de `worker/worker.js` → **Deploy**.
4. En el worker → **Settings** → **Variables and Secrets** → **Add**:
   - `FIREBASE_SERVICE_ACCOUNT` → tipo **Secret** → abrí el `.json` del paso 2 con el Bloc de notas, copiá **todo** y pegalo.
   - `CLAVE_TEST` → tipo **Secret** → una palabra secreta cualquiera (ej. `pepino123`).
   - `REENVIAR_A` → *(opcional)* tu Gmail, si además querés una copia ahí.
5. **Deploy**.

### Probarlo sin dominio todavía

Entrá en el navegador a:

```
https://correo-propio.TU-USUARIO.workers.dev/test?clave=pepino123
```

Si dice **✅ Correo de prueba guardado**, abrí el panel y tiene que aparecer.

## Paso 4 — Publicar el panel (GitHub Pages)

1. En el repo → **Settings** → **Pages** → Source: **Deploy from a branch** → rama `main`, carpeta `/ (root)` → **Save**.
2. El panel queda en `https://TU-USUARIO.github.io/NOMBRE-DEL-REPO/panel/`.
3. En Firebase → **Authentication** → **Configuración** → **Dominios autorizados** → agregá `TU-USUARIO.github.io`.
4. Abrí el panel y entrá con Google. Te va a aparecer **🔒 Sin acceso** con tu **UID** → **Copiar UID**.
5. Firebase → **Firestore** → **Reglas** → reemplazá `PEGAR_TU_UID` por tu UID → **Publicar**.
6. Recargá el panel: ya entrás. (En el repo podés dejar `firestore.rules` con `PEGAR_TU_UID`, no hace falta poner el UID ahí.)

> El repo puede ser público: no tiene nada secreto ni tu correo (la seguridad la dan las reglas de Firestore con tu UID). Lo único que nunca va al repo es el `.json` de la cuenta de servicio.
> Ojo: GitHub Pages en repos privados requiere un plan pago de GitHub. Si el repo es privado y tu plan es gratis, alternativa: subir solo la carpeta `panel` a Firebase Hosting o a Cloudflare Pages.

## Paso 5 — El dominio (cuando lo compres)

1. Comprá el dominio en <https://nic.ar>.
2. En Cloudflare → **Add a domain** → plan **Free** → te da 2 *nameservers*.
3. En NIC Argentina → tu dominio → **Delegaciones** → poné los 2 nameservers de Cloudflare. (Puede tardar unas horas.)
4. En Cloudflare → tu dominio → **Email** → **Email Routing** → **Enable** (agrega solo los registros MX).
5. **Routing rules** → **Catch-all address** → acción **Send to a Worker** → `correo-propio` → **Save** → activarlo.
6. Listo: cualquier `algo@tudominio.com.ar` llega al panel. Mandate un mail de prueba desde tu Gmail.

## Usuarios para amigos

Desde el panel (personita → **Administrar usuarios**) creás cuentas con **usuario y contraseña provisoria**.
Cada amigo recibe los correos que empiezan con su nombre: `juan@tudominio.com.ar` o `juan.loquequiera@tudominio.com.ar`,
y ve solo los suyos. La primera vez que entra, el panel le pide que elija su propia contraseña.

Requisitos (una sola vez):
1. Firebase → **Authentication** → **Método de acceso** → **Correo electrónico/contraseña** → Habilitar.
2. Pegar en Firestore → **Reglas** el contenido actual de `firestore.rules`.

Para probar sin dominio: `https://TU-WORKER.workers.dev/test?clave=TU_CLAVE&para=juan.prueba@tudominio.com.ar`

Notas:
- Vos, como administrador, podés ver los correos de tus amigos (filtro "Todos, con amigos").
- Solo tus correos (no los de tus amigos) se reenvían a `REENVIAR_A`.
- Al eliminar un usuario ya no puede entrar y sus direcciones vuelven a ser tuyas.

---

## Límites a tener en cuenta

- **Solo recibe.** Para enviar desde tu dominio hace falta otro servicio.
- Los **adjuntos no se guardan**, solo se muestra el nombre y el tamaño (Firestore admite ~1 MB por documento).
- Correos muy largos se recortan.
- Todo entra en los planes gratis de Cloudflare y Firebase para uso personal.
