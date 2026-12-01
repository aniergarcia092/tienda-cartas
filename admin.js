// Panel de administrador. La contraseña se verifica en Google Apps Script, no aquí.
let rarezaActual = "", usuario = "", token = "", esPrincipal = false, propias = [], edicionesActuales = [], idCarta = "", seleccion = 0;

async function api(accion, datos = {}) {
  const r = await fetch(CONFIG.urlScript, {
    method: "POST",
    body: JSON.stringify({ accion, usuario, token, ...datos }),
    signal: AbortSignal.timeout(30000)
  });
  const res = await r.json();
  if (!res.ok) {
    if (res.error === "Sesión vencida. Entra de nuevo.") cerrarSesion(res.error);
    throw new Error(res.error);
  }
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
  $("errorLogin").textContent = "Entrando...";
  try {
    const ent = await api("entrar", { usuario: $("usuario").value, clave: $("clave").value });
    if (!ent.usuario || !ent.token) throw new Error("Tu Apps Script es una versión vieja. Pega el google-apps-script.gs nuevo y publica una Nueva versión.");
    usuario = ent.usuario; token = ent.token; esPrincipal = ent.principal;
    pintarPropias(ent.cartas); pintarTasa(ent.tasa);
    $("login").hidden = true; $("panel").hidden = false;
    $("clave").value = ""; $("errorLogin").textContent = "";
    pintarCuenta();
    cargarPedidos();               // muestra cuántos pedidos nuevos hay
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
  $("sinFoto").hidden = !!url;
  $("sinFoto").textContent = "Sin foto";
  if (url) $("vista").src = url;
}
$("vista").onerror = () => {
  $("vista").hidden = true;
  $("sinFoto").hidden = false;
  $("sinFoto").textContent = "No se pudo cargar la foto";
};
$("cImagen").oninput = mostrarFoto;
$("cambiarImagen").onclick = () => {
  $("cImagen").focus();
  $("cImagen").select();
  aviso("Pega el enlace de la foto nueva (https://...) y pulsa Guardar carta.");
};

// Convierte el tipo de la base ("XYZ Monster", "Spell Card"...) al valor de los filtros.
// El orden importa: "Monster" va al final porque casi todos lo contienen.
function tipoDe(tipoBase) {
  const reglas = [[/spell/i, "magia"], [/trap/i, "trampa"], [/xyz/i, "xyz"], [/link/i, "link"],
    [/synchro/i, "sincronia"], [/fusion/i, "fusion"], [/ritual/i, "ritual"], [/monster/i, "monstruo"]];
  const regla = reglas.find(([patron]) => patron.test(tipoBase || ""));
  return regla ? regla[1] : "";
}

// Para cartas guardadas sin tipo: lo busca por nombre en la base de datos.
async function sugerirTipo(nombre) {
  const turno = seleccion;
  try {
    const r = await fetch("https://db.ygoprodeck.com/api/v7/cardinfo.php?name=" + encodeURIComponent(nombre), { signal: AbortSignal.timeout(15000) });
    if (!r.ok) return;
    const tipo = tipoDe((await r.json()).data[0].type);
    // No pisa lo que ya hayas elegido, ni toca el formulario de otra carta.
    if (turno === seleccion && !$("cTipo").value) $("cTipo").value = tipo;
  } catch {}                       // sin conexión o nombre cambiado: se elige a mano
}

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
const ESTADOS = ["Nueva", "Casi nueva", "Buen estado", "Usada"];
const partesDe = detalle => String(detalle).split(" · ").map(p => p.trim()).filter(Boolean);
$("cEstado").onchange = () => {
  if (!$("campoEdicion").hidden) return detalleSugerido();
  // Carta existente: cambia solo la parte del estado.
  const partes = partesDe($("cDetalle").value);
  const i = partes.findIndex(p => ESTADOS.includes(p));
  const nuevo = $("cEstado").value;
  if (i >= 0) { if (nuevo) partes[i] = nuevo; else partes.splice(i, 1); }
  else if (nuevo) partes.push(nuevo);
  $("cDetalle").value = partes.join(" · ");
};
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
  $("campoEdicion").hidden = !nueva;
  aviso("");
  $("tituloIzq").textContent = nueva ? "Agregar Carta" : "Editar Carta";
  marcarFila();
  $("formCarta").scrollIntoView({ block: "nearest" });
}

