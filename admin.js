// Panel de administrador. La contraseña se verifica en Google Apps Script, no aquí.
let rarezaActual = "", clave = "", propias = [], edicionesActuales = [], idCarta = "", seleccion = 0, editando = false;
let cola = Promise.resolve(), temporizador;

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

// ===== Avisos =====
function toast(texto, error) {
  const el = $("toast");
  el.textContent = texto;
  el.className = "on" + (error ? " err" : "");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.className = "", 3200);
}
const aviso = t => $("estadoAdmin").textContent = t;
const fallo = err => { aviso(err.message); toast(err.message, true); };
const nuevoId = () => "C" + Date.now().toString(36).toUpperCase() + Math.random().toString(36).slice(2, 5).toUpperCase();
const corto = n => "$" + Number(n).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const refrescarTienda = () => { clearTimeout(temporizador); temporizador = setTimeout(iniciar, 1200); };

// Convierte el tipo de la base de datos (inglés) al tipo que usan los filtros de la tienda.
function tipoDe(texto) {
  const t = String(texto || "").toLowerCase();
  if (t.includes("spell")) return "magia";
  if (t.includes("trap")) return "trampa";
  if (t.includes("xyz")) return "xyz";
  if (t.includes("link")) return "link";
  if (t.includes("synchro")) return "sincronia";
  if (t.includes("fusion")) return "fusion";
  if (t.includes("ritual")) return "ritual";
  if (t.includes("monster")) return "monstruo";
  return "";
}

// ===== Pestañas =====
function irA(nombre) {
  document.querySelectorAll(".tab").forEach(t => t.classList.toggle("on", t.dataset.tab === nombre));
  ["inventario", "agregar", "ajustes"].forEach(n => $("tab-" + n).hidden = n !== nombre);
  $("admin").scrollTop = 0;
}
document.querySelectorAll(".tab").forEach(t => t.onclick = () => {
  if (t.dataset.tab === "agregar" && editando) cerrarFormulario();
  irA(t.dataset.tab);
});

// ===== Entrar / salir =====
$("verAdmin").onclick = () => {
  $("admin").showModal();
  if (!CONFIG.urlScript) $("errorLogin").textContent = "Primero conecta tu hoja de Google (ver LEEME.md).";
};
$("cerrarAdmin").onclick = () => $("admin").close();
$("verClave").onclick = () => {
  const oculta = $("clave").type === "password";
  $("clave").type = oculta ? "text" : "password";
  $("verClave").textContent = oculta ? "🙈" : "👁";
};

$("login").onsubmit = async e => {
  e.preventDefault();
  if (!CONFIG.urlScript) return;
  clave = $("clave").value;
  $("entrar").disabled = true;
  $("errorLogin").textContent = "Entrando...";
  try {
    const ent = await api("entrar");
    propias = ent.cartas;
    pintarTasa(ent.tasa);
    pintarInventario();
    $("login").hidden = true;
    $("panel").hidden = $("tabs").hidden = $("salir").hidden = false;
    $("admSub").textContent = "Gestiona tu inventario y tus precios";
    $("clave").value = ""; $("errorLogin").textContent = "";
    irA("inventario");
  } catch (err) { $("errorLogin").textContent = err.message; }
  $("entrar").disabled = false;
};

$("salir").onclick = () => {
  clave = ""; propias = [];
  cerrarFormulario();
  $("panel").hidden = $("tabs").hidden = $("salir").hidden = true;
  $("login").hidden = false;
  $("admSub").textContent = "Entra para gestionar tu tienda";
};

// ===== Valor del dólar =====
function pintarEjemplo() {
  const t = Number($("cTasa").value);
  $("ejemploTasa").textContent = t > 0 ? `Ejemplo: una carta de $1.00 USD se mostrará a ${Math.round(t).toLocaleString("es-CU")} CUP.` : "";
}
$("cTasa").oninput = pintarEjemplo;

