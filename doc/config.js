// ===== EDITA SOLO ESTE ARCHIVO =====
const CONFIG = {
  nombreTienda: "Mi Tienda de Cartas",
  // Tu WhatsApp con código de país, solo números. México: 52 + tus 10 dígitos.
  whatsapp: "+5350702534",
  // URL de tu Google Apps Script (termina en /exec). Ver LEEME.md
  urlScript: "https://script.google.com/macros/s/AKfycbzuYWAc4Tk5q86XjMvzIHc_8r0AC2x2sF_ecEWTKnhaLrhzZEq8aOjp1kgMkRx_Ms71/exec",
  moneda: "MXN"
};

// Cartas de EJEMPLO: solo se muestran mientras urlScript esté vacío.
const CARTAS_EJEMPLO = [
  { id: "C001", nombre: "Carta de ejemplo 1", detalle: "Ultra Rara · Casi nueva", precio: 150, stock: 3, imagen: "" },
  { id: "C002", nombre: "Carta de ejemplo 2", detalle: "Super Rara · Buen estado", precio: 80, stock: 1, imagen: "" },
  { id: "C003", nombre: "Carta de ejemplo 3", detalle: "Común · Nueva", precio: 15, stock: 10, imagen: "" },
  { id: "C004", nombre: "Carta de ejemplo 4", detalle: "Secreta Rara · Nueva", precio: 350, stock: 0, imagen: "" }
];