function cerrarFormulario() {
  seleccion++;
  $("formCarta").hidden = true;
  $("formCarta").reset();
  mostrarFoto();
  $("guardarCarta").disabled = false;
  $("tituloIzq").textContent = "Agregar Carta";
  marcarFila();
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
  $("cTipo").value = tipoDe(c.tipo);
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
  $("cTipo").value = c.tipo || "";
  $("cEstado").value = partesDe(c.detalle).find(p => ESTADOS.includes(p)) || "";
  $("cPrecio").value = c.precio; $("cStock").value = c.stock; $("cImagen").value = c.imagen;
  abrirFormulario("Editar: " + c.nombre, false);
  mostrarFoto();
  if (!c.tipo) sugerirTipo(c.nombre);
}

// Iconos propios (texto fijo, sin datos del usuario).
const ICONOS = {
  lapiz: '<path d="M3 17.5V21h3.5L17 10.5 13.500 7 3 17.500zM20.700 6.800a1 1 0 0 0 0-1.400l-2.100-2.100a1 1 0 0 0-1.400 0L15.500 5 19 8.500z"/>',
  basura: '<path d="M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z"/>',
  caja: '<path d="M12 2l9 4.500-9 4.500-9-4.500zM3 8.500l8 4v9.500l-8-4zM21 8.500l-8 4v9.500l8-4z"/>'
};
const icono = n => `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">${ICONOS[n]}</svg>`;

// Resalta en la lista la carta que se está editando.
function marcarFila() {
  const activa = $("formCarta").hidden ? "" : idCarta;
  $("misCartas").querySelectorAll(".mia").forEach(f => f.classList.toggle("sel", f.dataset.id === activa));
}

function filaCarta(c) {
  const fila = crear("div", undefined, "fila mia");
  fila.dataset.id = c.id;

  const foto = crear(c.imagen ? "img" : "div", undefined, "mini");
  if (c.imagen) { foto.src = c.imagen; foto.alt = ""; foto.loading = "lazy"; }

  const partes = String(c.detalle).split(" · ").map(p => p.trim()).filter(Boolean);
  const rareza = rarezaVisible(c.detalle);
  const datos = crear("div", undefined, "datos");
  datos.append(crear("b", c.nombre), crear("small", partes.join(" • ")));

  const nivel = nivelBrillo(rareza);
  const etiqueta = crear("span", rareza, "etiqueta" + (nivel ? " r-" + nivel : ""));
  etiqueta.hidden = !rareza;

  const stock = crear("span", undefined, "stock" + (c.stock < 1 ? " cero" : ""));
  stock.innerHTML = icono("caja");
  stock.append(String(c.stock));
  stock.title = "Disponibles";

  const precio = crear("div", usd(c.precio), "precio-adm");
  precio.append(crear("small", cup(c.precio)));

  const botones = crear("div", undefined, "acciones");
  const ed = crear("button", undefined, "sec"), del = crear("button", undefined, "sec borrar");
  ed.type = del.type = "button";
  ed.innerHTML = icono("lapiz"); del.innerHTML = icono("basura");
  ed.title = ed.ariaLabel = "Editar " + c.nombre;
  del.title = del.ariaLabel = "Quitar " + c.nombre;
  ed.onclick = () => editar(c);
  del.onclick = async () => {
    if (!confirm(`¿Quitar "${c.nombre}" de la tienda?`)) return;
    try { pintarPropias((await api("quitar", { id: c.id })).cartas); cerrarFormulario(); await iniciar(); }
    catch (err) { aviso(err.message); }
  };
  botones.append(ed, del);

  fila.append(foto, datos, etiqueta, stock, precio, botones);
  return fila;
}

