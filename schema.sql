-- =====================================================================
-- Sistema de préstamos personales — Costa Norte (Supabase / PostgreSQL)
-- Ejecutar completo: elimina las tablas anteriores y crea el modelo.
-- Los estados (vigente, moroso, extrajudicial, pagado), la mora y los
-- colores NO se guardan: se calculan a partir del cronograma, los pagos y
-- la fecha actual (real o simulada), por eso nunca quedan desactualizados.
-- =====================================================================

drop table if exists caja_movimientos cascade;
drop table if exists cajas cascade;
drop table if exists pago_detalle cascade;
drop table if exists pagos cascade;
drop table if exists cuotas cascade;
drop table if exists prestamos cascade;
drop table if exists clientes cascade;
drop table if exists usuarios cascade;
drop table if exists padron_reniec cascade;
drop table if exists agencias cascade;
drop sequence if exists comprobante_seq;
drop sequence if exists factura_seq;

create table agencias (
  id      smallint primary key,
  nombre  text not null unique,
  serie   char(4) not null unique           -- serie de comprobantes de la agencia
);

-- Usuarios del sistema (trabajadores). Asesor de ventas: una agencia. Gerente: todas.
create table usuarios (
  id          smallint primary key,
  nombre      text not null,
  rol         text not null check (rol in ('asesor', 'gerente')),
  agencia_id  smallint references agencias(id),
  usuario     text unique,                    -- nombre de usuario para el login
  clave_hash  text,                           -- scrypt: sal:hash (nunca la clave en texto)
  check ((rol = 'asesor') = (agencia_id is not null))
);

-- Fuente oficial de identidad (réplica del padrón RENIEC). El nombre del cliente
-- se toma SIEMPRE de aquí, exacto (con tildes y Ñ), nunca se escribe a mano.
create table padron_reniec (
  dni               char(8) primary key check (dni ~ '^[0-9]{8}$'),
  nombres           text not null,
  apellido_paterno  text not null,
  apellido_materno  text not null,
  fecha_nacimiento  date,
  nacionalidad      text not null default 'PERUANA',
  fecha_caducidad   date,                    -- null = no caduca (mayores de 60 años)
  fallecido         boolean not null default false,
  fuente            text not null default 'local' check (fuente in ('local', 'reniec')),
  consultado_en     timestamptz             -- última consulta a la API RENIEC (Decolecta)
);

create table clientes (
  id                    bigint generated always as identity primary key,
  tipo_cliente          text not null default 'natural' check (tipo_cliente in ('natural', 'empresa')),
  dni                   char(8) unique references padron_reniec(dni),
  ruc                   char(11) unique check (ruc ~ '^20[0-9]{9}$'),
  razon_social          text,
  nombres               text not null,
  apellido_paterno      text not null,
  apellido_materno      text not null,
  representante_dni     char(8) references padron_reniec(dni),
  representante_nombre  text,
  representante_cargo   text,
  telefono              text,
  direccion             text,
  creado_en             timestamptz not null default now(),
  check ((tipo_cliente = 'natural' and dni is not null) or (tipo_cliente = 'empresa' and ruc is not null and razon_social is not null))
);

create table prestamos (
  id            bigint generated always as identity primary key,
  cliente_id    bigint not null references clientes(id),
  agencia_id    smallint not null references agencias(id),
  usuario_id    smallint not null references usuarios(id),
  fecha         date not null check (fecha between '2000-01-01' and '2100-12-31'),
  capital       numeric(12,2) not null check (capital >= 1 and capital <= 10000),
  plazo_meses   int not null check (plazo_meses between 1 and 60),
  tea           numeric(6,4) not null default 0.30,
  cuota_fija    numeric(12,2) not null,
  creado_en     timestamptz not null default now()
);
create index on prestamos (cliente_id);
create index on prestamos (agencia_id);

-- Cronograma de pagos (cuotas cada 30 días). Se genera al otorgar el préstamo.
create table cuotas (
  prestamo_id   bigint not null references prestamos(id) on delete cascade,
  numero        int not null,
  vencimiento   date not null,
  cuota         numeric(12,2) not null,
  interes       numeric(12,2) not null,
  amortizacion  numeric(12,2) not null,
  saldo         numeric(12,2) not null,
  primary key (prestamo_id, numero)
);

create sequence comprobante_seq start 1;
create sequence factura_seq start 1;

