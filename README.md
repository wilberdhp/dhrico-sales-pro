# 🇧🇷 DHRICO SalesPro — Arquitectura Separada

**Sistema de Gestión de Ventas e Inventarios Multiusuario para DHRICO I & E**

Migración desde Next.js monolítico a arquitectura separada: **Frontend Vite + React 18** y **Backend NestJS + PostgreSQL**, con las 4 mejoras obligatorias aplicadas.

---

## 📋 Tabla de Contenidos

- [Arquitectura](#-arquitectura)
- [Estructura del Proyecto](#-estructura-del-proyecto)
- [Requisitos Previos](#-requisitos-previos)
- [Instalación y Ejecución](#-instalación-y-ejecución)
- [Migración de Base de Datos](#-migración-de-base-de-datos)
- [Detección de Códigos de Barras Duplicados](#-detección-de-códigos-de-barras-duplicados)
- [Cuentas de Demostración](#-cuentas-de-demostración)
- [Mejoras Implementadas](#-mejoras-implementadas)
- [API Endpoints](#-api-endpoints)
- [Stack Tecnológico](#-stack-tecnológico)

---

## 🏗️ Arquitectura

```
┌─────────────────────────┐         ┌─────────────────────────┐
│   Frontend (Vite)        │         │   Backend (NestJS)      │
│   http://localhost:5173  │ ──API──▶│   http://localhost:3001  │
│                          │  REST   │                          │
│   • React 18 + TS        │         │   • NestJS + TS          │
│   • TailwindCSS          │         │   • Prisma ORM           │
│   • React Router v6      │         │   • PostgreSQL           │
│   • TanStack Query       │         │   • JWT + Passport       │
│   • Recharts             │         │   • class-validator      │
│   • Axios                │         │                          │
└─────────────────────────┘         └────────────┬─────────────┘
                                                 │
                                                 ▼
                                     ┌─────────────────────────┐
                                     │   PostgreSQL             │
                                     │   http://localhost:5432  │
                                     └─────────────────────────┘
```

- **Frontend**: http://localhost:5173 (Vite dev server con proxy /api → backend)
- **Backend**: http://localhost:3001/api (NestJS con prefijo /api)
- **DB**: PostgreSQL en localhost:5432

---

## 📁 Estructura del Proyecto

```
/home/z/my-project/
├── backend/                          # 🟢 NestJS + Prisma + PostgreSQL
│   ├── prisma/
│   │   └── schema.prisma             # Esquema con @@unique([barcode])
│   │                                 # y Category.isActive/deletedAt
│   ├── src/
│   │   ├── main.ts                   # Bootstrap con CORS + ValidationPipe
│   │   ├── app.module.ts             # Módulo raíz
│   │   ├── prisma/                   # PrismaService global
│   │   ├── common/                   # AuditService global
│   │   ├── auth/                     # JWT + Passport + RolesGuard
│   │   │   ├── auth.controller.ts    # POST /auth/login, GET /auth/profile
│   │   │   ├── auth.service.ts       # Lógica de login con bcrypt
│   │   │   ├── jwt.strategy.ts       # Estrategia JWT
│   │   │   ├── jwt-auth.guard.ts     # Guard de autenticación
│   │   │   ├── roles.guard.ts        # Guard de autorización por rol
│   │   │   └── roles.decorator.ts    # @Roles() decorator
│   │   ├── products/                 # MEJORA 1: check-barcode endpoint
│   │   ├── categories/               # MEJORA 2: toggle + soft delete
│   │   ├── customers/
│   │   ├── sales/                    # POST /sales + PATCH /sales/cancel
│   │   ├── users/
│   │   ├── settings/
│   │   ├── audit/
│   │   ├── stock-movements/
│   │   ├── branches/
│   │   ├── dashboard/
│   │   ├── seed/                     # Datos iniciales
│   │   └── scripts/
│   │       └── check-duplicate-barcodes.ts  # Script de limpieza
│   ├── .env                          # DATABASE_URL, JWT_SECRET, CORS_ORIGIN
│   ├── package.json
│   ├── tsconfig.json
│   └── nest-cli.json
│
├── frontend/                         # 🔵 Vite + React 18 + TypeScript
│   ├── src/
│   │   ├── main.tsx                  # Bootstrap con BrowserRouter + QueryClient
│   │   ├── App.tsx                   # Rutas (React Router v6)
│   │   ├── index.css                 # Tailwind + estilos @media print
│   │   ├── api/
│   │   │   └── client.ts             # Axios con interceptor JWT
│   │   ├── auth/
│   │   │   ├── AuthContext.tsx       # Provider de autenticación
│   │   │   └── ProtectedRoute.tsx    # Guard de ruta
│   │   ├── pages/
│   │   │   ├── Login.tsx             # Pantalla de login
│   │   │   └── InvoicePage.tsx       # MEJORA 3: /factura/:id (layout limpio)
│   │   ├── components/
│   │   │   ├── shell/
│   │   │   │   ├── AppShell.tsx      # Layout 100vh
│   │   │   │   ├── Sidebar.tsx       # Sidebar fijo
│   │   │   │   └── Topbar.tsx        # Header + selector sucursal
│   │   │   ├── modules/
│   │   │   │   ├── Dashboard.tsx
│   │   │   │   ├── Pos.tsx           # Redirige a /factura/:id tras venta
│   │   │   │   ├── Products.tsx      # MEJORA 1: validación barcode
│   │   │   │   ├── Categories.tsx    # MEJORA 2: toggle + soft delete
│   │   │   │   ├── SalesHistory.tsx  # MEJORA 4: botón imprimir
│   │   │   │   ├── Customers.tsx
│   │   │   │   ├── Stock.tsx
│   │   │   │   ├── Users.tsx
│   │   │   │   ├── Settings.tsx
│   │   │   │   └── Audit.tsx
│   │   │   └── InvoicePrint.tsx      # MEJORA 3: componente A4
│   │   └── lib/
│   │       ├── modules.ts            # Definición de módulos y roles
│   │       └── utils.ts              # formatBRL, formatDateBR, cn
│   ├── public/
│   │   ├── logo-dhrico.png           # Logotipo completo
│   │   └── logo-dhrico-mark.png      # Símbolo cuadrado
│   ├── index.html                    # Estilos @media print globales
│   ├── package.json
│   ├── vite.config.ts                # Proxy /api → backend
│   ├── tailwind.config.js            # Paleta brasileña
│   └── tsconfig.json
│
└── README.md                         # Este archivo
```

---

## ✅ Requisitos Previos

- **Node.js** 18+ y **npm** o **bun**
- **PostgreSQL** 14+ (o Docker para levantarlo rápidamente)
- **Git**

### Levantar PostgreSQL con Docker (opcional)

```bash
docker run -d \
  --name dhrico-postgres \
  -e POSTGRES_USER=dhrico \
  -e POSTGRES_PASSWORD=dhrico \
  -e POSTGRES_DB=dhrico_salespro \
  -p 5432:5432 \
  postgres:16-alpine
```

---

## 🚀 Instalación y Ejecución

### Paso 1: Configurar el Backend

```bash
cd /home/z/my-project/backend

# Instalar dependencias
npm install
# o: bun install

# Verificar .env (ya configurado por defecto)
# DATABASE_URL="postgresql://dhrico:dhrico@localhost:5432/dhrico_salespro?schema=public"
# JWT_SECRET="dhrico-salespro-jwt-secret-super-seguro-2026"
# CORS_ORIGIN="http://localhost:5173"
# PORT=3001

# Generar el cliente Prisma
npx prisma generate

# Crear la base de datos y aplicar el esquema
npx prisma db push
# o si prefieres migraciones formales:
# npx prisma migrate dev --name init

# (Opcional) Cargar datos iniciales
# Desde el frontend: botón "Criar dados iniciais (demo)" en la pantalla de login
# o vía API:
curl -X POST http://localhost:3001/api/seed

# Iniciar el servidor backend
npm run start:dev
# o: bun run start:dev
```

El backend estará disponible en `http://localhost:3001/api`.

### Paso 2: Configurar el Frontend

```bash
cd /home/z/my-project/frontend

# Instalar dependencias
npm install
# o: bun install

# Iniciar el servidor frontend
npm run dev
# o: bun run dev
```

El frontend estará disponible en `http://localhost:5173`.

### Paso 3: Verificar

1. Abre `http://localhost:5173` en tu navegador.
2. Si es la primera vez, haz clic en **"Criar dados iniciais (demo)"** para cargar datos de prueba.
3. Inicia sesión con una de las cuentas de demostración (ver abajo).

---

## 🗄️ Migración de Base de Datos

El esquema Prisma ya está actualizado con las mejoras:

```prisma
model Product {
  // ...
  barcode String? @unique   // MEJORA 1: unicidad estricta
  // ...
}

model Category {
  // ...
  isActive  Boolean  @default(true)   // MEJORA 2: toggle
  deletedAt DateTime?                  // MEJORA 2: soft delete
  // ...
}
```

### Comandos de migración

```bash
cd /home/z/my-project/backend

# Generar cliente Prisma (después de cambios en schema.prisma)
npx prisma generate

# Aplicar esquema a la DB (desarrollo)
npx prisma db push

# Crear migración formal (producción)
npx prisma migrate dev --name add_barcode_unique_and_category_softdelete

# Reset completo de la DB (¡CUIDADO! borra todos los datos)
npx prisma migrate reset

# Abrir Prisma Studio para inspección visual
npx prisma studio
```

---

## 🔍 Detección de Códigos de Barras Duplicados

**Importante:** Si estás migrando datos desde la base de datos SQLite original (que no tenía restricción `unique` en `barcode`), es posible que existan códigos de barras duplicados. La migración fallará si los hay.

### Script de detección y limpieza

```bash
cd /home/z/my-project/backend

# Solo detectar (no modifica nada)
npx ts-node src/scripts/check-duplicate-barcodes.ts

# Detectar y corregir automáticamente (deja solo el barcode en el producto más reciente)
npx ts-node src/scripts/check-duplicate-barcodes.ts --fix
```

### Qué hace el script

1. **Detecta** todos los códigos de barras duplicados (excluyendo null y vacíos).
2. **Lista** los productos afectados con su SKU, nombre y ID.
3. **Sugiere** comandos SQL manuales para limpiar.
4. Con `--fix`: **elimina automáticamente** el barcode de los productos más antiguos, dejando solo el más reciente.

### Salida esperada (ejemplo)

```
🔍 Buscando códigos de barras duplicados...

⚠️  Se encontraron 2 código(s) de barras duplicado(s):

📦 Código de barras: "7890001" — 2 productos
   ✅ DH-001b — Smartphone DHRICO X1 Premium (cmr...)
   ❌ DH-001 — Smartphone DHRICO X1 (cmr...)

📋 Sugerencias para limpiar:
   Opción A (manual): Elimina o vacía el barcode de los productos marcados con ❌
   Opción B (automática): Ejecuta este script con --fix

💡 Para aplicar la corrección automática, ejecuta:
   npx ts-node src/scripts/check-duplicate-barcodes.ts --fix
```

---

## 🔑 Cuentas de Demostración

Tras ejecutar el seed, están disponibles las siguientes cuentas con contraseña única:

**Contraseña para todas:** `Dhrico2026!`

| Rol | Email | Nivel |
|-----|-------|-------|
| SUPER_ADMIN | `superadmin@dhrico.com.br` | 1 |
| ADMIN | `admin@dhrico.com.br` | 2 |
| CONTADOR | `contador@dhrico.com.br` | 4 |
| VENDEDOR | `vendedor@dhrico.com.br` | 4 |
| ALMACENISTA | `almacenista@dhrico.com.br` | 4 |

---

## ✨ Mejoras Implementadas

### Mejora 1: Unicidad estricta del código de barras

- **Backend**: `@@unique([barcode])` en el esquema Prisma + validación manual en `ProductsService` que maneja casos de barcode null/vacío. Lanza `ConflictException` con mensaje "Ya existe un producto con este código de barras".
- **Endpoint**: `GET /api/products/check-barcode?barcode=xxx&excludeId=yyy` devuelve `{ available: boolean }`.
- **Frontend**: En el formulario de producto, el campo de código de barras tiene validación asíncrona al perder el foco (`onBlur`). Muestra feedback visual (verde: disponible, rojo: duplicado) y bloquea el envío hasta que sea único.

### Mejora 2: Gestión de categorías (soft delete + toggle)

- **Backend**: Campos `isActive` y `deletedAt` en el modelo `Category`. Endpoint `DELETE /categories/:id` hace soft delete (`deletedAt = new Date()`). Endpoint `PATCH /categories/:id/toggle` invierte `isActive`. Los listados siempre filtran `deletedAt: null`.
- **Selectores**: Endpoint `GET /categories/for-selectors` retorna solo categorías activas y no eliminadas, usado en el formulario de productos.
- **Frontend**: Tabla de categorías con badges "Ativa"/"Inativa"/"Eliminada", botones toggle y eliminar (con confirmación). Los selectores de categoría en productos solo muestran activas.

### Mejora 3: Factura grande y sin botones (vista limpia)

- **Componente `InvoicePrint`**: Renderiza una hoja A4 completa (210mm de ancho, 20mm de márgenes, fondo blanco, sombra suave en pantalla). Incluye logotipo, datos fiscales, cliente, items, totales y footer.
- **Ruta `/factura/:id`**: Muestra exclusivamente el componente `InvoicePrint` con dos botones flotantes: "Imprimir" y "Descargar PDF". Un enlace pequeño "← Volver al POS" fuera del área de la hoja. No hay menú, sidebar ni otros botones.
- **Ruta `/factura/:id/print`**: Misma vista pero fuerza `window.print()` al cargar.
- **POS**: Tras completar una venta, redirige a `/factura/:id`.
- **Estilos `@media print`**: En `index.html`, oculta todo excepto `#invoice-print`, elimina sombras y fondos, ajusta márgenes a 0.

### Mejora 4: Impresión desde el detalle de venta

- En la página de detalle de venta (`/sales` → modal de detalle), hay un botón destacado **"Imprimir factura"** con icono de impresora.
- Al hacer clic, navega a `/factura/:id` (la vista limpia) donde se puede imprimir o descargar PDF.
- El botón es visualmente distinto de "Anular" y "Fechar".

---

## 📡 API Endpoints

### Autenticación
| Método | Ruta | Descripción |
|--------|------|-------------|
| POST | `/api/auth/login` | Login con email/password → devuelve JWT |
| GET | `/api/auth/profile` | Perfil del usuario autenticado |

### Productos (Mejora 1)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/products` | Listar (filtrable) |
| GET | `/api/products/check-barcode` | **Mejora 1**: verifica disponibilidad |
| POST | `/api/products` | Crear |
| PUT | `/api/products/:id` | Actualizar |
| DELETE | `/api/products/:id?hard=true` | Soft/hard delete |

### Categorías (Mejora 2)
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/categories` | Listar (filtrable) |
| GET | `/api/categories/for-selectors` | **Mejora 2**: solo activas no eliminadas |
| POST | `/api/categories` | Crear |
| PUT | `/api/categories/:id` | Actualizar |
| DELETE | `/api/categories/:id` | **Mejora 2**: soft delete |
| PATCH | `/api/categories/:id/toggle` | **Mejora 2**: toggle isActive |

### Ventas
| Método | Ruta | Descripción |
|--------|------|-------------|
| GET | `/api/sales` | Listar (filtrable) |
| GET | `/api/sales/:id` | Detalle (Mejora 4 usa esto) |
| POST | `/api/sales` | Crear venta |
| PATCH | `/api/sales/cancel` | Anular venta |

### Otros
| Método | Ruta |
|--------|------|
| GET/POST/PUT/DELETE | `/api/customers` |
| GET/POST/PUT/DELETE | `/api/users` |
| GET/PUT | `/api/settings` |
| GET/DELETE | `/api/audit` |
| GET/POST | `/api/stock-movements` |
| GET | `/api/branches` |
| GET | `/api/dashboard` |
| POST | `/api/seed` |

---

## 🛠️ Stack Tecnológico

### Backend
- **NestJS** 10.4 — Framework progresivo de Node.js
- **TypeScript** 5.5 — Tipado estático
- **Prisma** 6.11 — ORM tipado
- **PostgreSQL** 16 — Base de datos relacional
- **Passport + JWT** — Autenticación con tokens
- **class-validator + class-transformer** — Validación de DTOs
- **bcryptjs** — Hash de contraseñas

### Frontend
- **Vite** 5.4 — Build tool ultrarrápido
- **React** 18.3 — Librería UI
- **TypeScript** 5.5 — Tipado estático
- **React Router** 6.26 — Enrutamiento
- **TailwindCSS** 3.4 — Estilos utility-first
- **TanStack Query** 5.82 — Estado del servidor
- **Axios** 1.7 — Cliente HTTP
- **Recharts** 2.15 — Gráficos
- **Lucide React** — Iconos

### Paleta de Colores (Bandera de Brasil)
- 🟢 Verde: `#009739`
- 🟡 Amarillo: `#FEDD00`
- 🔵 Azul: `#002776`
- ⚪ Blanco: `#FFFFFF`

---

## 📜 Scripts Disponibles

### Backend (`/backend`)
```bash
npm run start:dev      # Desarrollo con watch
npm run build          # Compilar
npm run start:prod     # Producción
npm run prisma:generate # Generar cliente Prisma
npm run prisma:push    # Sincronizar esquema con DB
npm run prisma:migrate # Crear migración
npm run seed           # Cargar datos iniciales
npx ts-node src/scripts/check-duplicate-barcodes.ts  # Detectar duplicados
```

### Frontend (`/frontend`)
```bash
npm run dev     # Desarrollo (puerto 5173)
npm run build   # Build de producción
npm run preview # Preview del build
```

---

## 🔄 Migración desde Next.js

Este proyecto fue migrado desde una arquitectura monolítica Next.js (App Router) a una arquitectura separada:

| Aspecto | Antes (Next.js) | Ahora (Separado) |
|---------|-----------------|------------------|
| Frontend | Next.js App Router | Vite + React 18 + React Router |
| Backend | Next.js API Routes | NestJS |
| Auth | NextAuth.js | JWT + Passport |
| DB | SQLite | PostgreSQL |
| Estructura | Monolítico | Frontend y backend separados |
| API | `/api/*` en Next.js | `http://localhost:3001/api/*` |
| Componentes | Reutilizados | Migrados con ajustes de routing |

### Qué se conservó
- ✅ Los 10 módulos funcionales (Dashboard, POS, Productos, etc.)
- ✅ Los 5 roles jerárquicos con permisos
- ✅ La paleta de colores brasileña
- ✅ El esquema Prisma (modelos y relaciones)
- ✅ Los logotipos corporativos
- ✅ La lógica de negocio (validaciones, auditoría, etc.)

### Qué cambió
- 🔄 NextAuth → JWT + Passport con Guards de NestJS
- 🔄 API Routes → Controllers + Services de NestJS
- 🔄 `useSession` de NextAuth → `AuthContext` propio con JWT
- 🔄 `next/navigation` → `react-router-dom`
- 🔄 SQLite → PostgreSQL
- 🔄 Layout de Next.js → AppShell con React Router

---

## 📄 Licencia

**Propietaria — © 2026 DHRICO I & E**

---

**🇧🇷 DHRICO SalesPro — Arquitectura separada Vite + NestJS**
