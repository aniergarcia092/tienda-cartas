# Tu tienda de cartas

## 1. Probarla
Abre `web/index.html`. Verás cartas de ejemplo (modo de prueba, no guarda pedidos).
Para probar el botón de WhatsApp, pon tu número en `web/config.js`.

## 2. Guardar pedidos (Google Sheets, gratis)
1. Crea una hoja nueva en https://sheets.google.com
2. Menú **Extensiones > Apps Script**. Borra lo que haya, pega `google-apps-script.gs` y guarda.
3. Arriba elige la función `preparar`, pulsa **Ejecutar** y autoriza los permisos.
4. **Implementar > Nueva implementación > Aplicación web**.
   - Ejecutar como: **Yo**
   - Quién tiene acceso: **Cualquier persona**
5. Copia la URL que termina en `/exec` y pégala en `urlScript` dentro de `web/config.js`.

No compartas la hoja: ahí están los nombres y teléfonos de tus compradores.

## 3. Agregar tus cartas
En la pestaña **Cartas**, una fila por carta:

| id | nombre | detalle | precio | stock | imagen |
|----|--------|---------|--------|-------|--------|
| C001 | Nombre de la carta | Ultra Rara · Casi nueva | 150 | 2 | fotos/c001.jpg |

- `id` no se debe repetir. `precio` solo el número.
- Guarda las fotos en `web/fotos/` (el nombre debe coincidir, con mayúsculas y minúsculas),
  o pega un enlace directo a la imagen.

## Panel de administrador
1. En Apps Script, pega la versión nueva de `google-apps-script.gs` y guarda.
2. **Configuración del proyecto** (engrane) > **Propiedades de la secuencia de comandos** > agrega
   `CLAVE_ADMIN` con una contraseña de al menos 10 caracteres. No la escribas en ningún archivo de la web.
3. Ejecuta `preparar` otra vez y autoriza los permisos nuevos (Drive y conexiones externas).
4. **Implementar > Administrar implementaciones > editar > Nueva versión > Implementar**.
5. Sube de nuevo la carpeta `web`. Conserva tu `config.js` si ya lo editaste.

En la portada pulsa **Soy administrador**, busca por nombre en inglés o por código (MP25-EN439), elige la edición,
pon precio y cantidad, y guarda. Las fotos quedan en la carpeta `FotosCartas` de tu Drive.
La foto de la base es de referencia (en inglés): para vender cartas usadas conviene poner tu propia foto.
Los datos vienen de YGOPRODeck, una base no oficial (no es de Konami).

## 4. Publicarla en internet
Entra a https://app.netlify.com/drop y arrastra la carpeta `web` (crea una cuenta para conservarla).
Cada vez que agregues fotos o cambies `config.js`, vuelve a subir la carpeta al mismo sitio.
Los cambios de precio y stock en la hoja se ven al recargar la web, sin volver a subir nada.

## Uso diario
- Los pedidos llegan a la pestaña **Pedidos** con estado "Nuevo".
- En la web: **Soy administrador > Ventas**. Al pulsar **Marcar pagado** las cartas se descuentan del stock.
  **Cancelar** un pedido pagado las devuelve. No cambies el stock a mano para esos pedidos.
- Si cambias el código del script: **Implementar > Administrar implementaciones > editar > Nueva versión**.
