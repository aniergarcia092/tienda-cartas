// Pega esto en tu hoja de Google: Extensiones > Apps Script. Ver LEEME.md

// Ejecuta esta función UNA vez para crear las pestañas.
function preparar() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const crear = (nombre, titulos) => {
    if (libro.getSheetByName(nombre)) return;
    libro.insertSheet(nombre).appendRow(titulos);
  };
  crear('Cartas', ['id', 'nombre', 'detalle', 'precio', 'stock', 'imagen', 'tipo']);
  crear('Pedidos', ['pedido', 'fecha', 'nombre', 'telefono', 'cartas', 'total', 'estado']);
  crear('Admins', ['usuario', 'correo', 'sal', 'clave', 'creado']);
}

function responder(datos) {
  return ContentService.createTextOutput(JSON.stringify(datos))
    .setMimeType(ContentService.MimeType.JSON);
}

function leerCartas() {
  return SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cartas')
    .getDataRange().getValues().slice(1)
    .filter(f => f[0] !== '' && f[1] !== '')
    .map(f => ({
      id: String(f[0]), nombre: String(f[1]), detalle: String(f[2]),
      precio: Number(f[3]) || 0, stock: Math.max(0, Math.floor(Number(f[4]) || 0)),
      imagen: String(f[5]), tipo: String(f[6] || '')
    }));
}

// Valor del dólar en CUP (1 USD = X CUP). Se cambia desde el panel Admin.
function leerTasa() {
  return Number(PropertiesService.getScriptProperties().getProperty('TASA_USD')) || 983;
}

// La web solo puede LEER las cartas. Los pedidos nunca se publican.
function doGet() {
  return responder({ ok: true, cartas: leerCartas(), tasa: leerTasa() });
}

// Evita que un texto del comprador se interprete como fórmula.
function limpio(texto) {
  const t = String(texto).trim();
  return /^[=+\-@]/.test(t) ? "'" + t : t;
}

function doPost(e) {
  const candado = LockService.getScriptLock();
  candado.waitLock(15000);
  try {
    const p = JSON.parse(e.postData.contents);
    if (p.accion) return administrar(p);
    const id = String(p.id || '');
    const nombre = String(p.nombre || '').trim().slice(0, 60);
    const telefono = String(p.telefono || '').replace(/\D/g, '');
    if (!/^P[A-Z0-9]{5,20}$/.test(id) || !nombre || telefono.length < 8 || telefono.length > 13 ||
        !Array.isArray(p.items) || !p.items.length || p.items.length > 100) {
      return responder({ ok: false, error: 'Datos incompletos.' });
    }

    const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Pedidos');
    // Si es un reintento del mismo pedido, no se duplica.
    const previo = hoja.getDataRange().getValues().find(f => f[0] === id);
    if (previo) return responder({ ok: true, total: previo[5] });

    // Precios y disponibilidad salen de tu hoja, no del navegador.
    const cartas = leerCartas();
    const vistos = {};
    let total = 0;
    const detalle = [];
    for (const item of p.items) {
      const c = cartas.find(c => c.id === item.id);
      const n = Number(item.cantidad);
      if (!c || vistos[c.id] || !Number.isInteger(n) || n < 1 || n > c.stock) {
        return responder({ ok: false, error: 'Cambió la disponibilidad. Recarga la página.' });
      }
      vistos[c.id] = true;
      total += c.precio * n;
      detalle.push(n + ' x ' + c.nombre + ' [' + c.id + ']');
    }

    hoja.appendRow([id, new Date(), limpio(nombre), telefono, limpio(detalle.join('\n')), total, 'Nuevo']);
    return responder({ ok: true, total: total });
  } catch (err) {
    return responder({ ok: false, error: 'Error al guardar: ' + err.message });
  } finally {
    candado.releaseLock();
  }
}

// ===== ADMINISTRADOR =====
// Cuenta principal: usuario "admin" y la contraseña de la propiedad CLAVE_ADMIN
// (Configuración del proyecto > Propiedades de la secuencia de comandos).
// Cuando el principal cambia su contraseña desde el panel, se guarda en la pestaña "Admins"
// y CLAVE_ADMIN deja de usarse. Las demás cuentas viven solo en esa pestaña (con hash, nunca en texto).