function pintarTasa(t) {
  if (Number(t) > 0) { tasa = Number(t); $("cTasa").value = tasa; }
  pintarEjemplo(); pintarCartas(); pintarCarrito();
}

$("formTasa").onsubmit = async e => {
  e.preventDefault();
  $("guardarTasa").disabled = true;
  try {
    const res = await api("tasa", { tasa: Number($("cTasa").value) });
    pintarTasa(res.tasa);
    pintarInventario();
    toast("✅ Dólar guardado: 1 USD = " + res.tasa + " CUP");
  } catch (err) { toast(err.message, true); }
  $("guardarTasa").disabled = false;
};

// ===== Buscar en la base de cartas =====
$("formBuscar").onsubmit = async e => {
  e.preventDefault();
  cerrarFormulario();
  $("resultados").textContent = "Buscando...";
  try {
    const { resultados } = await api("buscar", { consulta: $("consulta").value });
    $("resultados").replaceChildren(...resultados.map(c => {
      const b = crear("button", undefined, "resultado");
      b.type = "button";
      b.append(crear("span", c.nombre), crear("small", c.tipo));
      b.onclick = () => elegir(c);
      return b;
    }));
    if (!resultados.length) $("resultados").textContent = "Sin resultados. Usa el nombre en inglés o el código.";
    else if (resultados.length === 1) elegir(resultados[0]);
  } catch (err) { $("resultados").textContent = err.message; }
};

// ===== Formulario de carta =====
const RAREZAS = ["Common", "Short Print", "Rare", "Super Rare", "Ultra Rare", "Secret Rare", "Ultimate Rare",
  "Ghost Rare", "Gold Rare", "Premium Gold Rare", "Platinum Rare", "Starlight Rare", "Collector's Rare",
  "Prismatic Secret Rare", "Quarter Century Secret Rare", "Gold Secret Rare", "Platinum Secret Rare",
  "Mosaic Rare", "Shatterfoil Rare", "Starfoil Rare", "Holographic Rare", "Normal Parallel Rare",
  "Super Parallel Rare", "Ultra Parallel Rare", "Pharaoh's Rare"];

// Llena el selector de rareza; agrega la actual si no está en la lista.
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

// Vista previa con el mismo brillo que tendrá en la tienda.
function pintarPrevia() {
  const nv = nivelBrillo($("cDetalle").value);
  $("prevCarta").className = "pv" + (nv ? " nv-" + nv : "");
}
$("cDetalle").oninput = pintarPrevia;

function mostrarFoto() {
  const url = $("cImagen").value.trim();
  $("vista").hidden = !url;
  $("sinFoto").hidden = !!url;
  $("sinFoto").textContent = "Sin foto";
  if (url) $("vista").src = url; else $("vista").removeAttribute("src");
}
$("cImagen").onchange = mostrarFoto;
$("vista").onerror = () => {
  $("vista").hidden = true;
  $("sinFoto").hidden = false;
  $("sinFoto").textContent = "No se pudo cargar";
};

// Carta nueva: arma el detalle completo. Carta existente: solo cambia la parte de la rareza.
function detalleSugerido() {
  const e = edicionesActuales[$("edicion").value];
  $("cDetalle").value = [e && e.codigo, $("cRareza").value, $("cEstado").value].filter(Boolean).join(" · ");
  pintarPrevia();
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
  pintarPrevia();
};

$("cPrecio").oninput = () => {
  const p = Number($("cPrecio").value);
  $("cupVista").textContent = p > 0 ? "≈ " + cup(p) : "";
};
const moverStock = d => { $("cStock").value = Math.max(0, (Number($("cStock").value) || 0) + d); };
$("stockMenos").onclick = () => moverStock(-1);
$("stockMas").onclick = () => moverStock(1);

function abrirFormulario(titulo, nueva) {
  editando = !nueva;
  $("formCarta").hidden = false;
  $("tituloCarta").textContent = titulo;
  $("campoEdicion").hidden = $("campoEstado").hidden = !nueva;
  $("bloqueBuscar").hidden = !nueva;
  $("resultados").hidden = true;
  aviso("");
  $("cPrecio").oninput();
  $("formCarta").scrollIntoView({ block: "nearest" });
}

