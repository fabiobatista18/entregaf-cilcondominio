-- ============================================================================
-- SCHEMA COMPLETO DO APP ENTREGA FÁCIL CONDOMÍNIO PARA SUPABASE (POSTGRESQL)
-- Execute este script uma única vez no SQL Editor do seu projeto Supabase.
-- ============================================================================

-- 1. Tabela de Condomínios
CREATE TABLE IF NOT EXISTS public.condominios (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  endereco TEXT NOT NULL,
  possui_blocos BOOLEAN NOT NULL DEFAULT TRUE,
  notify_mode TEXT NOT NULL DEFAULT 'TODOS',
  criado_em TEXT NOT NULL,
  logo_url TEXT
);

-- 2. Tabela de Blocos
CREATE TABLE IF NOT EXISTS public.blocos (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  nome TEXT NOT NULL
);

-- 3. Tabela de Apartamentos
CREATE TABLE IF NOT EXISTS public.apartamentos (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  bloco_id TEXT,
  bloco_nome TEXT,
  numero TEXT NOT NULL,
  andar TEXT
);

-- 4. Tabela de Usuários (Síndico, Porteiros e Moradores)
CREATE TABLE IF NOT EXISTS public.usuarios (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  telefone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('ADMIN', 'PORTEIRO', 'MORADOR')),
  condominium_id TEXT NOT NULL,
  bloco_id TEXT,
  apartamento_id TEXT,
  status TEXT NOT NULL DEFAULT 'ATIVO' CHECK (status IN ('ATIVO', 'INATIVO')),
  fcm_tokens JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_principal BOOLEAN DEFAULT FALSE,
  criado_em TEXT,
  cargo TEXT,
  turno TEXT
);

-- 5. Tabela de Entregas / Encomendas
CREATE TABLE IF NOT EXISTS public.entregas (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  bloco_id TEXT,
  bloco_nome TEXT,
  apartamento_id TEXT NOT NULL,
  apartamento_numero TEXT NOT NULL,
  morador_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  morador_nomes JSONB NOT NULL DEFAULT '[]'::jsonb,
  morador_principal_nome TEXT NOT NULL,
  registrado_por_id TEXT NOT NULL,
  registrado_por_nome TEXT NOT NULL,
  tipo_entrega TEXT NOT NULL,
  empresa_entrega TEXT NOT NULL,
  foto_url TEXT NOT NULL,
  data_chegada TEXT NOT NULL,
  hora_chegada TEXT NOT NULL,
  timestamp_chegada BIGINT NOT NULL,
  status TEXT NOT NULL DEFAULT 'AGUARDANDO_RETIRADA' CHECK (status IN ('AGUARDANDO_RETIRADA', 'RETIRADA', 'CANCELADA')),
  data_retirada TEXT,
  hora_retirada TEXT,
  timestamp_retirada BIGINT,
  retirado_por_id TEXT,
  retirado_por_nome TEXT,
  observacao TEXT,
  codigo_barras TEXT,
  assinatura_url TEXT
);

-- 6. Tabela de Notificações
CREATE TABLE IF NOT EXISTS public.notificacoes (
  id TEXT PRIMARY KEY,
  entrega_id TEXT NOT NULL,
  morador_id TEXT NOT NULL,
  condominium_id TEXT NOT NULL,
  titulo TEXT NOT NULL,
  corpo TEXT NOT NULL,
  data_hora TEXT NOT NULL,
  timestamp BIGINT NOT NULL,
  lida BOOLEAN NOT NULL DEFAULT FALSE,
  apartamento_numero TEXT NOT NULL,
  empresa_entrega TEXT NOT NULL,
  hora_chegada TEXT NOT NULL,
  foto_url TEXT
);

-- 7. Tabela de Motoristas Cadastrados (Portaria)
CREATE TABLE IF NOT EXISTS public.motoristas (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  documento TEXT NOT NULL,
  documento_normalizado TEXT NOT NULL UNIQUE,
  placa_veiculo TEXT NOT NULL,
  empresa TEXT NOT NULL,
  criado_em TEXT NOT NULL,
  ultima_entrega_data TEXT NOT NULL,
  ultima_entrega_hora TEXT NOT NULL,
  ultima_entrega_timestamp BIGINT NOT NULL,
  total_entregas INTEGER NOT NULL DEFAULT 1,
  registrado_por_id TEXT NOT NULL,
  registrado_por_nome TEXT NOT NULL
);