const API = 'https://db.ygoprodeck.com/api/v7/';
const PRINCIPAL = 'admin';
const SESION_VENCIDA = 'Sesión vencida. Entra de nuevo.';

function hojaAdmins() {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  let h = libro.getSheetByName('Admins');
  if (!h) { h = libro.insertSheet('Admins'); h.appendRow(['usuario', 'correo', 'sal', 'clave', 'creado']); }
  return h;
}

function leerAdmins() {
  return hojaAdmins().getDataRange().getValues().slice(1).filter(f => f[0] !== '')
    .map(f => ({ usuario: String(f[0]), correo: String(f[1]), sal: String(f[2]), clave: String(f[3]), creado: f[4] }));
}

// SHA-256 con sal y 1000 vueltas. Se guarda con prefijo para que Sheets no lo tome por número.
function resumen(clave, sal) {
  let h = sal + clave;
  for (let i = 0; i < 1000; i++) {
    h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, h + sal)
      .map(b => ((b < 0 ? b + 256 : b) + 256).toString(16).slice(1)).join('');
  }
  return 'h1:' + h;
}

function iguales(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.min(a.length, b.length); i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Devuelve el usuario si la contraseña es correcta (se puede entrar con usuario o con correo), o null.
function verificar(ident, clave) {
  const id = String(ident || '').trim().toLowerCase();
  clave = String(clave || '');
  if (!id || !clave) return null;
  const a = leerAdmins().find(a => a.usuario === id || (a.correo && a.correo.toLowerCase() === id));
  if (a) return iguales(resumen(clave, a.sal), a.clave) ? a.usuario : null;
  if (id === PRINCIPAL) {
    const maestra = PropertiesService.getScriptProperties().getProperty('CLAVE_ADMIN');
    if (maestra && maestra.length >= 10 && iguales(clave, maestra)) return PRINCIPAL;
  }
  return null;
}

function guardarClave(usuario, clave, correo) {
  const hoja = hojaAdmins();
  const sal = Utilities.getUuid();
  const fila = filaDe(hoja, usuario);
  if (fila) hoja.getRange(fila, 3, 1, 2).setValues([[sal, resumen(clave, sal)]]);
  else hoja.appendRow([usuario, correo || '', sal, resumen(clave, sal), new Date()]);
}

function existeAdmin(usuario) {
  return usuario === PRINCIPAL || leerAdmins().some(a => a.usuario === usuario);
}

function bloqueado(cache) {
  return Number(cache.get('fallos') || 0) >= 10;
}
function falloUno(cache) {
  cache.put('fallos', String(Number(cache.get('fallos') || 0) + 1), 600);
}

function entrar(p) {
  const cache = CacheService.getScriptCache();
  if (bloqueado(cache)) return responder({ ok: false, error: 'Demasiados intentos. Espera 10 minutos.' });
  if (!leerAdmins().length && !(PropertiesService.getScriptProperties().getProperty('CLAVE_ADMIN') || '').length) {
    return responder({ ok: false, error: 'Configura CLAVE_ADMIN (mínimo 10 caracteres) en Apps Script.' });
  }
  const usuario = verificar(p.usuario, p.clave);
  if (!usuario) { falloUno(cache); return responder({ ok: false, error: 'Usuario o contraseña incorrectos.' }); }
  cache.remove('fallos');
  const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  cache.put('s_' + token, usuario, 21600); // la sesión dura 6 horas
  return responder({ ok: true, token: token, usuario: usuario, principal: usuario === PRINCIPAL,
    cartas: leerCartas(), tasa: leerTasa() });
}

function administrar(p) {
  if (p.accion === 'entrar') return entrar(p);
  const cache = CacheService.getScriptCache();
  const token = String(p.token || '');
  const usuario = token ? cache.get('s_' + token) : null;
  if (!usuario || !existeAdmin(usuario)) return responder({ ok: false, error: SESION_VENCIDA });
  if (p.accion === 'salir') { cache.remove('s_' + token); return responder({ ok: true }); }
  if (p.accion === 'cambiarClave') return cambiarClave(usuario, p);
  if (p.accion === 'admins') return soloPrincipal(usuario) || responder({ ok: true, admins: listaAdmins() });
  if (p.accion === 'agregarAdmin') return soloPrincipal(usuario) || agregarAdmin(p);
  if (p.accion === 'quitarAdmin') return soloPrincipal(usuario) || quitarAdmin(String(p.quitar || ''));
  if (p.accion === 'tasa') {
    const t = Number(p.tasa);
    if (!(t > 0) || t > 1000000) return responder({ ok: false, error: 'Escribe un valor válido.' });
    PropertiesService.getScriptProperties().setProperty('TASA_USD', String(t));
    return responder({ ok: true, tasa: t });
  }
  if (p.accion === 'buscar') return responder({ ok: true, resultados: buscar(String(p.consulta || '').trim()) });
  if (p.accion === 'foto') return responder({ ok: true, imagen: guardarFoto(String(p.cardId)) });
  if (p.accion === 'guardar') return guardarCarta(p.carta || {});
  if (p.accion === 'quitar') return quitarCarta(String(p.id));
  if (p.accion === 'pedidos') return responder({ ok: true, pedidos: leerPedidos() });
  if (p.accion === 'estado') return cambiarEstado(String(p.id), String(p.estado));
  return responder({ ok: false, error: 'Acción desconocida.' });
}

function consultar(ruta) {
  const r = UrlFetchApp.fetch(API + ruta, { muteHttpExceptions: true });
  if (r.getResponseCode() === 400) return null; // así responde cuando no hay resultados
  if (r.getResponseCode() !== 200) throw new Error('La base de datos de cartas no responde.');
  return JSON.parse(r.getContentText());
}

function buscar(texto) {
  if (texto.length < 3) return [];
  let codigo = texto.toUpperCase();
  let ruta;
  const partes = codigo.match(/^([A-Z0-9]{2,5})-([A-Z]{0,2})([A-Z]?\d{2,3})$/);
  if (partes) {
    // La base usa los códigos en inglés: MP25-SP439 se busca como MP25-EN439
    if (partes[2].length === 2) codigo = partes[1] + '-EN' + partes[3];
    const info = consultar('cardsetsinfo.php?setcode=' + encodeURIComponent(codigo));
    const carta = Array.isArray(info) ? info[0] : info;
    if (!carta || !carta.id) return [];
    ruta = 'cardinfo.php?id=' + Number(carta.id);
  } else {
    codigo = '';
    ruta = 'cardinfo.php?fname=' + encodeURIComponent(texto);
  }
  const res = consultar(ruta);
  return ((res && res.data) || []).slice(0, 20).map(c => {
    const todas = (c.card_sets || []).map(s => ({ codigo: s.set_code, rareza: s.set_rarity, caja: s.set_name }));
    const deCodigo = todas.filter(s => s.codigo === codigo);
    return { cardId: c.id, nombre: c.name, tipo: c.type, ediciones: deCodigo.length ? deCodigo : todas };
  });
}

// Descarga la imagen una sola vez y la guarda en tu Drive.
function guardarFoto(cardId) {
  if (!/^\d{1,12}$/.test(cardId)) throw new Error('Carta no válida.');
  const carpetas = DriveApp.getFoldersByName('FotosCartas');
  const carpeta = carpetas.hasNext() ? carpetas.next() : DriveApp.createFolder('FotosCartas');
  const nombre = cardId + '.jpg';
  const previos = carpeta.getFilesByName(nombre);
  let archivo;
  if (previos.hasNext()) {
    archivo = previos.next();
  } else {
    const imagen = UrlFetchApp.fetch('https://images.ygoprodeck.com/images/cards/' + nombre);
    archivo = carpeta.createFile(imagen.getBlob().setName(nombre));
  }
  archivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return 'https://drive.google.com/thumbnail?id=' + archivo.getId() + '&sz=w600';
}

function filaDe(hoja, id) {
  const i = hoja.getDataRange().getValues().findIndex((f, n) => n > 0 && String(f[0]) === id);
  return i < 0 ? 0 : i + 1;
}

function guardarCarta(c) {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cartas');
  const nombre = String(c.nombre || '').trim().slice(0, 100);
  const detalle = String(c.detalle || '').trim().slice(0, 150);
  const imagen = String(c.imagen || '').trim().slice(0, 300);
  const precio = Number(c.precio);
  const stock = Number(c.stock);
  if (!nombre || !(precio > 0) || !Number.isInteger(stock) || stock < 0) {
    return responder({ ok: false, error: 'Revisa nombre, precio y cantidad.' });
  }
  if (imagen && !/^(https:\/\/|fotos\/)/.test(imagen)) {
    return responder({ ok: false, error: 'La foto debe empezar con https:// o fotos/' });
  }
  const tipo = String(c.tipo || '');
  if (tipo && !['monstruo', 'xyz', 'link', 'sincronia', 'fusion', 'ritual', 'magia', 'trampa'].includes(tipo)) {
    return responder({ ok: false, error: 'Tipo de carta no válido.' });
  }
  const id = String(c.id || '');
  if (!/^C[A-Z0-9]{1,20}$/.test(id)) return responder({ ok: false, error: 'Identificador no válido.' });
  if (hoja.getRange(1, 7).getValue() === '') hoja.getRange(1, 7).setValue('tipo');
  const datos = [id, limpio(nombre), limpio(detalle), precio, stock, imagen, tipo];
  const fila = filaDe(hoja, id);
  if (fila) hoja.getRange(fila, 1, 1, 7).setValues([datos]);
  else hoja.appendRow(datos);
  return responder({ ok: true, cartas: leerCartas() });
}

function quitarCarta(id) {
  const hoja = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Cartas');
  const fila = filaDe(hoja, id);
  if (fila) hoja.deleteRow(fila);
  return responder({ ok: true, cartas: leerCartas() });
}

// ===== VENTAS =====
// Estados: Nuevo > Pagado > Entregado. El stock baja al marcar "Pagado".
const CAMBIOS = { Nuevo: ['Pagado', 'Cancelado'], Pagado: ['Entregado', 'Cancelado'] };

function leerPedidos() {
  const todos = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Pedidos')
    .getDataRange().getValues().slice(1)
    .filter(f => f[0] !== '')
    .map(f => ({
      id: String(f[0]), fecha: f[1] instanceof Date ? f[1].toISOString() : String(f[1]),
      nombre: String(f[2]), telefono: String(f[3]), cartas: String(f[4]),
      total: Number(f[5]) || 0, estado: String(f[6] || 'Nuevo')
    }))
    .reverse();
  // Todos los pendientes y los 100 cerrados más recientes.
  let cerrados = 0;
  return todos.filter(p => CAMBIOS[p.estado] || ++cerrados <= 100);
}

function cambiarEstado(id, nuevo) {
  const libro = SpreadsheetApp.getActiveSpreadsheet();
  const pedidos = libro.getSheetByName('Pedidos');
  const fila = filaDe(pedidos, id);
  if (!fila) return responder({ ok: false, error: 'No se encontró el pedido.' });
  const datos = pedidos.getRange(fila, 1, 1, 7).getValues()[0];
  const actual = String(datos[6] || 'Nuevo');
  // Si es un reintento, no se descuenta dos veces.
  if (actual !== nuevo) {
    if (!(CAMBIOS[actual] || []).includes(nuevo)) {
      return responder({ ok: false, error: 'Un pedido "' + actual + '" no puede pasar a "' + nuevo + '".' });
    }
    // -1: se descuenta del stock. 1: se devuelve.
    const signo = nuevo === 'Pagado' ? -1 : (nuevo === 'Cancelado' && actual === 'Pagado' ? 1 : 0);
    if (signo) {
      const error = moverStock(libro.getSheetByName('Cartas'), String(datos[4]), signo);
      if (error) return responder({ ok: false, error: error });
    }
    pedidos.getRange(fila, 7).setValue(nuevo);
  }
  return responder({ ok: true, pedidos: leerPedidos(), cartas: leerCartas() });
}

// Revisa todas las cartas del pedido antes de cambiar alguna.
function moverStock(hoja, texto, signo) {
  const cambios = [];
  for (const linea of texto.split('\n').filter(String)) {
    const m = linea.match(/^(\d+) x (.*) \[([^\]]+)\]$/);
    if (!m) return 'No se entiende el pedido. Ajusta el stock a mano en la hoja.';
    const fila = filaDe(hoja, m[3]);
    if (!fila) {
      if (signo > 0) continue; // la carta ya se quitó: no hay a dónde devolverla
      return '"' + m[2] + '" ya no está en la tienda.';
    }
    const celda = hoja.getRange(fila, 5);
    const stock = (Number(celda.getValue()) || 0) + signo * Number(m[1]);
    if (stock < 0) return 'No hay suficiente stock de "' + m[2] + '".';
    cambios.push([celda, stock]);
  }
  cambios.forEach(c => c[0].setValue(c[1]));
  return '';
}