function cerrarFormulario() {
  seleccion++;
  editando = false;
  $("formCarta").hidden = true;
  $("formCarta").reset();
  mostrarFoto(); pintarPrevia();
  $("cupVista").textContent = "";
  $("bloqueBuscar").hidden = false;
  $("resultados").hidden = false;
  $("guardarCarta").disabled = false;
}
$("cancelar").onclick = () => {
  const eraEdicion = editando;
  cerrarFormulario();
  if (eraEdicion) irA("inventario");
};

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
  $("cTipo").value = tipoDe(c.tipo);       // el tipo se detecta solo: así funcionan los filtros
  $("cStock").value = 1;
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
  $("cNombre").value = c.nombre; $("cDetalle").value = c.detalle; $("cTipo").value = c.tipo || "";
  $("cPrecio").value = c.precio; $("cStock").value = c.stock; $("cImagen").value = c.imagen;
  abrirFormulario("Editar: " + c.nombre, false);
  irA("agregar");
  mostrarFoto(); pintarPrevia();
}

$("formCarta").onsubmit = async e => {
  e.preventDefault();
  $("guardarCarta").disabled = true;
  aviso("Guardando...");
  try {
    const res = await api("guardar", { carta: {
      id: idCarta, nombre: $("cNombre").value, detalle: $("cDetalle").value, tipo: $("cTipo").value,
      precio: Number($("cPrecio").value), stock: Number($("cStock").value), imagen: $("cImagen").value
    } });
    propias = res.cartas;
    cerrarFormulario();
    pintarInventario();
    irA("inventario");
    toast("✅ Carta guardada");
    refrescarTienda();
  } catch (err) {
    fallo(err);
    $("guardarCarta").disabled = false;
  }
};

// ===== Inventario =====
function cambiarStock(c, delta) {
  const nuevo = Math.max(0, c.stock + delta);
  if (nuevo === c.stock) return;
  c.stock = nuevo;
  pintarInventario();
  // Los cambios se guardan de uno en uno para que no se pisen.
  cola = cola.then(() => api("guardar", { carta: c }))
    .then(refrescarTienda)
    .catch(async err => {
      toast(err.message, true);
      try { propias = (await api("entrar")).cartas; pintarInventario(); } catch {}
    });
}