// ===== Buscar, filtrar y paginar "Mis Cartas" =====
const POR_PAGINA = 6;
let pagina = 1;

function rarezaVisible(detalle) {
  const partes = String(detalle).split(" · ").map(p => p.trim());
  return rarezaDe(detalle) || partes.find(p => /rare|rara|common|com[uú]n|short print/i.test(p)) || "";
}

function llenarSelect(select, opciones) {
  const actual = select.value;
  select.replaceChildren(...opciones.map(([v, t]) => { const o = crear("option", t); o.value = v; return o; }));
  select.value = opciones.some(([v]) => v === actual) ? actual : "";   // conserva la elección si aún existe
}

function filtradas() {
  const q = $("filtroMis").value.toLowerCase().trim();
  const rareza = $("filtroRareza").value, tipo = $("filtroTipoAdm").value;
  return propias.filter(c =>
    (c.nombre + " " + c.detalle).toLowerCase().includes(q) &&
    (!rareza || rarezaVisible(c.detalle) === rareza) &&
    (!tipo || (tipo === "sin" ? !c.tipo : tipo === "monstruo" ? MONSTRUOS.includes(c.tipo) : c.tipo === tipo)));
}

function pintarLista() {
  const lista = filtradas();
  const total = Math.max(1, Math.ceil(lista.length / POR_PAGINA));
  pagina = Math.min(Math.max(1, pagina), total);
  const desde = (pagina - 1) * POR_PAGINA;
  const visibles = lista.slice(desde, desde + POR_PAGINA);

  $("misCartas").replaceChildren(...visibles.map(filaCarta));
  if (!lista.length) $("misCartas").textContent = propias.length ? "Ninguna carta coincide con la búsqueda." : "Todavía no tienes cartas.";
  $("mostrando").textContent = lista.length ? `Mostrando ${desde + 1} - ${desde + visibles.length} de ${lista.length}` : "";

  const boton = (texto, destino, nombre) => {
    const b = crear("button", texto, destino === pagina ? "on" : "sec");
    b.type = "button";
    b.title = b.ariaLabel = nombre;
    b.disabled = destino < 1 || destino > total;
    b.onclick = () => { pagina = destino; pintarLista(); };
    return b;
  };
  // Hasta 3 números alrededor de la página actual.
  const primero = Math.max(1, Math.min(pagina - 1, total - 2));
  const numeros = [primero, primero + 1, primero + 2].filter(n => n <= total);
  $("paginas").replaceChildren(boton("‹", pagina - 1, "Página anterior"),
    ...numeros.map(n => boton(String(n), n, "Página " + n)),
    boton("›", pagina + 1, "Página siguiente"));
  $("paginas").hidden = total < 2;
  marcarFila();
}

function pintarPropias(lista) {
  propias = lista;
  const rarezas = [...new Set(propias.map(c => rarezaVisible(c.detalle)).filter(Boolean))].sort();
  llenarSelect($("filtroRareza"), [["", "Todas las rarezas"], ...rarezas.map(r => [r, r])]);
  llenarSelect($("filtroTipoAdm"), [["", "Todos los tipos"], ...TIPOS.slice(1), ["sin", "Sin tipo"]]);
  $("totalCartas").textContent = $("contCartas").textContent = propias.length;
  $("actualizado").textContent = "Última actualización: " + new Date().toLocaleString("es", { dateStyle: "short", timeStyle: "short" });
  pintarLista();
}
$("filtroMis").oninput = $("filtroRareza").onchange = $("filtroTipoAdm").onchange = () => { pagina = 1; pintarLista(); };