// ===== CUENTAS =====
function soloPrincipal(usuario) {
  return usuario === PRINCIPAL ? null : responder({ ok: false, error: 'Solo el administrador principal puede hacer esto.' });
}

function cambiarClave(usuario, p) {
  const cache = CacheService.getScriptCache();
  if (bloqueado(cache)) return responder({ ok: false, error: 'Demasiados intentos. Espera 10 minutos.' });
  const actual = String(p.actual || ''), nueva = String(p.nueva || '');
  if (!verificar(usuario, actual)) { falloUno(cache); return responder({ ok: false, error: 'La contraseña actual no es correcta.' }); }
  if (nueva.length < 10 || nueva.length > 100) return responder({ ok: false, error: 'La contraseña nueva debe tener entre 10 y 100 caracteres.' });
  if (nueva === actual) return responder({ ok: false, error: 'La contraseña nueva debe ser distinta de la actual.' });
  guardarClave(usuario, nueva);
  return responder({ ok: true });
}

function listaAdmins() {
  const filas = leerAdmins();
  const lista = filas.filter(a => a.usuario !== PRINCIPAL)
    .map(a => ({ usuario: a.usuario, correo: a.correo, principal: false }));
  const yo = filas.find(a => a.usuario === PRINCIPAL);
  lista.unshift({ usuario: PRINCIPAL, correo: yo ? yo.correo : '', principal: true });
  return lista;
}

