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
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS desligado_em TEXT;
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS motivo_desligamento TEXT;
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS sessao_revogada_em BIGINT NOT NULL DEFAULT 0;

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
    status, fcm_tokens, is_principal, criado_em, cargo, turno, auth_user_id,
    motivo_desligamento
  ) VALUES (
    v_user_id,
    trim(p_nome),
    v_email_norm,
    trim(p_telefone),
    p_role,
    v_condo_id,
    v_bloco_id,
    v_apto_id,
    CASE WHEN p_role = 'PORTEIRO' THEN 'INATIVO' ELSE 'ATIVO' END,
    '[]'::jsonb,
    coalesce(p_is_principal, p_role = 'MORADOR'),
    v_today,
    p_cargo,
    p_turno,
    p_auth_user_id,
    CASE WHEN p_role = 'PORTEIRO' THEN 'Aguardando aprovação do síndico' ELSE NULL END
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

-- ============================================================================
-- ROTINA DE BACKUP DIÁRIO AUTOMÁTICO POR CONDOMÍNIO (RETENÇÃO DE 90 DIAS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.backups_diarios (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  data_referencia TEXT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  origem TEXT NOT NULL DEFAULT 'AUTOMATICO' CHECK (origem IN ('AUTOMATICO', 'MANUAL', 'CRON')),
  criado_por_id TEXT,
  criado_por_nome TEXT,
  resumo JSONB NOT NULL DEFAULT '{}'::jsonb,
  dados JSONB NOT NULL,
  tamanho_bytes INTEGER NOT NULL DEFAULT 0
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_backups_diarios_condo_data
  ON public.backups_diarios (condominium_id, data_referencia);

CREATE INDEX IF NOT EXISTS idx_backups_diarios_condo_criado
  ON public.backups_diarios (condominium_id, criado_em DESC);

ALTER TABLE public.backups_diarios ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "backups_diarios_select_admin" ON public.backups_diarios;
CREATE POLICY "backups_diarios_select_admin" ON public.backups_diarios
  FOR SELECT TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN');

DROP POLICY IF EXISTS "backups_diarios_delete_admin" ON public.backups_diarios;
CREATE POLICY "backups_diarios_delete_admin" ON public.backups_diarios
  FOR DELETE TO authenticated
  USING (condominium_id = public.get_my_condominium_id() AND public.get_my_role() = 'ADMIN');

-- Gera snapshot JSONB completo de um condomínio (uso interno via SECURITY DEFINER)
CREATE OR REPLACE FUNCTION public.gerar_snapshot_condominio(p_condominium_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_condo JSONB;
  v_blocos JSONB;
  v_aptos JSONB;
  v_usuarios JSONB;
  v_entregas JSONB;
  v_notificacoes JSONB;
  v_motoristas JSONB;
  v_motoristas_registros JSONB;
  v_resumo JSONB;
BEGIN
  SELECT to_jsonb(c) INTO v_condo
  FROM public.condominios c
  WHERE c.id = p_condominium_id;

  IF v_condo IS NULL THEN
    RAISE EXCEPTION 'Condomínio % não encontrado para backup.', p_condominium_id;
  END IF;

  SELECT coalesce(jsonb_agg(to_jsonb(b) ORDER BY b.nome), '[]'::jsonb) INTO v_blocos
  FROM public.blocos b
  WHERE b.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(a) ORDER BY a.numero), '[]'::jsonb) INTO v_aptos
  FROM public.apartamentos a
  WHERE a.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY u.nome), '[]'::jsonb) INTO v_usuarios
  FROM public.usuarios u
  WHERE u.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.timestamp_chegada DESC), '[]'::jsonb) INTO v_entregas
  FROM public.entregas e
  WHERE e.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(n) ORDER BY n.timestamp DESC), '[]'::jsonb) INTO v_notificacoes
  FROM public.notificacoes n
  WHERE n.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(m) ORDER BY m.nome), '[]'::jsonb) INTO v_motoristas
  FROM public.motoristas m
  WHERE m.condominium_id = p_condominium_id;

  SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.timestamp DESC), '[]'::jsonb) INTO v_motoristas_registros
  FROM public.motoristas_registros r
  WHERE r.condominium_id = p_condominium_id;

  v_resumo := jsonb_build_object(
    'blocos', jsonb_array_length(v_blocos),
    'apartamentos', jsonb_array_length(v_aptos),
    'usuarios', jsonb_array_length(v_usuarios),
    'entregas', jsonb_array_length(v_entregas),
    'notificacoes', jsonb_array_length(v_notificacoes),
    'motoristas', jsonb_array_length(v_motoristas),
    'motoristas_registros', jsonb_array_length(v_motoristas_registros)
  );

  RETURN jsonb_build_object(
    'versao', 1,
    'condominium_id', p_condominium_id,
    'gerado_em', now(),
    'resumo', v_resumo,
    'dados', jsonb_build_object(
      'condominio', v_condo,
      'blocos', v_blocos,
      'apartamentos', v_aptos,
      'usuarios', v_usuarios,
      'entregas', v_entregas,
      'notificacoes', v_notificacoes,
      'motoristas', v_motoristas,
      'motoristas_registros', v_motoristas_registros
    )
  );
