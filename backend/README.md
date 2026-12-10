# ZeroWaste · Backend (Supabase)

El backend agrega tres cosas a la app:

1. **Inicio de sesión con Google** y **sincronización** del perfil, despensa y preferencias (Supabase Auth + tabla `zerowaste_state`).
2. **IA segura en el servidor**: lectura de boletas con precio unitario, análisis de platos por foto y el chat con herramientas. La clave de la IA vive en `supabase/.env` y nunca llega al teléfono.
3. Protección de costos: la función solo responde a usuarios con sesión iniciada.

Sin backend, la app sigue funcionando en **modo local** (datos solo en el teléfono, sin IA en la versión publicada).

```
backend/
├── README.md
└── supabase/
    ├── .env.example                      ← copia como .env y pon tu ANTHROPIC_API_KEY
    ├── migrations/20261210000000_zerowaste_state.sql
    └── functions/zerowaste-ai/index.ts   ← función del servidor (Deno + SDK de Anthropic)
```

## 1. Crear el proyecto de Supabase

1. Crea una cuenta y un proyecto gratuito en <https://supabase.com>.
2. En **SQL Editor**, pega y ejecuta el contenido de `supabase/migrations/20261210000000_zerowaste_state.sql`. Crea la tabla y las reglas para que cada usuario solo vea sus datos.

## 2. Activar "Iniciar sesión con Google"

1. En <https://console.cloud.google.com> → **APIs y servicios → Credenciales → Crear credenciales → ID de cliente de OAuth** (tipo *Aplicación web*).
2. En **URI de redireccionamiento autorizados** agrega: `https://TU-PROYECTO.supabase.co/auth/v1/callback`
3. Copia el *Client ID* y el *Client secret*.
4. En Supabase → **Authentication → Providers → Google**: actívalo y pega ambos valores.
5. En Supabase → **Authentication → URL Configuration**:
   - *Site URL*: `https://pipesco7.github.io/zerowaste/`
   - *Redirect URLs*: agrega la misma dirección.

## 3. Publicar la función de IA

Necesitas la [CLI de Supabase](https://supabase.com/docs/guides/cli) en tu computador.

```bash
cd backend
supabase login
supabase link --project-ref TU-PROJECT-REF
cp supabase/.env.example supabase/.env      # y escribe tu ANTHROPIC_API_KEY
supabase secrets set --env-file ./supabase/.env
supabase functions deploy zerowaste-ai
```

La clave de la IA se crea en <https://platform.claude.com> → **Settings → API Keys**. El archivo `.env` está excluido de Git (`.gitignore`); no lo subas al repositorio.

La función usa el modelo `claude-opus-5-5` y tiene activado el **respaldo automático del servidor** (`fallbacks: "default"`): si el modelo declina una solicitud por seguridad, la API la reintenta en el modelo de respaldo recomendado.

## 4. Conectar la app

1. Copia `config.example.js` (en la raíz) como `config.js`.
2. Completa `supabaseUrl` y `supabaseAnonKey` (Supabase → **Project Settings → API**). Ambos valores son públicos por diseño.
3. Sube `config.js` junto a `index.html` en la rama `gh-pages`.

Al recargar la app aparecerá **"Iniciar sesión con Google"** en el menú lateral, en el Perfil y en la primera pantalla del cuestionario.

## Costos

- Supabase: el plan gratuito alcanza para pruebas y uso familiar.
- IA: cada boleta, foto de plato o mensaje del chat es una llamada a la API de Anthropic y se cobra a tu cuenta según el uso.
