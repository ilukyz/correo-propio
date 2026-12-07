/**
 * CORREO PROPIO — Worker de Cloudflare
 * ------------------------------------
 * Recibe los correos que llegan a tu dominio (Cloudflare Email Routing)
 * y los guarda en Firebase Firestore, en la colección "correos".
 * Después los leés desde el panel (carpeta /panel).
 *
 * No necesita instalar nada: podés pegar este archivo entero en el
 * editor de Workers de Cloudflare.
 *
 * Variables que tenés que cargar en Cloudflare (Settings → Variables and Secrets):
 *   FIREBASE_SERVICE_ACCOUNT  (Secret)  → el contenido COMPLETO del archivo .json
 *                                         de la cuenta de servicio de Firebase.
 *   REENVIAR_A                (opcional) → un correo (ej. tu Gmail) para recibir
 *                                         además una copia. Tiene que estar
 *                                         verificado en Email Routing.
 *   CLAVE_TEST                (opcional) → una palabra secreta para probar el
 *                                         guardado entrando a /test?clave=...
 *                                         (con &para=juan.algo@tudominio.com.ar simula
 *                                         un correo para un amigo)
 *
 * Usuarios amigos: si la dirección empieza con el nombre de un usuario (ej. "juan"
 * → juan@, juan123@, juan.algo@), el correo queda guardado como suyo.
 * Cualquier otra dirección es del administrador.
 */

const COLECCION = "correos";
const MAX_TEXTO = 200000; // caracteres máximos de texto que se guardan
const MAX_HTML = 500000;  // caracteres máximos de HTML (Firestore admite ~1 MB por documento)

export default {
  // Se ejecuta cada vez que llega un correo
  async email(message, env, ctx) {
    let guardado = false;
    let dueno = null;
    try {
      const bytes = new Uint8Array(await new Response(message.raw).arrayBuffer());
      const mail = parsearCorreo(bytes);
      const para = (message.to || "").toLowerCase();
      dueno = await buscarDueno(env, para);

      await guardarEnFirestore(env, {
        para,
        dueno: dueno ? dueno.uid : "",
        usuario: dueno ? dueno.usuario : "",
        de: (message.from || mail.deCorreo || "").toLowerCase(),
        deNombre: mail.deNombre || "",
        asunto: mail.asunto || "(sin asunto)",
        texto: recortar(mail.texto, MAX_TEXTO),
        html: recortar(mail.html, MAX_HTML),
        resumen: crearResumen(mail.texto || htmlATexto(mail.html)),
        adjuntos: mail.adjuntos,
        tamano: message.rawSize || bytes.length,
        recibido: new Date(),
        leido: false,
      });
      guardado = true;
    } catch (err) {
      console.log("Error guardando el correo:", err && err.stack ? err.stack : err);
    }

    // Solo se reenvían a tu Gmail los correos tuyos (no los de tus amigos)
    if (env.REENVIAR_A && !dueno) {
      try {
        await message.forward(env.REENVIAR_A);
      } catch (err) {
        console.log("No se pudo reenviar:", err);
      }
    } else if (!guardado) {
      throw new Error("No se pudo guardar el correo en Firestore (ver logs).");
    }
  },

  // Si entrás a la URL del worker desde el navegador
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/test") {
      if (!env.CLAVE_TEST || url.searchParams.get("clave") !== env.CLAVE_TEST) {
        return texto("No autorizado. Revisá la variable CLAVE_TEST.", 401);
      }
      try {
        const para = (url.searchParams.get("para") || "prueba@midominio.com.ar").toLowerCase();
        const dueno = await buscarDueno(env, para);
        await guardarEnFirestore(env, {
          para,
          dueno: dueno ? dueno.uid : "",
          usuario: dueno ? dueno.usuario : "",
          de: "test@ejemplo.com",
          deNombre: "Correo de prueba",
          asunto: "✅ Prueba del worker",
          texto: "Si ves este correo en el panel, el worker y Firestore están bien conectados.",
          html: "<h2>¡Funciona! ✅</h2><p>Si ves este correo en el panel, el worker y Firestore están bien conectados.</p>",
          resumen: "Si ves este correo en el panel, el worker y Firestore están bien conectados.",
          adjuntos: [],
          tamano: 0,
          recibido: new Date(),
          leido: false,
        });
        return texto("✅ Correo de prueba guardado para " + para +
          (dueno ? " (es del usuario " + dueno.usuario + ")" : " (es tuyo)") + ". Abrí el panel para verlo.");
      } catch (err) {
        return texto("❌ Error: " + (err && err.message ? err.message : err), 500);
      }
    }

    return texto("Worker de correo funcionando ✅");
  },
};

