-- Esquema de base de datos (PostgreSQL / Supabase) del sistema de préstamos.
-- La aplicación entregada funciona sin servidor (localStorage) para poder
-- probarla sin restricciones; este esquema es el modelo relacional equivalente.

create table agencias (
  id          bigint generated always as identity primary key,
  nombre      text not null unique
);

create table clientes (
  id          bigint generated always as identity primary key,
  dni         char(8) not null unique,
  nombres     text not null,          -- exacto como en el DNI, con tildes
  apellidos   text not null,
  nacional    boolean not null default true,
  dni_vigente boolean not null default true,
  fallecido   boolean not null default false
);

create table prestamos (
  id            bigint generated always as identity primary key,
  cliente_id    bigint not null references clientes(id),
  agencia_id    bigint not null references agencias(id),
  fecha         date not null,
  capital       numeric(12,2) not null check (capital > 0),
  plazo_meses   int not null check (plazo_meses between 1 and 60),
  tea           numeric(6,4) not null default 0.30,
  estado        text not null default 'vigente'
                check (estado in ('vigente','moroso','pagado','extrajudicial')),
  creado_en     timestamptz not null default now()
);

create table cuotas (
  id            bigint generated always as identity primary key,
  prestamo_id   bigint not null references prestamos(id) on delete cascade,
  numero        int not null,
  vencimiento   date not null,        -- cada 30 días desde el desembolso
  capital       numeric(12,2) not null,
  interes       numeric(12,2) not null,
  saldo         numeric(12,2) not null,
  mora_acumulada numeric(12,2) not null default 0,  -- 1% diario sobre saldo vencido
  mora_detenida_hasta date,           -- amortización parcial detiene la mora ese mes
  estado        text not null default 'pendiente'
                check (estado in ('pendiente','parcial','pagada')),
  unique (prestamo_id, numero)
);

create table pagos (
  id            bigint generated always as identity primary key,
  prestamo_id   bigint not null references prestamos(id),
  agencia_id    bigint not null references agencias(id),  -- puede pagar en cualquier agencia
  fecha         timestamptz not null default now(),
  medio         text not null check (medio in ('efectivo','yape','transferencia')),
  monto         numeric(12,2) not null check (monto > 0),
  comprobante   text not null unique
);

create table pago_detalle (
  pago_id       bigint not null references pagos(id) on delete cascade,
  cuota_id      bigint not null references cuotas(id),
  monto_mora    numeric(12,2) not null default 0,
  monto_capital numeric(12,2) not null default 0,
  primary key (pago_id, cuota_id)
);

insert into agencias (nombre) values
  ('Chimbote'), ('Trujillo'), ('Chiclayo'), ('Piura'), ('Tumbes');
