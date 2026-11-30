-- ============================================================================
-- SCHEMA MULTI-CONDOMÍNIO + LOGIN SEGURO (SUPABASE AUTH + RLS)
-- Execute este script no SQL Editor do seu projeto Supabase.
-- É seguro rodar mesmo que as tabelas anteriores já tenham sido criadas.
-- ============================================================================

-- 1. Tabela de Condomínios (Multi-Tenant)
CREATE TABLE IF NOT EXISTS public.condominios (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  endereco TEXT NOT NULL,
  possui_blocos BOOLEAN NOT NULL DEFAULT TRUE,
  notify_mode TEXT NOT NULL DEFAULT 'TODOS',
  criado_em TEXT NOT NULL,
  logo_url TEXT,
  codigo_acesso TEXT,
  plano TEXT NOT NULL DEFAULT 'PRO',
  ativo BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE public.condominios ADD COLUMN IF NOT EXISTS codigo_acesso TEXT;
ALTER TABLE public.condominios ADD COLUMN IF NOT EXISTS plano TEXT NOT NULL DEFAULT 'PRO';
ALTER TABLE public.condominios ADD COLUMN IF NOT EXISTS ativo BOOLEAN NOT NULL DEFAULT TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_condominios_codigo_acesso
  ON public.condominios (upper(codigo_acesso))
  WHERE codigo_acesso IS NOT NULL;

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

-- 4. Tabela de Usuários (Síndico, Porteiros e Moradores) vinculados ao Supabase Auth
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
  turno TEXT,
  auth_user_id UUID
);

ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS auth_user_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS idx_usuarios_auth_user_id
  ON public.usuarios (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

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

-- 7. Tabela de Motoristas Cadastrados (Portaria - isolada por condomínio)
CREATE TABLE IF NOT EXISTS public.motoristas (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  nome TEXT NOT NULL,
  documento TEXT NOT NULL,
  documento_normalizado TEXT NOT NULL,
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

ALTER TABLE public.motoristas DROP CONSTRAINT IF EXISTS motoristas_documento_normalizado_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_motoristas_condo_doc
  ON public.motoristas (condominium_id, documento_normalizado);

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

-- Índices para consultas rápidas por condomínio
CREATE INDEX IF NOT EXISTS idx_blocos_condo ON public.blocos (condominium_id);
CREATE INDEX IF NOT EXISTS idx_aptos_condo ON public.apartamentos (condominium_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_condo ON public.usuarios (condominium_id);
CREATE INDEX IF NOT EXISTS idx_usuarios_email ON public.usuarios (lower(email));
CREATE INDEX IF NOT EXISTS idx_entregas_condo_ts ON public.entregas (condominium_id, timestamp_chegada DESC);
CREATE INDEX IF NOT EXISTS idx_entregas_condo_apto_status ON public.entregas (condominium_id, apartamento_numero, status);
CREATE INDEX IF NOT EXISTS idx_notificacoes_condo_morador ON public.notificacoes (condominium_id, morador_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_motoristas_registros_condo_ts ON public.motoristas_registros (condominium_id, timestamp DESC);

-- ============================================================================
-- FUNÇÕES DE SEGURANÇA MULTI-TENANT (SECURITY DEFINER)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.get_my_condominium_id()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.condominium_id
  FROM public.usuarios u
  WHERE u.auth_user_id = auth.uid()
    AND u.status = 'ATIVO'
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.get_my_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.role
  FROM public.usuarios u
  WHERE u.auth_user_id = auth.uid()
    AND u.status = 'ATIVO'
  LIMIT 1;
$$;

-- Listagem pública apenas de identidade visual (nome, logo, código) de condomínios ativos
CREATE OR REPLACE FUNCTION public.listar_condominios_publicos()
RETURNS TABLE (
  id TEXT,
  nome TEXT,
  endereco TEXT,
  possui_blocos BOOLEAN,
  notify_mode TEXT,
  criado_em TEXT,
  logo_url TEXT,
  codigo_acesso TEXT,
  plano TEXT,
  ativo BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.nome, c.endereco, c.possui_blocos, c.notify_mode, c.criado_em, c.logo_url, c.codigo_acesso, c.plano, c.ativo
  FROM public.condominios c
  WHERE c.ativo = TRUE
  ORDER BY c.nome ASC;
$$;

-- Busca pública de condomínio por código de acesso para a tela de login
CREATE OR REPLACE FUNCTION public.buscar_condominio_por_codigo(p_codigo TEXT)
RETURNS TABLE (
  id TEXT,
  nome TEXT,
  endereco TEXT,
  possui_blocos BOOLEAN,
  notify_mode TEXT,
  criado_em TEXT,
  logo_url TEXT,
  codigo_acesso TEXT,
  plano TEXT,
  ativo BOOLEAN
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT c.id, c.nome, c.endereco, c.possui_blocos, c.notify_mode, c.criado_em, c.logo_url, c.codigo_acesso, c.plano, c.ativo
  FROM public.condominios c
  WHERE c.ativo = TRUE
    AND (
      upper(trim(coalesce(c.codigo_acesso, ''))) = upper(trim(coalesce(p_codigo, '')))
      OR c.id = trim(coalesce(p_codigo, ''))
    )
  LIMIT 1;
$$;

-- Estrutura pública (blocos/aptos) apenas do condomínio escolhido durante o cadastro
CREATE OR REPLACE FUNCTION public.listar_estrutura_condominio(p_condominium_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_blocos JSONB;
  v_aptos JSONB;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.condominios WHERE id = p_condominium_id AND ativo = TRUE) THEN
    RETURN jsonb_build_object('blocos', '[]'::jsonb, 'apartamentos', '[]'::jsonb);
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.nome), '[]'::jsonb)
    INTO v_blocos
    FROM public.blocos b
   WHERE b.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.numero), '[]'::jsonb)
    INTO v_aptos
    FROM public.apartamentos a
   WHERE a.condominium_id = p_condominium_id;

  RETURN jsonb_build_object('blocos', v_blocos, 'apartamentos', v_aptos);
END;
$$;

-- Vincular usuário autenticado pelo e-mail (para usuários criados pelo síndico no painel) e retornar perfil + condomínio
CREATE OR REPLACE FUNCTION public.vincular_meu_usuario()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_email TEXT := lower(coalesce(auth.jwt() ->> 'email', ''));
  v_user public.usuarios%ROWTYPE;
  v_condo public.condominios%ROWTYPE;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  SELECT * INTO v_user FROM public.usuarios WHERE auth_user_id = v_uid LIMIT 1;

  IF NOT FOUND AND v_email <> '' THEN
    UPDATE public.usuarios
       SET auth_user_id = v_uid
     WHERE lower(email) = v_email
       AND (auth_user_id IS NULL OR auth_user_id = v_uid)
     RETURNING * INTO v_user;
  END IF;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('usuario', NULL, 'condominio', NULL);
  END IF;

  SELECT * INTO v_condo FROM public.condominios WHERE id = v_user.condominium_id LIMIT 1;

  RETURN jsonb_build_object(
    'usuario', to_jsonb(v_user),
    'condominio', to_jsonb(v_condo)
  );
END;
$$;

-- Cadastro seguro atômico (cria novo condomínio se ADMIN, ou vincula ao condomínio existente se MORADOR/PORTEIRO)
CREATE OR REPLACE FUNCTION public.completar_cadastro_usuario(
  p_auth_user_id UUID,
  p_nome TEXT,
  p_email TEXT,
  p_telefone TEXT,
  p_role TEXT,
  p_condominium_id TEXT DEFAULT NULL,
  p_condominio_nome TEXT DEFAULT NULL,
  p_codigo_acesso TEXT DEFAULT NULL,
  p_bloco_id TEXT DEFAULT NULL,
  p_bloco_nome TEXT DEFAULT NULL,
  p_apartamento_id TEXT DEFAULT NULL,
  p_apartamento_numero TEXT DEFAULT NULL,
  p_is_principal BOOLEAN DEFAULT TRUE,
  p_turno TEXT DEFAULT NULL,
  p_cargo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email_norm TEXT := lower(trim(p_email));
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
  v_today TEXT := to_char(current_date, 'YYYY-MM-DD');
  v_condo_id TEXT;
  v_codigo_limpo TEXT;
  v_bloco_id TEXT := p_bloco_id;
  v_bloco_nome TEXT := nullif(trim(coalesce(p_bloco_nome, '')), '');
  v_apto_id TEXT := p_apartamento_id;
  v_apto_num TEXT := nullif(trim(coalesce(p_apartamento_numero, '')), '');
  v_user_id TEXT;
  v_user public.usuarios%ROWTYPE;
  v_condo public.condominios%ROWTYPE;
BEGIN
  -- Garante que o auth_user_id realmente existe em auth.users com o mesmo e-mail
  IF NOT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = p_auth_user_id
      AND lower(email) = v_email_norm
  ) THEN
    RAISE EXCEPTION 'Usuário de autenticação inválido.';
  END IF;

  -- Evita duplicação caso já tenha sido cadastrado
  SELECT * INTO v_user FROM public.usuarios WHERE auth_user_id = p_auth_user_id OR lower(email) = v_email_norm LIMIT 1;
  IF FOUND THEN
    SELECT * INTO v_condo FROM public.condominios WHERE id = v_user.condominium_id LIMIT 1;
    RETURN jsonb_build_object('usuario', to_jsonb(v_user), 'condominio', to_jsonb(v_condo));
  END IF;

  IF p_role = 'ADMIN' THEN
    v_condo_id := 'condo_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 4);
    v_codigo_limpo := upper(regexp_replace(coalesce(nullif(trim(p_codigo_acesso), ''), p_condominio_nome, 'CONDO'), '[^A-Za-z0-9]', '', 'g'));
    v_codigo_limpo := substr(v_codigo_limpo, 1, 8);
    IF length(v_codigo_limpo) < 3 THEN
      v_codigo_limpo := 'CONDO';
    END IF;
    IF EXISTS (SELECT 1 FROM public.condominios WHERE upper(codigo_acesso) = v_codigo_limpo) THEN
      v_codigo_limpo := substr(v_codigo_limpo, 1, 6) || (100 + floor(random() * 899)::int)::text;
    END IF;

    INSERT INTO public.condominios (
      id, nome, endereco, possui_blocos, notify_mode, criado_em, logo_url, codigo_acesso, plano, ativo
    ) VALUES (
      v_condo_id,
      coalesce(nullif(trim(p_condominio_nome), ''), 'Novo Condomínio'),
      'Portaria Digital & Gestão de Encomendas',
      TRUE,
      'TODOS',
      v_today,
      '',
      v_codigo_limpo,
      'PRO',
      TRUE
    )
    RETURNING * INTO v_condo;

    -- Cria estrutura inicial básica para o novo condomínio
    INSERT INTO public.blocos (id, condominium_id, nome)
    VALUES ('bloco_' || v_condo_id || '_a', v_condo_id, 'Bloco A')
    ON CONFLICT (id) DO NOTHING;

    INSERT INTO public.apartamentos (id, condominium_id, bloco_id, bloco_nome, numero, andar)
    VALUES
      ('apto_' || v_condo_id || '_101', v_condo_id, 'bloco_' || v_condo_id || '_a', 'Bloco A', '101', '1º Andar'),
      ('apto_' || v_condo_id || '_102', v_condo_id, 'bloco_' || v_condo_id || '_a', 'Bloco A', '102', '1º Andar')
    ON CONFLICT (id) DO NOTHING;
  ELSE
    SELECT * INTO v_condo FROM public.condominios WHERE id = p_condominium_id AND ativo = TRUE LIMIT 1;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Condomínio não encontrado ou inativo. Verifique o código informado com o síndico.';
    END IF;
    v_condo_id := v_condo.id;

    IF p_role = 'MORADOR' THEN
      IF v_bloco_id IS NULL AND v_bloco_nome IS NOT NULL THEN
        SELECT id INTO v_bloco_id FROM public.blocos
         WHERE condominium_id = v_condo_id AND lower(nome) = lower(v_bloco_nome) LIMIT 1;
        IF v_bloco_id IS NULL THEN
          v_bloco_id := 'bloco_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 4);
          INSERT INTO public.blocos (id, condominium_id, nome)
          VALUES (v_bloco_id, v_condo_id, v_bloco_nome);
        END IF;
      ELSIF v_bloco_id IS NOT NULL THEN
        SELECT nome INTO v_bloco_nome FROM public.blocos WHERE id = v_bloco_id AND condominium_id = v_condo_id LIMIT 1;
      END IF;

      IF v_apto_id IS NULL AND v_apto_num IS NOT NULL THEN
        SELECT id INTO v_apto_id FROM public.apartamentos
         WHERE condominium_id = v_condo_id
           AND lower(numero) = lower(v_apto_num)
           AND (v_bloco_id IS NULL OR bloco_id = v_bloco_id)
         LIMIT 1;
        IF v_apto_id IS NULL THEN
          v_apto_id := 'apto_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 4);
          INSERT INTO public.apartamentos (id, condominium_id, bloco_id, bloco_nome, numero)
          VALUES (v_apto_id, v_condo_id, v_bloco_id, coalesce(v_bloco_nome, 'Geral'), v_apto_num);
        END IF;
      END IF;
    END IF;
  END IF;

  v_user_id := 'user_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 4);

  INSERT INTO public.usuarios (
    id, nome, email, telefone, role, condominium_id, bloco_id, apartamento_id,
    status, fcm_tokens, is_principal, criado_em, cargo, turno, auth_user_id
  ) VALUES (
    v_user_id,
    trim(p_nome),
    v_email_norm,
    trim(p_telefone),
    p_role,
    v_condo_id,
    v_bloco_id,
    v_apto_id,
    'ATIVO',
    '[]'::jsonb,
    coalesce(p_is_principal, p_role = 'MORADOR'),
    v_today,
    p_cargo,
    p_turno,
    p_auth_user_id
  )
  RETURNING * INTO v_user;

  RETURN jsonb_build_object(
    'usuario', to_jsonb(v_user),
    'condominio', to_jsonb(v_condo)
  );
END;
$$;

-- Permissões de execução das funções públicas/autenticadas
GRANT EXECUTE ON FUNCTION public.listar_condominios_publicos() TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.buscar_condominio_por_codigo(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.listar_estrutura_condominio(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.completar_cadastro_usuario(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN, TEXT, TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.vincular_meu_usuario() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_condominium_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_my_role() TO authenticated;

-- ============================================================================
-- POLÍTICAS RLS MULTI-CONDOMÍNIO (ISOLAMENTO TOTAL POR CONDOMINIUM_ID)
-- ============================================================================

ALTER TABLE public.condominios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.blocos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.apartamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.usuarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.entregas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notificacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motoristas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.motoristas_registros ENABLE ROW LEVEL SECURITY;

-- Limpar políticas antigas abertas
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'condominios', 'blocos', 'apartamentos', 'usuarios',
    'entregas', 'notificacoes', 'motoristas', 'motoristas_registros'
  ]
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS "Acesso completo app %I" ON public.%I;', t, t);
  END LOOP;
END $$;

-- Condomínios: cada usuário lê o próprio condomínio; apenas ADMIN atualiza o seu
DROP POLICY IF EXISTS "condominios_select_own" ON public.condominios;
CREATE POLICY "condominios_select_own" ON public.condominios
  FOR SELECT TO authenticated
  USING (id = public.get_my_condominium_id());

DROP POLICY IF EXISTS "condominios_update_admin" ON public.condominios;
CREATE POLICY "condominios_update_admin" ON public.condominios
  FOR UPDATE TO authenticated
  USING (id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN')
  WITH CHECK (id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN');

-- Blocos
DROP POLICY IF EXISTS "blocos_select_own" ON public.blocos;
CREATE POLICY "blocos_select_own" ON public.blocos
  FOR SELECT TO authenticated
  USING (condominium_id = public.get_my_condominium_id());

DROP POLICY IF EXISTS "blocos_write_admin" ON public.blocos;
CREATE POLICY "blocos_write_admin" ON public.blocos
  FOR ALL TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN')
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN');

-- Apartamentos
DROP POLICY IF EXISTS "apartamentos_select_own" ON public.apartamentos;
CREATE POLICY "apartamentos_select_own" ON public.apartamentos
  FOR SELECT TO authenticated
  USING (condominium_id = public.get_my_condominium_id());

DROP POLICY IF EXISTS "apartamentos_write_admin" ON public.apartamentos;
CREATE POLICY "apartamentos_write_admin" ON public.apartamentos
  FOR ALL TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN')
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN');

-- Usuários
DROP POLICY IF EXISTS "usuarios_select_own_condo" ON public.usuarios;
CREATE POLICY "usuarios_select_own_condo" ON public.usuarios
  FOR SELECT TO authenticated
  USING (condominium_id = public.get_my_condominium_id());

DROP POLICY IF EXISTS "usuarios_insert_admin" ON public.usuarios;
CREATE POLICY "usuarios_insert_admin" ON public.usuarios
  FOR INSERT TO authenticated
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN');

DROP POLICY IF EXISTS "usuarios_update_admin_or_self" ON public.usuarios;
CREATE POLICY "usuarios_update_admin_or_self" ON public.usuarios
  FOR UPDATE TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND (public.get_my_role() = 'ADMIN' OR auth_user_id = auth.uid()))
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND (public.get_my_role() = 'ADMIN' OR auth_user_id = auth.uid()));

-- Entregas
DROP POLICY IF EXISTS "entregas_select_own_condo" ON public.entregas;
CREATE POLICY "entregas_select_own_condo" ON public.entregas
  FOR SELECT TO authenticated
  USING (condominium_id = public.get_my_condominium_id());

DROP POLICY IF EXISTS "entregas_insert_staff" ON public.entregas;
CREATE POLICY "entregas_insert_staff" ON public.entregas
  FOR INSERT TO authenticated
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND public.get_my_role() IN ('ADMIN', 'PORTEIRO'));

DROP POLICY IF EXISTS "entregas_update_own_condo" ON public.entregas;
CREATE POLICY "entregas_update_own_condo" ON public.entregas
  FOR UPDATE TO authenticated
  USING (condominium_id = public.get_my_condominium_id())
  WITH CHECK (condominium_id = public.get_my_condominium_id());

-- Notificações
DROP POLICY IF EXISTS "notificacoes_own_condo" ON public.notificacoes;
CREATE POLICY "notificacoes_own_condo" ON public.notificacoes
  FOR ALL TO authenticated
  USING (condominium_id = public.get_my_condominium_id())
  WITH CHECK (condominium_id = public.get_my_condominium_id());

-- Motoristas e registros de motoristas (Portaria e Síndico do próprio condomínio)
DROP POLICY IF EXISTS "motoristas_staff_own_condo" ON public.motoristas;
CREATE POLICY "motoristas_staff_own_condo" ON public.motoristas
  FOR ALL TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND public.get_my_role() IN ('ADMIN', 'PORTEIRO'))
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND public.get_my_role() IN ('ADMIN', 'PORTEIRO'));

DROP POLICY IF EXISTS "motoristas_registros_staff_own_condo" ON public.motoristas_registros;
CREATE POLICY "motoristas_registros_staff_own_condo" ON public.motoristas_registros
  FOR ALL TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND public.get_my_role() IN ('ADMIN', 'PORTEIRO'))
  WITH CHECK (condominium_id = public.get_my_condominium_id() AND public.get_my_role() IN ('ADMIN', 'PORTEIRO'));

-- Atualiza código padrão do condomínio de demonstração existente
INSERT INTO public.condominios (id, nome, endereco, possui_blocos, notify_mode, criado_em, logo_url, codigo_acesso, plano, ativo)
VALUES ('condo_jardim_01', 'Condomínio Residencial Jardim', 'Av. das Palmeiras, 1420 - Jardim das Flores', TRUE, 'TODOS', '2026-01-15', '', 'JARDIM01', 'PRO', TRUE)
ON CONFLICT (id) DO UPDATE
SET codigo_acesso = COALESCE(NULLIF(public.condominios.codigo_acesso, ''), 'JARDIM01');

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