function texto(t, status = 200) {
  return new Response(t, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
}

/* =========================================================
 *  FIRESTORE (vía REST, con la cuenta de servicio)
 * ========================================================= */

let tokenCache = null;

async function obtenerToken(env) {
  if (tokenCache && tokenCache.vence > Date.now() + 60000) return tokenCache;

  if (!env.FIREBASE_SERVICE_ACCOUNT) {
    throw new Error("Falta la variable FIREBASE_SERVICE_ACCOUNT");
  }
  let cuenta;
  try {
    cuenta = JSON.parse(env.FIREBASE_SERVICE_ACCOUNT);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT no es un JSON válido (pegá el archivo completo)");
  }

  const ahora = Math.floor(Date.now() / 1000);
  const cabecera = { alg: "RS256", typ: "JWT" };
  const datos = {
    iss: cuenta.client_email,
    scope: "https://www.googleapis.com/auth/datastore",
    aud: "https://oauth2.googleapis.com/token",
    iat: ahora,
    exp: ahora + 3600,
  };
  const sinFirmar = b64url(utf8(JSON.stringify(cabecera))) + "." + b64url(utf8(JSON.stringify(datos)));

  const clave = await crypto.subtle.importKey(
    "pkcs8",
    pemABytes(cuenta.private_key),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", clave, utf8(sinFirmar));
  const jwt = sinFirmar + "." + b64url(new Uint8Array(firma));

  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
      assertion: jwt,
    }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error("Google no dio el token: " + JSON.stringify(json));

  tokenCache = {
    token: json.access_token,
    proyecto: cuenta.project_id,
    vence: Date.now() + (json.expires_in || 3600) * 1000,
  };
  return tokenCache;
}

async function guardarEnFirestore(env, doc) {
  const { token, proyecto } = await obtenerToken(env);
  const url = `https://firestore.googleapis.com/v1/projects/${proyecto}/databases/(default)/documents/${COLECCION}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: "Bearer " + token, "content-type": "application/json" },
    body: JSON.stringify({ fields: aCamposFirestore(doc) }),
  });
  if (!res.ok) throw new Error("Firestore respondió " + res.status + ": " + (await res.text()));
}

// Devuelve { uid: gmail del amigo, usuario } si la dirección es de un amigo, o null si es del admin.
// Le pertenece al amigo cuyo nombre sea el comienzo de la dirección (si hay varios, el más largo):
// con el usuario "navo", navo@, navo123@, navopenecorto@ y navo.discord@ son todas suyas.
let nombresCache = null;

async function listarNombres(env) {
  if (nombresCache && nombresCache.vence > Date.now()) return nombresCache.lista;
  const { token, proyecto } = await obtenerToken(env);
  const lista = [];
  let pagina = "";
  do {
    const url = `https://firestore.googleapis.com/v1/projects/${proyecto}/databases/(default)/documents/nombres?pageSize=300` +
      (pagina ? "&pageToken=" + encodeURIComponent(pagina) : "");
    const res = await fetch(url, { headers: { authorization: "Bearer " + token } });
    if (!res.ok) throw new Error("Firestore respondió " + res.status);
    const json = await res.json();
    for (const d of json.documents || []) {
      const nombre = d.name.split("/").pop();
      const email = d.fields && d.fields.email && d.fields.email.stringValue;
      if (nombre && email) lista.push({ nombre: nombre.toLowerCase(), email: email.toLowerCase() });
    }
    pagina = json.nextPageToken || "";
  } while (pagina);
  nombresCache = { lista, vence: Date.now() + 60000 }; // se refresca cada 1 minuto
  return lista;
}