function pintarInventario() {
  const unidades = propias.reduce((s, c) => s + c.stock, 0);
  const valor = propias.reduce((s, c) => s + c.stock * c.precio, 0);
  const agotadas = propias.filter(c => c.stock < 1).length;
  $("stats").replaceChildren(...[
    ["🃏", propias.length, "Cartas"], ["📦", unidades, "Unidades"],
    ["💰", corto(valor), "Valor total"], ["⚠️", agotadas, "Agotadas"]
  ].map(([ico, v, t]) => {
    const d = crear("div", undefined, "stat");
    d.append(crear("strong", ico + " " + v), crear("small", t));
    return d;
  }));

  const sinTipo = propias.filter(c => !c.tipo).length;
  $("avisoTipos").hidden = !sinTipo;
  $("avisoTiposTxt").textContent = `${sinTipo} carta${sinTipo === 1 ? "" : "s"} sin tipo: no aparecen en los filtros de la tienda.`;

  const q = $("filtroInv").value.toLowerCase().trim(), est = $("estadoInv").value;
  const lista = propias.filter(c =>
    (c.nombre + " " + c.detalle).toLowerCase().includes(q) &&
    (!est || (est === "agotada" ? c.stock < 1 : c.stock >= 1 && c.stock <= 2)));

  $("misCartas").replaceChildren(...lista.map(c => {
    const fila = crear("div", undefined, "inv" + (c.stock < 1 ? " agotada" : ""));
    const mini = crear("div", c.imagen ? undefined : "🃏", "mini");
    if (c.imagen) { const img = crear("img"); img.src = c.imagen; img.alt = c.nombre; img.loading = "lazy"; mini.append(img); }

    const info = crear("div", undefined, "inv-info");
    const pills = crear("div", undefined, "pills");
    const rareza = rarezaDe(c.detalle), tipo = TIPOS.find(t => t[0] === c.tipo);
    if (rareza) pills.append(crear("span", rareza, "pill"));
    pills.append(tipo && c.tipo ? crear("span", tipo[1], "pill") : crear("span", "Sin tipo", "pill poco"));
    pills.append(c.stock < 1 ? crear("span", "Agotada", "pill mal")
      : c.stock <= 2 ? crear("span", "Quedan pocas", "pill poco") : crear("span", "Disponible", "pill ok"));
    info.append(crear("strong", c.nombre), crear("small", c.detalle), crear("small", dinero(c.precio)), pills);

    const ctrl = crear("div", undefined, "inv-ctrl");
    const cant = crear("div", undefined, "cant");
    const menos = crear("button", "−", "sec"), mas = crear("button", "+", "sec");
    menos.type = mas.type = "button";
    menos.setAttribute("aria-label", "Quitar una unidad"); mas.setAttribute("aria-label", "Agregar una unidad");
    menos.onclick = () => cambiarStock(c, -1);
    mas.onclick = () => cambiarStock(c, 1);
    cant.append(menos, crear("span", c.stock + " en stock"), mas);

    const acc = crear("div", undefined, "acc");
    const ed = crear("button", "✏️ Editar", "sec"), del = crear("button", "🗑 Quitar", "peligro");
    ed.type = del.type = "button";
    ed.onclick = () => editar(c);
    del.onclick = async () => {
      if (!confirm(`¿Quitar "${c.nombre}" de la tienda?`)) return;
      try {
        propias = (await api("quitar", { id: c.id })).cartas;
        pintarInventario();
        toast("Carta quitada");
        refrescarTienda();
      } catch (err) { toast(err.message, true); }
    };
    acc.append(ed, del);
    ctrl.append(cant, acc);
    fila.append(mini, info, ctrl);
    return fila;
  }));
  if (!lista.length) $("misCartas").replaceChildren(crear("p", propias.length ? "Ninguna carta coincide." : "Todavía no tienes cartas. Ve a «Agregar carta».", "vacio"));
}
$("filtroInv").oninput = $("estadoInv").onchange = pintarInventario;

// Busca el tipo de cada carta sin tipo en la base de datos y lo guarda.
$("detectarTipos").onclick = async () => {
  const boton = $("detectarTipos"), pendientes = propias.filter(c => !c.tipo), memo = {}, fallidas = [];
  boton.disabled = true;
  let hechas = 0;
  for (const [i, c] of pendientes.entries()) {
    $("avisoTiposTxt").textContent = `Detectando tipos... ${i + 1} de ${pendientes.length}`;
    try {
      const clave = c.nombre.toLowerCase();
      if (!(clave in memo)) {
        const { resultados } = await api("buscar", { consulta: c.nombre });
        const r = resultados.find(r => r.nombre.toLowerCase() === clave);
        memo[clave] = r ? tipoDe(r.tipo) : "";
      }
      if (!memo[clave]) { fallidas.push(c.nombre); continue; }
      c.tipo = memo[clave];
      await api("guardar", { carta: c });
      hechas++;
    } catch { fallidas.push(c.nombre); }
  }
  boton.disabled = false;
  pintarInventario();
  refrescarTienda();
  toast(fallidas.length
    ? `Listo: ${hechas} actualizadas. No se encontró: ${fallidas.slice(0, 3).join(", ")}${fallidas.length > 3 ? "…" : ""}. Edítalas a mano.`
    : `✅ ${hechas} carta${hechas === 1 ? "" : "s"} actualizada${hechas === 1 ? "" : "s"}`, fallidas.length > 0);
};