$("formCarta").onsubmit = async e => {
  e.preventDefault();
  $("guardarCarta").disabled = true;
  aviso("Guardando...");
  try {
    const res = await api("guardar", { carta: {
      id: idCarta, nombre: $("cNombre").value, detalle: $("cDetalle").value, tipo: $("cTipo").value,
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

// ===== VENTAS =====
let pedidos = [];
const BOTONES = { Nuevo: [["Pagado", "Marcar pagado"], ["Cancelado", "Cancelar"]], Pagado: [["Entregado", "Marcar entregado"], ["Cancelado", "Cancelar"]] };
const avisoVentas = t => $("avisoVentas").textContent = t;
const explicar = err => err.message === "Acción desconocida."
  ? "Falta actualizar tu Apps Script y publicar una Nueva versión (ver LEEME.md)." : err.message;

function pintarPedidos() {
  const filtro = $("filtroEstado").value;
  const lista = pedidos.filter(p => filtro === "todos" || (filtro ? p.estado === filtro : !!BOTONES[p.estado]));
  $("pedidos").replaceChildren(...lista.map(tarjetaPedido));
  if (!lista.length) $("pedidos").textContent = "No hay pedidos en esta vista.";
  const nuevos = pedidos.filter(p => p.estado === "Nuevo").length;
  $("nuevos").textContent = nuevos;
  $("nuevos").hidden = !nuevos;
}

function tarjetaPedido(p) {
  const caja = crear("article", undefined, "pedido");
  const arriba = crear("header");
  arriba.append(crear("b", p.nombre), crear("span", p.estado, "etiqueta e-" + p.estado.replace(/[^A-Za-z]/g, "")));

  const fecha = new Date(p.fecha);
  const dato = crear("small", `${p.id} · ${isNaN(fecha) ? p.fecha : fecha.toLocaleString("es", { dateStyle: "short", timeStyle: "short" })}`);

  const tel = p.telefono.replace(/\D/g, "");
  const wa = crear("a", "WhatsApp: " + p.telefono);
  wa.href = "https://wa.me/" + (tel.length === 8 ? "53" + tel : tel);   // 8 dígitos: celular de Cuba
  wa.target = "_blank"; wa.rel = "noopener";

  const cartasPedido = crear("ul");
  cartasPedido.append(...p.cartas.split("\n").filter(Boolean).map(t => crear("li", t.replace(/ \[[^\]]+\]$/, ""))));

  const botones = crear("div", undefined, "acciones");
  botones.append(...(BOTONES[p.estado] || []).map(([estado, texto]) => {
    const b = crear("button", texto, estado === "Cancelado" ? "sec" : "");
    b.type = "button";
    b.onclick = () => cambiarEstado(p, estado);
    return b;
  }));

  caja.append(arriba, dato, wa, cartasPedido, crear("div", "Total: " + dinero(p.total), "total"), botones);
  return caja;
}

async function cargarPedidos() {
  $("actualizarPedidos").disabled = true;
  avisoVentas("Cargando pedidos...");
  try {
    pedidos = (await api("pedidos")).pedidos;
    pintarPedidos();
    avisoVentas("");
  } catch (err) { avisoVentas(explicar(err)); }
  $("actualizarPedidos").disabled = false;
}

async function cambiarEstado(p, estado) {
  const preguntas = {
    Pagado: "¿Marcar como pagado? Las cartas se descontarán del stock.",
    Entregado: "¿Marcar como entregado?",
    Cancelado: p.estado === "Pagado" ? "¿Cancelar el pedido? Las cartas volverán al stock." : "¿Cancelar el pedido?"
  };
  if (!confirm(`${p.nombre}: ${preguntas[estado]}`)) return;
  const todos = () => $("pedidos").querySelectorAll("button");
  todos().forEach(b => b.disabled = true);
  avisoVentas("Guardando...");
  try {
    const res = await api("estado", { id: p.id, estado });
    pedidos = res.pedidos;
    cerrarFormulario();            // evita guardar después un stock antiguo
    pintarPropias(res.cartas);
    pintarPedidos();
    avisoVentas("Pedido actualizado.");
    await iniciar();               // actualiza la tienda
  } catch (err) {
    avisoVentas(explicar(err));
    todos().forEach(b => b.disabled = false);
  }
}
$("actualizarPedidos").onclick = cargarPedidos;
$("filtroEstado").onchange = pintarPedidos;

// ===== CUENTA Y ADMINISTRADORES =====
const avisoCfg = t => { $("avisoCfg").textContent = t; };

function pintarCuenta() {
  $("cuentaActual").textContent = "Sesión iniciada como " + usuario + (esPrincipal ? " (principal)" : "") + ".";
  $("bloqueAdmins").hidden = !esPrincipal;
  avisoCfg("");
  if (esPrincipal) cargarAdmins();
}

function cerrarSesion(mensaje) {
  usuario = token = ""; esPrincipal = false;
  cerrarFormulario();
  $("formClave").reset(); $("formAdmin").reset();
  document.querySelectorAll(".ojo").forEach(b => { b.parentElement.querySelector("input").type = "password"; b.textContent = "👁"; });
  $("listaAdmins").replaceChildren();
  $("panel").hidden = true; $("login").hidden = false;
  $("errorLogin").textContent = typeof mensaje === "string" ? mensaje : "";
}

$("botonCerrarSesion").onclick = async () => {
  try { await api("salir"); } catch {}
  cerrarSesion();
};

$("formClave").onsubmit = async e => {
  e.preventDefault();
  if ($("kNueva").value !== $("kRepite").value) return avisoCfg("Las contraseñas nuevas no coinciden.");
  $("guardarClave").disabled = true;
  avisoCfg("Guardando contraseña...");
  try {
    await api("cambiarClave", { actual: $("kActual").value, nueva: $("kNueva").value });
    $("formClave").reset();
    avisoCfg("Contraseña cambiada. Úsala la próxima vez que entres.");
  } catch (err) { avisoCfg(err.message); }
  $("guardarClave").disabled = false;
};

function pintarAdmins(lista) {
  $("listaAdmins").replaceChildren(...lista.map(a => {
    const fila = crear("div", undefined, "adm-fila");
    const datos = crear("div");
    datos.append(crear("b", a.usuario + (a.principal ? " (principal)" : "")), crear("small", a.correo || "Sin correo"));
    fila.append(datos);
    if (!a.principal) {
      const del = crear("button", "Quitar", "sec borrar");
      del.type = "button";
      del.ariaLabel = "Quitar a " + a.usuario;
      del.onclick = async () => {
        if (!confirm(`¿Quitar el acceso de "${a.usuario}"?`)) return;
        del.disabled = true;
        try { pintarAdmins((await api("quitarAdmin", { quitar: a.usuario })).admins); avisoCfg("Administrador quitado."); }
        catch (err) { avisoCfg(err.message); del.disabled = false; }
      };
      fila.append(del);
    }
    return fila;
  }));
}

async function cargarAdmins() {
  try { pintarAdmins((await api("admins")).admins); }
  catch (err) { avisoCfg(explicar(err)); }
}

$("formAdmin").onsubmit = async e => {
  e.preventDefault();
  const nuevo = $("aUsuario").value.trim();
  if (!/^[A-Za-z][A-Za-z0-9_.-]{2,29}$/.test(nuevo)) {
    return avisoCfg("Usuario: 3 a 30 caracteres, empieza con letra; solo letras, números, . _ -");
  }
  $("agregarAdmin").disabled = true;
  avisoCfg("Agregando administrador...");
  try {
    const res = await api("agregarAdmin", { nuevoUsuario: nuevo, correo: $("aCorreo").value, nuevaClave: $("aClave").value });
    pintarAdmins(res.admins);
    $("formAdmin").reset();
    avisoCfg(`Administrador "${nuevo.toLowerCase()}" agregado. Compárteles su usuario y contraseña por un medio privado.`);
  } catch (err) { avisoCfg(explicar(err)); }
  $("agregarAdmin").disabled = false;
};