async function buscarDueno(env, para) {
  const local = (para.split("@")[0] || "").toLowerCase();
  try {
    const candidatos = (await listarNombres(env)).filter((n) => local.startsWith(n.nombre));
    if (!candidatos.length) return null;
    candidatos.sort((a, b) => b.nombre.length - a.nombre.length);
    return { uid: candidatos[0].email, usuario: candidatos[0].nombre };
  } catch (err) {
    console.log("No se pudo buscar el dueño de " + para + ":", err);
    return null;
  }
}

function aValorFirestore(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (typeof v === "boolean") return { booleanValue: v };
  if (typeof v === "number") {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (typeof v === "string") return { stringValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(aValorFirestore) } };
  if (typeof v === "object") return { mapValue: { fields: aCamposFirestore(v) } };
  return { stringValue: String(v) };
}

function aCamposFirestore(obj) {
  const campos = {};
  for (const [k, v] of Object.entries(obj)) campos[k] = aValorFirestore(v);
  return campos;
}

function utf8(str) {
  return new TextEncoder().encode(str);
}

function b64url(bytes) {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function pemABytes(pem) {
  const b64 = String(pem)
    .replace(/\\n/g, "\n")
    .replace(/-----[^-]+-----/g, "")
    .replace(/\s+/g, "");
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out.buffer;
}

/* =========================================================
 *  LECTOR DE CORREOS (MIME) — sin librerías
 * ========================================================= */

export function parsearCorreo(bytes) {
  const crudo = bytesABinario(bytes);
  const resultado = { asunto: "", deNombre: "", deCorreo: "", texto: "", html: "", adjuntos: [] };

  const { cabeceras } = separarParte(crudo);
  resultado.asunto = decodificarCabecera(cabeceras["subject"] || "").trim();

  const de = decodificarCabecera(cabeceras["from"] || "");
  const m = de.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>/);
  if (m) {
    resultado.deNombre = m[1].trim();
    resultado.deCorreo = m[2].trim();
  } else {
    resultado.deCorreo = de.trim();
  }

  recorrerParte(crudo, resultado, 0);
  return resultado;
}

function recorrerParte(crudo, res, nivel) {
  if (nivel > 10) return;
  const { cabeceras, cuerpo } = separarParte(crudo);
  const ct = parsearParametros(cabeceras["content-type"] || "text/plain");
  const tipo = ct.valor.toLowerCase();
  const disp = parsearParametros(cabeceras["content-disposition"] || "");
  const codificacion = (cabeceras["content-transfer-encoding"] || "").trim().toLowerCase();

  if (tipo.startsWith("multipart/") && ct.params.boundary) {
    for (const sub of dividirMultipart(cuerpo, ct.params.boundary)) {
      recorrerParte(sub, res, nivel + 1);
    }
    return;
  }

  const nombre = decodificarCabecera(disp.params.filename || ct.params.name || "");
  const esAdjunto = disp.valor.toLowerCase() === "attachment" || !!nombre;

  if (!esAdjunto && (tipo === "text/plain" || tipo === "text/html")) {
    const contenido = aTexto(decodificarCuerpo(cuerpo, codificacion), ct.params.charset);
    if (tipo === "text/plain" && !res.texto) res.texto = contenido;
    if (tipo === "text/html" && !res.html) res.html = contenido;
    return;
  }

  res.adjuntos.push({
    nombre: nombre || "(sin nombre)",
    tipo,
    tamano: decodificarCuerpo(cuerpo, codificacion).length,
  });
}

