// ZeroWaste · configuración pública del backend
// -----------------------------------------------------------------------------
// 1. Copia este archivo como `config.js` en la misma carpeta que index.html.
// 2. Completa los valores de tu proyecto de Supabase (Project Settings → API).
//
// Estos dos valores son PÚBLICOS por diseño (van en el navegador): la seguridad
// la dan las políticas RLS de la tabla y la función del servidor, que exige sesión.
// La clave de la IA (ANTHROPIC_API_KEY) NUNCA va aquí: vive en backend/supabase/.env
// -----------------------------------------------------------------------------
window.ZW_CONFIG = {
  supabaseUrl: 'https://TU-PROYECTO.supabase.co',
  supabaseAnonKey: 'TU-CLAVE-ANON-PUBLICA',
  aiFunction: 'zerowaste-ai'
};