-- 8. Histórico de Entregas de Motoristas
CREATE TABLE IF NOT EXISTS public.motoristas_registros (
  id TEXT PRIMARY KEY,
  motorista_id TEXT NOT NULL,
  condominium_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  documento TEXT NOT NULL,
  placa_veiculo TEXT NOT NULL,
  empresa TEXT NOT NULL,
  data TEXT NOT NULL,
  hora TEXT NOT NULL,
  timestamp BIGINT NOT NULL,
  registrado_por_id TEXT NOT NULL,
  registrado_por_nome TEXT NOT NULL
);

-- Índices para consultas rápidas
CREATE INDEX IF NOT EXISTS idx_entregas_apto_status ON public.entregas (apartamento_numero, status);
CREATE INDEX IF NOT EXISTS idx_entregas_timestamp ON public.entregas (timestamp_chegada DESC);
CREATE INDEX IF NOT EXISTS idx_usuarios_email ON public.usuarios (email);
CREATE INDEX IF NOT EXISTS idx_motoristas_doc ON public.motoristas (documento_normalizado);
CREATE INDEX IF NOT EXISTS idx_motoristas_registros_ts ON public.motoristas_registros (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_notificacoes_morador ON public.notificacoes (morador_id, timestamp DESC);

-- Habilitar RLS e liberar acesso da aplicação cliente
ALTER TABLE public.condominios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apartamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entregas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motoristas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motoristas_registros ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'condominios',
    'blocos',
    'apartamentos',
    'usuarios',
    'entregas',
    'notificacoes',
    'motoristas',
    'motoristas_registros'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Acesso completo app %I" ON public.%I;', t, t);
    EXECUTE format('CREATE POLICY "Acesso completo app %I" ON public.%I FOR ALL USING (true) WITH CHECK (true);', t, t);
  END LOOP;
END $$;

-- Dados iniciais padrão (não sobrescreve registros existentes)
INSERT INTO public.condominios (id, nome, endereco, possui_blocos, notify_mode, criado_em, logo_url)
VALUES ('condo_jardim_01', 'Condomínio Residencial Jardim', 'Av. das Palmeiras, 1420 - Jardim das Flores', TRUE, 'TODOS', '2026-01-15', '')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.blocos (id, condominium_id, nome) VALUES
  ('bloco_a', 'condo_jardim_01', 'Bloco A'),
  ('bloco_b', 'condo_jardim_01', 'Bloco B')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.apartamentos (id, condominium_id, bloco_id, bloco_nome, numero, andar) VALUES
  ('apto_101', 'condo_jardim_01', 'bloco_a', 'Bloco A', '101', '1º Andar'),
  ('apto_102', 'condo_jardim_01', 'bloco_a', 'Bloco A', '102', '1º Andar'),
  ('apto_103', 'condo_jardim_01', 'bloco_a', 'Bloco A', '103', '1º Andar'),
  ('apto_201', 'condo_jardim_01', 'bloco_b', 'Bloco B', '201', '2º Andar'),
  ('apto_202', 'condo_jardim_01', 'bloco_b', 'Bloco B', '202', '2º Andar')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.usuarios (id, nome, email, telefone, role, condominium_id, bloco_id, apartamento_id, status, fcm_tokens, is_principal, criado_em) VALUES
  ('user_admin', 'Roberto Síndico', 'admin@condominio.com', '(11) 98765-4321', 'ADMIN', 'condo_jardim_01', NULL, NULL, 'ATIVO', '[]'::jsonb, FALSE, '2026-01-15'),
  ('user_porteiro_carlos', 'Carlos Porteiro', 'porteiro@condominio.com', '(11) 97777-8888', 'PORTEIRO', 'condo_jardim_01', NULL, NULL, 'ATIVO', '[]'::jsonb, FALSE, '2026-01-20'),
  ('user_morador_joao', 'João da Silva', 'joao@email.com', '(11) 99123-4567', 'MORADOR', 'condo_jardim_01', 'bloco_a', 'apto_102', 'ATIVO', '["token_device_joao_pixel8"]'::jsonb, TRUE, '2026-02-01'),
  ('user_morador_maria', 'Maria Santos', 'maria@email.com', '(11) 99456-7890', 'MORADOR', 'condo_jardim_01', 'bloco_a', 'apto_101', 'ATIVO', '["token_device_maria_iphone15"]'::jsonb, TRUE, '2026-02-05'),
  ('user_morador_pedro', 'Pedro Oliveira', 'pedro@email.com', '(11) 99321-7654', 'MORADOR', 'condo_jardim_01', 'bloco_b', 'apto_201', 'ATIVO', '["token_device_pedro_galaxy"]'::jsonb, TRUE, '2026-02-10')
ON CONFLICT (id) DO NOTHING;