-- Pagos: en cualquier agencia (no necesariamente la del préstamo).
create table pagos (
  id              bigint generated always as identity primary key,
  prestamo_id     bigint not null references prestamos(id),
  agencia_id      smallint not null references agencias(id),
  usuario_id      smallint not null references usuarios(id),
  fecha           date not null check (fecha between '2000-01-01' and '2100-12-31'),
  medio           text not null check (medio in ('efectivo', 'yape', 'transferencia', 'mercadopago')),
  nro_operacion   text,
  monto           numeric(12,2) not null check (monto > 0),
  monto_mora      numeric(12,2) not null default 0,  -- en desuso: el sistema no cobra mora
  redondeo        numeric(12,2) not null default 0,  -- céntimos condonados por redondeo en efectivo
  monto_cuotas    numeric(12,2) not null default 0,
  comprobante     text not null unique,
  detalle         jsonb not null,             -- cuotas cubiertas, saldo restante (para el comprobante)
  creado_en       timestamptz not null default now(),
  check (medio = 'efectivo' or coalesce(nro_operacion, '') <> '')
);
create index on pagos (prestamo_id);
-- Un pago de Mercado Pago (payment_id) solo se registra una vez.
create unique index pagos_mercadopago_unico on pagos (nro_operacion) where medio = 'mercadopago';
create index on pagos (agencia_id);

-- Caja de la agencia (estilo Hermes): una por agencia y día. Se abre con el código de la
-- remesa enviada por bóveda y la clave del asesor; se cierra con arqueo (esperado vs declarado).
create table cajas (
  id                  bigint generated always as identity primary key,
  agencia_id          smallint not null references agencias(id),
  usuario_id          smallint not null references usuarios(id),
  fecha               date not null check (fecha between '2000-01-01' and '2100-12-31'),
  codigo_remesa       text not null,
  saldo_inicial       numeric(12,2) not null check (saldo_inicial >= 0),
  estado              text not null default 'abierta' check (estado in ('abierta', 'cerrada')),
  abierta_en          timestamptz not null default now(),
  cerrada_en          timestamptz,
  esperado            numeric(12,2),
  declarado           numeric(12,2),
  diferencia          numeric(12,2),
  denominaciones      jsonb,
  observacion         text,
  unique (agencia_id, fecha)
);

-- Movimientos de caja: apertura, remesas (ingreso de bóveda / envío a bóveda), desembolsos y cobros.
create table caja_movimientos (
  id           bigint generated always as identity primary key,
  caja_id      bigint not null references cajas(id) on delete cascade,
  tipo         text not null check (tipo in ('apertura', 'remesa_ingreso', 'remesa_salida', 'desembolso', 'cobro')),
  medio        text not null default 'efectivo' check (medio in ('efectivo', 'yape', 'transferencia', 'mercadopago')),
  monto        numeric(12,2) not null check (monto > 0),
  referencia   text,
  prestamo_id  bigint references prestamos(id) on delete set null,
  pago_id      bigint references pagos(id) on delete set null,
  creado_en    timestamptz not null default now()
);
create index on caja_movimientos (caja_id);

-- La aplicación accede con el rol del servidor; se activa RLS sin políticas
-- para que la API pública (anon) de Supabase no pueda leer ni escribir.
alter table agencias enable row level security;
alter table usuarios enable row level security;
alter table padron_reniec enable row level security;
alter table clientes enable row level security;
alter table prestamos enable row level security;
alter table cuotas enable row level security;
alter table pagos enable row level security;
alter table cajas enable row level security;
alter table caja_movimientos enable row level security;

insert into agencias (id, nombre, serie) values
  (1, 'Chimbote', 'B001'),
  (2, 'Trujillo', 'B002'),
  (3, 'Chiclayo', 'B003'),
  (4, 'Piura',    'B004'),
  (5, 'Tumbes',   'B005');

insert into usuarios (id, nombre, rol, agencia_id) values
  (1, 'Rosa Gutiérrez (asesora)',  'asesor', 1),
  (2, 'Carlos Ñique (asesor)',     'asesor', 2),
  (3, 'Lucía Sánchez (asesora)',   'asesor', 3),
  (4, 'Martín Chunga (asesor)',    'asesor', 4),
  (5, 'Ana Peña (asesora)',        'asesor', 5),
  (6, 'Gerente General',           'gerente', null);