function bytesABinario(bytes) {
  let s = "";
  const trozo = 0x8000;
  for (let i = 0; i < bytes.length; i += trozo) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + trozo));
  }
  return s;
}

function separarParte(crudo) {
  const m = crudo.match(/\r?\n\r?\n/);
  const corte = m ? m.index : crudo.length;
  const textoCab = crudo.slice(0, corte);
  const cuerpo = m ? crudo.slice(corte + m[0].length) : "";
  const cabeceras = {};
  for (const linea of textoCab.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const i = linea.indexOf(":");
    if (i <= 0) continue;
    const clave = linea.slice(0, i).trim().toLowerCase();
    if (!(clave in cabeceras)) cabeceras[clave] = linea.slice(i + 1).trim();
  }
  return { cabeceras, cuerpo };
}

function parsearParametros(valor) {
  const partes = valor.split(";");
  const params = {};
  const extendidos = {};
  for (const p of partes.slice(1)) {
    const i = p.indexOf("=");
    if (i < 0) continue;
    let k = p.slice(0, i).trim().toLowerCase();
    let v = p.slice(i + 1).trim().replace(/^"(.*)"$/, "$1");
    // RFC 2231: filename*=utf-8''nombre%20raro.pdf  /  filename*0*=...
    const ext = k.match(/^([^*]+)\*(\d+)?\*?$/);
    if (ext) {
      const base = ext[1];
      extendidos[base] = (extendidos[base] || "") + v;
      continue;
    }
    params[k] = v;
  }
  for (const [k, v] of Object.entries(extendidos)) {
    const m = v.match(/^([^']*)'[^']*'(.*)$/);
    try {
      params[k] = m ? decodeURIComponent(m[2]) : decodeURIComponent(v);
    } catch {
      params[k] = m ? m[2] : v;
    }
  }
  return { valor: partes[0].trim(), params };
}

function dividirMultipart(cuerpo, boundary) {
  const sep = "--" + boundary;
  const trozos = cuerpo.split(sep);
  const partes = [];
  for (let i = 1; i < trozos.length; i++) {
    let t = trozos[i];
    if (t.startsWith("--")) break; // cierre
    t = t.replace(/^[ \t]*\r?\n/, "").replace(/\r?\n$/, "");
    partes.push(t);
  }
  return partes;
}

function decodificarCuerpo(cuerpo, codificacion) {
  if (codificacion === "base64") {
    try {
      return atob(cuerpo.replace(/[^A-Za-z0-9+/=]/g, ""));
    } catch {
      return cuerpo;
    }
  }
  if (codificacion === "quoted-printable") return decodificarQP(cuerpo);
  return cuerpo;
}

function decodificarQP(s) {
  return s
    .replace(/[ \t]+(\r?\n)/g, "$1")
    .replace(/=\r?\n/g, "")
    .replace(/=([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function aTexto(binario, charset) {
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i) & 0xff;
  const cs = (charset || "utf-8").toLowerCase().replace(/^"|"$/g, "");
  try {
    return new TextDecoder(cs).decode(bytes);
  } catch {
    if (/^(iso-8859-1|latin1|windows-1252|us-ascii|ascii)$/.test(cs)) return binario;
    try {
      return new TextDecoder("utf-8").decode(bytes);
    } catch {
      return binario;
    }
  }
}

function decodificarCabecera(valor) {
  return valor
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?)/g, "$1")
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_, charset, enc, txt) => {
      let bin;
      if (enc.toUpperCase() === "B") {
        try {
          bin = atob(txt);
        } catch {
          return txt;
        }
      } else {
        bin = txt.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (__, h) => String.fromCharCode(parseInt(h, 16)));
      }
      return aTexto(bin, charset);
    });
}

function htmlATexto(html) {
  return (html || "")
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(+n));
}

function crearResumen(t) {
  return (t || "").replace(/\s+/g, " ").trim().slice(0, 180);
}

function recortar(t, max) {
  t = t || "";
  return t.length > max ? t.slice(0, max) + "\n\n[... recortado ...]" : t;
}
