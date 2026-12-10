# ZeroWaste

App web móvil para organizar la despensa familiar, evitar el desperdicio de alimentos y planificar menús adaptados a condiciones médicas y objetivos nutricionales (ODS 2 y ODS 3).

**Usar la app:** https://pipesco7.github.io/zerowaste/

## Instalar en iPhone
1. Abre el enlace en **Safari**.
2. Toca **Compartir** → **Agregar a pantalla de inicio**.
3. La primera vez que escanees, acepta el permiso de cámara.

## Qué incluye
- **Inicio con estadísticas del mes:** dinero ahorrado, alimentos aprovechados y desperdiciados, por vencer, más consumidos y compras faltantes.
- **Menú lateral** con navegación, accesos rápidos y la cuenta del usuario.
- **Despensa:** escáner de código de barras y fecha, boleta (OCR con precios), ingreso manual con calendario propio, sobras (2–3 días) y fichas de almacenamiento.
- **Menú semanal y mensual en cuadrícula**, con modo "con lo que tengo" o "según mis preferencias", prioridad a lo que vence, reglas por horario, acompañamientos y balance nutricional.
- **Recetas** con buscador por ingrediente e información nutricional por porción.
- **Asistente IA** por voz, texto o foto, que registra sobras, descuenta lo usado y sugiere recetas con el stock real.
- **Análisis de plato por foto:** descuenta ingredientes y estima macronutrientes.
- **Lista de compras** con carrito comparado entre supermercados.
- **Modo claro y oscuro**, y cuenta con Google para sincronizar (requiere backend).

## Archivos
- `index.html`: la app completa (HTML, CSS y JavaScript).
- `config.example.js`: plantilla de `config.js` con la URL y la clave pública de Supabase.
- `backend/`: función del servidor para la IA, tabla de sincronización y `.env.example`. Ver [backend/README.md](backend/README.md).
- `manifest.webmanifest` e `icon-*.png`: ícono y configuración para abrirla como app.

## Modo local y modo con cuenta
Sin backend, la app funciona en **modo local**: los datos se guardan solo en el teléfono y la IA no está disponible en la versión publicada. Con el backend configurado, se puede iniciar sesión con Google, sincronizar los datos y usar la IA de forma segura.

## Base de productos propia
En **Perfil → Base de productos** se puede importar una planilla CSV con las columnas
`codigo, nombre, marca, cantidad, unidad, categoria, ubicacion` (solo `codigo` y `nombre` son obligatorias).
