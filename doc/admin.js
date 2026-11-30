// Panel de administrador. La contraseña se verifica en Google Apps Script, no aquí.
let rarezaActual = "", clave = "", propias = [], edicionesActuales = [], idCarta = "", seleccion = 0;

async function api(accion, datos = {}) {
  const r = await fetch(CONFIG.urlScript, {
    method: "POST",
    body: JSON.stringify({ accion, clave, ...datos }),
    signal: AbortSignal.timeout(30000)
  });
  const res = await r.json();
  if (!res.ok) throw new Error(res.error);
  return res;
}

const aviso = t => $("estadoAdmin").textContent = t;
const nuevoId = () => "C" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();

$("verAdmin").onclick = () => {
  $("admin").showModal();
  if (!CONFIG.urlScript) $("errorLogin").textContent = "Primero conecta tu hoja de Google (ver LEEME.md).";
};
function pintarTasa(t) {
  if (Number(t) > 0) { tasa = Number(t); $("cTasa").value = tasa; }
  pintarCartas(); pintarCarrito();
}

$("formTasa").onsubmit = async e => {
  e.preventDefault();
  $("guardarTasa").disabled = true;
  aviso("Guardando valor del dólar...");
  try {
    const res = await api("tasa", { tasa: Number($("cTasa").value) });
    pintarTasa(res.tasa);
    pintarPropias(propias);
    aviso("Valor del dólar guardado: 1 USD = " + res.tasa + " CUP.");
  } catch (err) { aviso(err.message); }
  $("guardarTasa").disabled = false;
};
$("cerrarAdmin").onclick = () => $("admin").close();

$("login").onsubmit = async e => {
  e.preventDefault();
  if (!CONFIG.urlScript) return;
  clave = $("clave").value;
  $("errorLogin").textContent = "Entrando...";
  try {
    const ent = await api("entrar");
    pintarPropias(ent.cartas); pintarTasa(ent.tasa);
    $("login").hidden = true; $("panel").hidden = false;
    $("clave").value = ""; $("errorLogin").textContent = "";
  } catch (err) { $("errorLogin").textContent = err.message; }
};

$("formBuscar").onsubmit = async e => {
  e.preventDefault();
  cerrarFormulario();
  $("resultados").textContent = "Buscando...";
  try {
    const { resultados } = await api("buscar", { consulta: $("consulta").value });
    $("resultados").replaceChildren(...resultados.map(c => {
      const b = crear("button", c.nombre + " — " + c.tipo, "resultado");
      b.type = "button";
      b.onclick = () => elegir(c);
      return b;
    }));
    if (!resultados.length) $("resultados").textContent = "Sin resultados. Usa el nombre en inglés o el código.";
    else if (resultados.length === 1) elegir(resultados[0]);
  } catch (err) { $("resultados").textContent = err.message; }
};

function mostrarFoto() {
  const url = $("cImagen").value.trim();
  $("vista").hidden = !url;
  if (url) $("vista").src = url;
}
$("cImagen").onchange = mostrarFoto;

const RAREZAS = ["Common", "Short Print", "Rare", "Super Rare", "Ultra Rare", "Secret Rare", "Ultimate Rare",
  "Ghost Rare", "Gold Rare", "Premium Gold Rare", "Platinum Rare", "Starlight Rare", "Collector's Rare",
  "Prismatic Secret Rare", "Quarter Century Secret Rare", "Gold Secret Rare", "Platinum Secret Rare",
  "Mosaic Rare", "Shatterfoil Rare", "Starfoil Rare", "Holographic Rare", "Normal Parallel Rare",
  "Super Parallel Rare", "Ultra Parallel Rare", "Pharaoh's Rare"];

// Llena el selector de rareza; "extra" agrega una rareza que no esté en la lista.
function llenarRarezas(actual) {
  const lista = actual && !RAREZAS.includes(actual) ? [...RAREZAS, actual] : RAREZAS;
  $("cRareza").replaceChildren(...[["", "Sin rareza / sin brillo"], ...lista.map(r => [r, r])].map(([v, t]) => {
    const o = crear("option", t); o.value = v; return o;
  }));
  $("cRareza").value = actual || "";
}

function rarezaDe(detalle) {
  return String(detalle).split(" · ").map(p => p.trim()).find(p => RAREZAS.includes(p)) || "";
}