END;
$$;

-- Executa ou atualiza o backup diário do condomínio do usuário autenticado (ADMIN ou PORTEIRO)
CREATE OR REPLACE FUNCTION public.executar_backup_diario_meu_condominio(
  p_forcar BOOLEAN DEFAULT FALSE,
  p_origem TEXT DEFAULT 'AUTOMATICO'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user RECORD;
  v_data_ref TEXT;
  v_origem_norm TEXT;
  v_existing public.backups_diarios%ROWTYPE;
  v_snapshot JSONB;
  v_dados JSONB;
  v_resumo JSONB;
  v_tamanho INTEGER;
  v_backup_id TEXT;
  v_saved public.backups_diarios%ROWTYPE;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sessão não autenticada.';
  END IF;

  SELECT id, nome, role, condominium_id
  INTO v_user
  FROM public.usuarios
  WHERE auth_user_id = auth.uid()
    AND status = 'ATIVO'
  LIMIT 1;

  IF v_user IS NULL OR v_user.role NOT IN ('ADMIN', 'PORTEIRO') THEN
    RAISE EXCEPTION 'Apenas síndico ou portaria podem executar backup do condomínio.';
  END IF;

  v_data_ref := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD');
  v_origem_norm := CASE WHEN upper(coalesce(p_origem, '')) = 'MANUAL' THEN 'MANUAL' ELSE 'AUTOMATICO' END;

  SELECT * INTO v_existing
  FROM public.backups_diarios
  WHERE condominium_id = v_user.condominium_id
    AND data_referencia = v_data_ref
  LIMIT 1;

  -- Em chamadas automáticas, se já foi atualizado nos últimos 5 minutos, evita reprocessamento repetido
  IF v_existing.id IS NOT NULL AND NOT coalesce(p_forcar, FALSE) THEN
    IF v_existing.atualizado_em > (now() - INTERVAL '5 minutes') THEN
      RETURN jsonb_build_object(
        'id', v_existing.id,
        'condominium_id', v_existing.condominium_id,
        'data_referencia', v_existing.data_referencia,
        'criado_em', v_existing.criado_em,
        'atualizado_em', v_existing.atualizado_em,
        'origem', v_existing.origem,
        'resumo', v_existing.resumo,
        'tamanho_bytes', v_existing.tamanho_bytes,
        'reutilizado', TRUE
      );
    END IF;
  END IF;

  v_snapshot := public.gerar_snapshot_condominio(v_user.condominium_id);
  v_dados := v_snapshot->'dados';
  v_resumo := v_snapshot->'resumo';
  v_tamanho := octet_length(v_dados::text);
  v_backup_id := coalesce(v_existing.id, 'bkp_' || v_user.condominium_id || '_' || replace(v_data_ref, '-', ''));

  INSERT INTO public.backups_diarios (
    id, condominium_id, data_referencia, criado_em, atualizado_em,
    origem, criado_por_id, criado_por_nome, resumo, dados, tamanho_bytes
  ) VALUES (
    v_backup_id, v_user.condominium_id, v_data_ref, now(), now(),
    v_origem_norm, v_user.id, v_user.nome, v_resumo, v_dados, v_tamanho
  )
  ON CONFLICT (condominium_id, data_referencia) DO UPDATE SET
    atualizado_em = now(),
    origem = CASE WHEN excluded.origem = 'MANUAL' THEN 'MANUAL' ELSE public.backups_diarios.origem END,
    criado_por_id = excluded.criado_por_id,
    criado_por_nome = excluded.criado_por_nome,
    resumo = excluded.resumo,
    dados = excluded.dados,
    tamanho_bytes = excluded.tamanho_bytes
  RETURNING * INTO v_saved;

  -- Retenção automática: mantém os últimos 90 dias por condomínio
  DELETE FROM public.backups_diarios
  WHERE condominium_id = v_user.condominium_id
    AND criado_em < (now() - INTERVAL '90 days');

  RETURN jsonb_build_object(
    'id', v_saved.id,
    'condominium_id', v_saved.condominium_id,
    'data_referencia', v_saved.data_referencia,
    'criado_em', v_saved.criado_em,
    'atualizado_em', v_saved.atualizado_em,
    'origem', v_saved.origem,
    'resumo', v_saved.resumo,
    'tamanho_bytes', v_saved.tamanho_bytes,
    'reutilizado', FALSE
  );
END;
$$;

-- Rotina em lote (para pg_cron noturno) que faz backup diário de todos os condomínios ativos
CREATE OR REPLACE FUNCTION public.executar_backup_diario_todos()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_condo RECORD;
  v_data_ref TEXT;
  v_snapshot JSONB;
  v_dados JSONB;
  v_resumo JSONB;
  v_tamanho INTEGER;
  v_count INTEGER := 0;
BEGIN
  v_data_ref := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD');

  FOR v_condo IN
    SELECT id FROM public.condominios WHERE coalesce(ativo, TRUE) = TRUE
  LOOP
    v_snapshot := public.gerar_snapshot_condominio(v_condo.id);
    v_dados := v_snapshot->'dados';
    v_resumo := v_snapshot->'resumo';
    v_tamanho := octet_length(v_dados::text);

    INSERT INTO public.backups_diarios (
      id, condominium_id, data_referencia, criado_em, atualizado_em,
      origem, criado_por_id, criado_por_nome, resumo, dados, tamanho_bytes
    ) VALUES (
      'bkp_' || v_condo.id || '_' || replace(v_data_ref, '-', ''),
      v_condo.id, v_data_ref, now(), now(),
      'CRON', 'system_cron', 'Rotina Diária Automática', v_resumo, v_dados, v_tamanho
    )
    ON CONFLICT (condominium_id, data_referencia) DO UPDATE SET
      atualizado_em = now(),
      resumo = excluded.resumo,
      dados = excluded.dados,
      tamanho_bytes = excluded.tamanho_bytes;

    v_count := v_count + 1;
  END LOOP;

  DELETE FROM public.backups_diarios
  WHERE criado_em < (now() - INTERVAL '90 days');

  RETURN v_count;
END;
$$;

-- Restaura um backup salvo do próprio condomínio (apenas ADMIN)
CREATE OR REPLACE FUNCTION public.restaurar_backup_condominio(p_backup_id TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_condo_id TEXT;
  v_role TEXT;
  v_backup public.backups_diarios%ROWTYPE;
  v_dados JSONB;
BEGIN
  v_condo_id := public.get_my_condominium_id();
  v_role := public.get_my_role();

  IF v_condo_id IS NULL OR v_role <> 'ADMIN' THEN
    RAISE EXCEPTION 'Apenas o síndico (ADMIN) pode restaurar backups.';
  END IF;

  SELECT * INTO v_backup
  FROM public.backups_diarios
  WHERE id = p_backup_id
    AND condominium_id = v_condo_id
  LIMIT 1;

  IF v_backup.id IS NULL THEN
    RAISE EXCEPTION 'Backup não encontrado para este condomínio.';
  END IF;

  v_dados := v_backup.dados;

  IF jsonb_typeof(v_dados->'condominio') = 'object' THEN
    INSERT INTO public.condominios
    SELECT * FROM jsonb_populate_record(NULL::public.condominios, v_dados->'condominio')
    ON CONFLICT (id) DO UPDATE SET
      nome = excluded.nome,
      endereco = excluded.endereco,
      possui_blocos = excluded.possui_blocos,
      notify_mode = excluded.notify_mode,
      logo_url = excluded.logo_url,
      codigo_acesso = excluded.codigo_acesso,
      plano = excluded.plano,
      ativo = excluded.ativo;
  END IF;

  IF jsonb_typeof(v_dados->'blocos') = 'array' THEN
    INSERT INTO public.blocos
    SELECT * FROM jsonb_populate_recordset(NULL::public.blocos, v_dados->'blocos')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO UPDATE SET
      nome = excluded.nome;
  END IF;

  IF jsonb_typeof(v_dados->'apartamentos') = 'array' THEN
    INSERT INTO public.apartamentos
    SELECT * FROM jsonb_populate_recordset(NULL::public.apartamentos, v_dados->'apartamentos')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO UPDATE SET
      bloco_id = excluded.bloco_id,
      bloco_nome = excluded.bloco_nome,
      numero = excluded.numero,
      andar = excluded.andar;
  END IF;

  IF jsonb_typeof(v_dados->'usuarios') = 'array' THEN
    INSERT INTO public.usuarios
    SELECT * FROM jsonb_populate_recordset(NULL::public.usuarios, v_dados->'usuarios')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO UPDATE SET
      nome = excluded.nome,
      telefone = excluded.telefone,
      role = excluded.role,
      bloco_id = excluded.bloco_id,
      apartamento_id = excluded.apartamento_id,
      status = excluded.status,
      is_principal = excluded.is_principal,
      cargo = excluded.cargo,
      turno = excluded.turno;
  END IF;

  IF jsonb_typeof(v_dados->'entregas') = 'array' THEN
    INSERT INTO public.entregas
    SELECT * FROM jsonb_populate_recordset(NULL::public.entregas, v_dados->'entregas')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO UPDATE SET
      status = excluded.status,
      data_retirada = excluded.data_retirada,
      hora_retirada = excluded.hora_retirada,
      timestamp_retirada = excluded.timestamp_retirada,
      retirado_por_id = excluded.retirado_por_id,
      retirado_por_nome = excluded.retirado_por_nome,
      observacao = excluded.observacao,
      assinatura_url = excluded.assinatura_url;
  END IF;

  IF jsonb_typeof(v_dados->'notificacoes') = 'array' THEN
    INSERT INTO public.notificacoes
    SELECT * FROM jsonb_populate_recordset(NULL::public.notificacoes, v_dados->'notificacoes')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO UPDATE SET
      lida = excluded.lida;
  END IF;

  IF jsonb_typeof(v_dados->'motoristas') = 'array' THEN
    INSERT INTO public.motoristas
    SELECT * FROM jsonb_populate_recordset(NULL::public.motoristas, v_dados->'motoristas')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO UPDATE SET
      nome = excluded.nome,
      placa_veiculo = excluded.placa_veiculo,
      empresa = excluded.empresa,
      ultima_entrega_data = excluded.ultima_entrega_data,
      ultima_entrega_hora = excluded.ultima_entrega_hora,
      ultima_entrega_timestamp = excluded.ultima_entrega_timestamp,
      total_entregas = excluded.total_entregas;
  END IF;

  IF jsonb_typeof(v_dados->'motoristas_registros') = 'array' THEN
    INSERT INTO public.motoristas_registros
    SELECT * FROM jsonb_populate_recordset(NULL::public.motoristas_registros, v_dados->'motoristas_registros')
    WHERE condominium_id = v_condo_id
    ON CONFLICT (id) DO NOTHING;
  END IF;

  RETURN jsonb_build_object('restored', TRUE, 'data_referencia', v_backup.data_referencia);
END;
$$;

REVOKE ALL ON FUNCTION public.gerar_snapshot_condominio(TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.executar_backup_diario_todos() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.executar_backup_diario_meu_condominio(BOOLEAN, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restaurar_backup_condominio(TEXT) TO authenticated;

-- Agendamento automático diário às 03:00 UTC (00:00 Brasília) caso pg_cron esteja habilitado no Supabase
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.unschedule('entregafacil-backup-diario')
    WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'entregafacil-backup-diario');

    PERFORM cron.schedule(
      'entregafacil-backup-diario',
      '0 3 * * *',
      'SELECT public.executar_backup_diario_todos();'
    );
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;

-- ============================================================================
-- SEGURANÇA: DESLIGAMENTO E REVOGAÇÃO IMEDIATA DE ACESSO DE FUNCIONÁRIOS
-- ============================================================================

ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS desligado_em TEXT;
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS motivo_desligamento TEXT;
ALTER TABLE public.usuarios ADD COLUMN IF NOT EXISTS sessao_revogada_em BIGINT NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.desligar_ou_alterar_status_usuario(
  p_usuario_id TEXT,
  p_novo_status TEXT,
  p_motivo TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_condo_id TEXT;
  v_role TEXT;
  v_target public.usuarios%ROWTYPE;
  v_status_norm TEXT;
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
  v_now_br TEXT := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
BEGIN
  v_condo_id := public.get_my_condominium_id();
  v_role := public.get_my_role();

  IF v_condo_id IS NULL OR v_role <> 'ADMIN' THEN
    RAISE EXCEPTION 'Apenas o síndico (ADMIN) pode bloquear ou liberar acessos.';
  END IF;

  v_status_norm := CASE WHEN upper(trim(coalesce(p_novo_status, ''))) = 'INATIVO' THEN 'INATIVO' ELSE 'ATIVO' END;

  SELECT * INTO v_target
  FROM public.usuarios
  WHERE id = p_usuario_id
    AND condominium_id = v_condo_id
  LIMIT 1;

  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado neste condomínio.';
  END IF;

  IF v_status_norm = 'INATIVO' AND v_target.auth_user_id = auth.uid() THEN
    RAISE EXCEPTION 'Você não pode desativar a sua própria conta de síndico.';
  END IF;

  IF v_status_norm = 'INATIVO' THEN
    UPDATE public.usuarios
       SET status = 'INATIVO',
           desligado_em = v_now_br,
           motivo_desligamento = nullif(trim(coalesce(p_motivo, '')), ''),
           sessao_revogada_em = v_now_ms
     WHERE id = v_target.id
       AND condominium_id = v_condo_id
     RETURNING * INTO v_target;

    -- Encerra imediatamente todas as sessões e refresh tokens ativos desse funcionário no servidor
    IF v_target.auth_user_id IS NOT NULL THEN
      BEGIN
        DELETE FROM auth.refresh_tokens WHERE user_id::text = v_target.auth_user_id::text;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
      BEGIN
        DELETE FROM auth.sessions WHERE user_id = v_target.auth_user_id;
      EXCEPTION WHEN OTHERS THEN NULL;
      END;
    END IF;
  ELSE
    UPDATE public.usuarios
       SET status = 'ATIVO',
           desligado_em = NULL,
           motivo_desligamento = NULL
     WHERE id = v_target.id
       AND condominium_id = v_condo_id
     RETURNING * INTO v_target;
  END IF;

  RETURN to_jsonb(v_target);
END;
$$;

GRANT EXECUTE ON FUNCTION public.desligar_ou_alterar_status_usuario(TEXT, TEXT, TEXT) TO authenticated;

-- Habilita Realtime na tabela de usuários para derrubar sessões abertas em tempo real ao desligar um funcionário
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    IF NOT EXISTS (
      SELECT 1
      FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = 'usuarios'
    ) THEN
      ALTER PUBLICATION supabase_realtime ADD TABLE public.usuarios;
    END IF;
  END IF;
EXCEPTION
  WHEN OTHERS THEN
    NULL;
END $$;