function agregarAdmin(p) {
  const usuario = String(p.nuevoUsuario || '').trim().toLowerCase();
  const correo = String(p.correo || '').trim().toLowerCase();
  const clave = String(p.nuevaClave || '');
  if (!/^[a-z][a-z0-9_.-]{2,29}$/.test(usuario)) {
    return responder({ ok: false, error: 'Usuario: 3 a 30 caracteres, empieza con letra; solo letras, números, . _ -' });
  }
  if (usuario === PRINCIPAL) return responder({ ok: false, error: 'Ese nombre de usuario está reservado.' });
  if (correo.length > 100 || !/^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(correo)) {
    return responder({ ok: false, error: 'Escribe un correo válido.' });
  }
  if (clave.length < 10 || clave.length > 100) return responder({ ok: false, error: 'La contraseña debe tener entre 10 y 100 caracteres.' });
  const todos = leerAdmins();
  if (todos.some(a => a.usuario === usuario)) return responder({ ok: false, error: 'Ese usuario ya existe.' });
  if (todos.some(a => a.correo.toLowerCase() === correo)) return responder({ ok: false, error: 'Ese correo ya está registrado.' });
  guardarClave(usuario, clave, correo);
  return responder({ ok: true, admins: listaAdmins() });
}

function quitarAdmin(usuario) {
  if (usuario === PRINCIPAL) return responder({ ok: false, error: 'No se puede quitar al administrador principal.' });
  const hoja = hojaAdmins();
  const fila = filaDe(hoja, usuario);
  if (!fila) return responder({ ok: false, error: 'No se encontró ese administrador.' });
  hoja.deleteRow(fila);
  return responder({ ok: true, admins: listaAdmins() });
}