// Carta nueva: arma el detalle completo. Carta existente: solo cambia la parte de la rareza.
function detalleSugerido() {
  const e = edicionesActuales[$("edicion").value];
  $("cDetalle").value = [e && e.codigo, $("cRareza").value, $("cEstado").value].filter(Boolean).join(" · ");
}
$("edicion").onchange = () => {
  const e = edicionesActuales[$("edicion").value];
  llenarRarezas(e && e.rareza);
  detalleSugerido();
};
$("cEstado").onchange = detalleSugerido;
$("cRareza").onchange = () => {
  if (!$("campoEdicion").hidden) return detalleSugerido();
  const partes = $("cDetalle").value.split(" · ").map(p => p.trim()).filter(Boolean);
  const i = partes.findIndex(p => RAREZAS.includes(p) || p === rarezaActual);
  const nueva = $("cRareza").value;
  if (i >= 0) { if (nueva) partes[i] = nueva; else partes.splice(i, 1); }
  else if (nueva) partes.splice(Math.min(1, partes.length), 0, nueva);
  rarezaActual = nueva;
  $("cDetalle").value = partes.join(" · ");
};

function abrirFormulario(titulo, nueva) {
  $("formCarta").hidden = false;
  $("tituloCarta").textContent = titulo;
  $("campoEdicion").hidden = $("campoEstado").hidden = !nueva;
  aviso("");
  $("formCarta").scrollIntoView({ block: "nearest" });
}

function cerrarFormulario() {
  seleccion++;
  $("formCarta").hidden = true;
  $("formCarta").reset();
  $("vista").hidden = true;
  $("guardarCarta").disabled = false;
}
$("cancelar").onclick = cerrarFormulario;

async function elegir(c) {
  cerrarFormulario();
  const turno = seleccion;
  idCarta = nuevoId();
  edicionesActuales = c.ediciones;
  $("edicion").replaceChildren(...c.ediciones.map((e, i) => {
    const o = crear("option", `${e.codigo} · ${e.rareza} · ${e.caja}`);
    o.value = i;
    return o;
  }));
  $("cNombre").value = c.nombre;
  llenarRarezas(c.ediciones[0] && c.ediciones[0].rareza);
  detalleSugerido();
  abrirFormulario(c.nombre, true);
  aviso("Descargando foto...");
  $("guardarCarta").disabled = true;
  try {
    const { imagen } = await api("foto", { cardId: c.cardId });
    if (turno !== seleccion) return;      // ya se eligió otra carta
    $("cImagen").value = imagen; mostrarFoto(); aviso("");
  } catch (err) {
    if (turno !== seleccion) return;
    aviso("No se pudo traer la foto; puedes guardar sin ella. " + err.message);
  }
  $("guardarCarta").disabled = false;
}

function editar(c) {
  cerrarFormulario();
  idCarta = c.id;
  rarezaActual = rarezaDe(c.detalle);
  llenarRarezas(rarezaActual);
  $("cNombre").value = c.nombre; $("cDetalle").value = c.detalle;
  $("cPrecio").value = c.precio; $("cStock").value = c.stock; $("cImagen").value = c.imagen;
  abrirFormulario("Editar: " + c.nombre, false);
  mostrarFoto();
}

function pintarPropias(lista) {
  propias = lista;
  $("misCartas").replaceChildren(...propias.map(c => {
    const fila = crear("div", undefined, "fila");
    const info = crear("div");
    info.append(crear("div", c.nombre), crear("small", `${c.detalle} — ${dinero(c.precio)} — hay ${c.stock}`));
    const botones = crear("div", undefined, "cant");
    const ed = crear("button", "Editar", "sec"), del = crear("button", "Quitar", "sec");
    ed.type = del.type = "button";
    ed.onclick = () => editar(c);
    del.onclick = async () => {
      if (!confirm(`¿Quitar "${c.nombre}" de la tienda?`)) return;
      try { pintarPropias((await api("quitar", { id: c.id })).cartas); cerrarFormulario(); await iniciar(); }
      catch (err) { aviso(err.message); }
    };
    botones.append(ed, del);
    fila.append(info, botones);
    return fila;
  }));
  if (!propias.length) $("misCartas").textContent = "Todavía no tienes cartas.";
}

$("formCarta").onsubmit = async e => {
  e.preventDefault();
  $("guardarCarta").disabled = true;
  aviso("Guardando...");
  try {
    const res = await api("guardar", { carta: {
      id: idCarta, nombre: $("cNombre").value, detalle: $("cDetalle").value,
      precio: Number($("cPrecio").value), stock: Number($("cStock").value), imagen: $("cImagen").value
    } });
    pintarPropias(res.cartas);
    cerrarFormulario();
    aviso("Carta guardada.");
    await iniciar();               // actualiza la tienda
  } catch (err) {
    aviso(err.message);
    $("guardarCarta").disabled = false;
  }
};
