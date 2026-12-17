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

-- ============================================================================
-- SUPER ADMIN & AUDITORIA DE AÇÕES DOS SÍNDICOS (MULTI-CONDOMÍNIO)
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Tabela de contas Super Admin (protegida sem políticas públicas diretas)
CREATE TABLE IF NOT EXISTS public.super_admin_contas (
  id TEXT PRIMARY KEY,
  usuario TEXT NOT NULL,
  nome TEXT NOT NULL,
  email TEXT,
  senha_hash TEXT NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  ultimo_acesso TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_super_admin_usuario_lower
  ON public.super_admin_contas (lower(usuario));

-- Sessões temporárias do Super Admin (token opaco gerado no servidor)
CREATE TABLE IF NOT EXISTS public.super_admin_sessoes (
  token TEXT PRIMARY KEY,
  super_admin_id TEXT NOT NULL REFERENCES public.super_admin_contas(id) ON DELETE CASCADE,
  expira_em TIMESTAMPTZ NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_super_admin_sessoes_expira
  ON public.super_admin_sessoes (expira_em);

-- Tabela de Auditoria (registra automaticamente tudo que o síndico e a portaria fazem)
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id TEXT PRIMARY KEY,
  condominium_id TEXT NOT NULL,
  condominio_nome TEXT,
  acao TEXT NOT NULL,
  entidade TEXT,
  usuario_id TEXT NOT NULL,
  usuario_nome TEXT NOT NULL,
  usuario_role TEXT,
  detalhes TEXT NOT NULL,
  dados_resumo JSONB,
  timestamp BIGINT NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_ts
  ON public.audit_logs (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_condo_ts
  ON public.audit_logs (condominium_id, timestamp DESC);

ALTER TABLE public.super_admin_contas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.super_admin_sessoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Função para cadastrar ou atualizar usuário/senha do Super Admin exclusivamente pelo SQL Editor / servidor
CREATE OR REPLACE FUNCTION public.configurar_super_admin(
  p_usuario TEXT,
  p_senha TEXT,
  p_nome TEXT DEFAULT 'Super Administrador',
  p_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_usuario_norm TEXT := lower(trim(coalesce(p_usuario, '')));
  v_email_norm TEXT := nullif(lower(trim(coalesce(p_email, ''))), '');
  v_nome_norm TEXT := coalesce(nullif(trim(p_nome), ''), 'Super Administrador');
  v_hash TEXT;
  v_id TEXT;
BEGIN
  IF length(v_usuario_norm) < 3 THEN
    RAISE EXCEPTION 'Informe um usuário com pelo menos 3 caracteres.';
  END IF;
  IF length(coalesce(p_senha, '')) < 6 THEN
    RAISE EXCEPTION 'A senha do Super Admin deve ter pelo menos 6 caracteres.';
  END IF;

  v_hash := crypt(p_senha, gen_salt('bf', 10));
  v_id := 'super_' || substr(md5(v_usuario_norm), 1, 12);

  INSERT INTO public.super_admin_contas (id, usuario, nome, email, senha_hash, ativo)
  VALUES (v_id, v_usuario_norm, v_nome_norm, v_email_norm, v_hash, TRUE)
  ON CONFLICT (id) DO UPDATE SET
    usuario = excluded.usuario,
    nome = excluded.nome,
    email = COALESCE(excluded.email, public.super_admin_contas.email),
    senha_hash = excluded.senha_hash,
    ativo = TRUE;

  RETURN jsonb_build_object(
    'id', v_id,
    'usuario', v_usuario_norm,
    'nome', v_nome_norm,
    'email', v_email_norm,
    'configurado', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.configurar_super_admin(TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

-- Validação interna de sessão do Super Admin
CREATE OR REPLACE FUNCTION public._validar_sessao_super_admin(p_token TEXT)
RETURNS public.super_admin_contas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
BEGIN
  IF coalesce(trim(p_token), '') = '' THEN
    RAISE EXCEPTION 'Sessão Super Admin não informada.';
  END IF;

  DELETE FROM public.super_admin_sessoes WHERE expira_em <= now();

  SELECT c.*
    INTO v_conta
    FROM public.super_admin_sessoes s
    JOIN public.super_admin_contas c ON c.id = s.super_admin_id
   WHERE s.token = trim(p_token)
     AND s.expira_em > now()
     AND c.ativo = TRUE
   LIMIT 1;

  IF v_conta.id IS NULL THEN
    RAISE EXCEPTION 'Sessão Super Admin inválida ou expirada. Faça login novamente.';
  END IF;

  RETURN v_conta;
END;
$$;

REVOKE ALL ON FUNCTION public._validar_sessao_super_admin(TEXT) FROM PUBLIC, anon, authenticated;

-- Verifica se já existe Super Admin cadastrado (não expõe credenciais)
CREATE OR REPLACE FUNCTION public.super_admin_status_configuracao()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'possuiSuperAdmin', EXISTS (SELECT 1 FROM public.super_admin_contas WHERE ativo = TRUE)
  );
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_status_configuracao() TO anon, authenticated;

-- Login do Super Admin (usuário ou e-mail + senha)
CREATE OR REPLACE FUNCTION public.super_admin_login(
  p_usuario TEXT,
  p_senha TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_ident TEXT := lower(trim(coalesce(p_usuario, '')));
  v_conta public.super_admin_contas%ROWTYPE;
  v_token TEXT;
  v_total INTEGER;
BEGIN
  SELECT count(*) INTO v_total FROM public.super_admin_contas WHERE ativo = TRUE;
  IF v_total = 0 THEN
    RAISE EXCEPTION 'Nenhuma conta Super Admin configurada no Supabase. Execute configurar_super_admin no SQL Editor.';
  END IF;

  SELECT *
    INTO v_conta
    FROM public.super_admin_contas
   WHERE ativo = TRUE
     AND (lower(usuario) = v_ident OR lower(coalesce(email, '')) = v_ident)
   LIMIT 1;

  IF v_conta.id IS NULL OR crypt(coalesce(p_senha, ''), v_conta.senha_hash) <> v_conta.senha_hash THEN
    RAISE EXCEPTION 'Usuário ou senha do Super Admin incorretos.';
  END IF;

  v_token := encode(gen_random_bytes(32), 'hex');

  INSERT INTO public.super_admin_sessoes (token, super_admin_id, expira_em)
  VALUES (v_token, v_conta.id, now() + INTERVAL '24 hours');

  UPDATE public.super_admin_contas
     SET ultimo_acesso = now()
   WHERE id = v_conta.id;

  RETURN jsonb_build_object(
    'token', v_token,
    'superAdmin', jsonb_build_object(
      'id', v_conta.id,
      'usuario', v_conta.usuario,
      'nome', v_conta.nome,
      'email', v_conta.email,
      'ultimoAcesso', to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_login(TEXT, TEXT) TO anon, authenticated;

-- Validar sessão ativa do Super Admin
CREATE OR REPLACE FUNCTION public.super_admin_validar_sessao(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);
  RETURN jsonb_build_object(
    'valid', TRUE,
    'superAdmin', jsonb_build_object(
      'id', v_conta.id,
      'usuario', v_conta.usuario,
      'nome', v_conta.nome,
      'email', v_conta.email,
      'ultimoAcesso', CASE
        WHEN v_conta.ultimo_acesso IS NOT NULL
        THEN to_char(v_conta.ultimo_acesso AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
        ELSE NULL
      END
    )
  );
EXCEPTION WHEN OTHERS THEN
  RETURN jsonb_build_object('valid', FALSE);
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_validar_sessao(TEXT) TO anon, authenticated;

-- Logout do Super Admin
CREATE OR REPLACE FUNCTION public.super_admin_logout(p_token TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.super_admin_sessoes WHERE token = trim(coalesce(p_token, ''));
  RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_logout(TEXT) TO anon, authenticated;

-- Alterar usuário, nome, e-mail ou senha do Super Admin autenticado
DROP FUNCTION IF EXISTS public.super_admin_alterar_credenciais(TEXT, TEXT, TEXT, TEXT, TEXT);
CREATE OR REPLACE FUNCTION public.super_admin_alterar_credenciais(
  p_token TEXT,
  p_senha_atual TEXT,
  p_novo_usuario TEXT DEFAULT NULL,
  p_nova_senha TEXT DEFAULT NULL,
  p_novo_nome TEXT DEFAULT NULL,
  p_novo_email TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_user_final TEXT;
  v_nome_final TEXT;
  v_email_final TEXT;
  v_hash_final TEXT;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);

  IF crypt(coalesce(p_senha_atual, ''), v_conta.senha_hash) <> v_conta.senha_hash THEN
    RAISE EXCEPTION 'A senha atual informada está incorreta.';
  END IF;

  v_user_final := coalesce(nullif(lower(trim(coalesce(p_novo_usuario, ''))), ''), v_conta.usuario);
  IF length(v_user_final) < 3 THEN
    RAISE EXCEPTION 'O nome de usuário deve ter pelo menos 3 caracteres.';
  END IF;

  v_nome_final := coalesce(nullif(trim(coalesce(p_novo_nome, '')), ''), v_conta.nome);
  v_email_final := CASE
    WHEN p_novo_email IS NULL THEN v_conta.email
    ELSE nullif(lower(trim(p_novo_email)), '')
  END;

  IF coalesce(p_nova_senha, '') <> '' THEN
    IF length(p_nova_senha) < 6 THEN
      RAISE EXCEPTION 'A nova senha deve ter pelo menos 6 caracteres.';
    END IF;
    v_hash_final := crypt(p_nova_senha, gen_salt('bf', 10));
  ELSE
    v_hash_final := v_conta.senha_hash;
  END IF;

  UPDATE public.super_admin_contas
     SET usuario = v_user_final,
         nome = v_nome_final,
         email = v_email_final,
         senha_hash = v_hash_final
   WHERE id = v_conta.id
   RETURNING * INTO v_conta;

  RETURN jsonb_build_object(
    'id', v_conta.id,
    'usuario', v_conta.usuario,
    'nome', v_conta.nome,
    'email', v_conta.email
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_alterar_credenciais(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- Trigger automática de auditoria para acompanhar tudo que o síndico e a portaria fazem
CREATE OR REPLACE FUNCTION public.trg_registrar_audit_log()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_actor_id TEXT := 'sistema';
  v_actor_nome TEXT := 'Sistema / Administração';
  v_actor_role TEXT := 'SISTEMA';
  v_condo_id TEXT;
  v_condo_nome TEXT;
  v_acao TEXT;
  v_entidade TEXT := upper(TG_TABLE_NAME);
  v_detalhes TEXT;
  v_resumo JSONB := NULL;
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
BEGIN
  IF v_uid IS NOT NULL THEN
    SELECT u.id, u.nome, u.role
      INTO v_actor_id, v_actor_nome, v_actor_role
      FROM public.usuarios u
     WHERE u.auth_user_id = v_uid
     LIMIT 1;
    IF v_actor_id IS NULL THEN
      v_actor_id := v_uid::text;
      v_actor_nome := coalesce(auth.jwt() ->> 'email', 'Usuário Autenticado');
    END IF;
  END IF;

  IF TG_TABLE_NAME = 'condominios' THEN
    v_condo_id := NEW.id;
    v_condo_nome := NEW.nome;
    IF TG_OP = 'INSERT' THEN
      v_acao := 'CRIOU_CONDOMINIO';
      v_detalhes := format('Condomínio "%s" cadastrado (código %s, plano %s).', NEW.nome, coalesce(NEW.codigo_acesso, '-'), NEW.plano);
    ELSE
      IF OLD.ativo IS DISTINCT FROM NEW.ativo THEN
        v_acao := CASE WHEN NEW.ativo THEN 'ATIVOU_CONDOMINIO' ELSE 'SUSPENDEU_CONDOMINIO' END;
        v_detalhes := format('Status do condomínio "%s" alterado para %s.', NEW.nome, CASE WHEN NEW.ativo THEN 'ATIVO' ELSE 'SUSPENSO' END);
      ELSE
        v_acao := 'ATUALIZOU_CONDOMINIO';
        v_detalhes := format('Configurações/identidade visual de "%s" atualizadas (notificações: %s).', NEW.nome, NEW.notify_mode);
      END IF;
    END IF;
    v_resumo := jsonb_build_object('plano', NEW.plano, 'ativo', NEW.ativo, 'notify_mode', NEW.notify_mode);

  ELSIF TG_TABLE_NAME = 'blocos' THEN
    v_condo_id := coalesce(NEW.condominium_id, OLD.condominium_id);
    IF TG_OP = 'INSERT' THEN
      v_acao := 'CRIOU_BLOCO';
      v_detalhes := format('Cadastrou o bloco "%s".', NEW.nome);
    ELSE
      v_acao := 'EXCLUIU_BLOCO';
      v_detalhes := format('Removeu o bloco "%s".', OLD.nome);
    END IF;

  ELSIF TG_TABLE_NAME = 'apartamentos' THEN
    v_condo_id := coalesce(NEW.condominium_id, OLD.condominium_id);
    IF TG_OP = 'INSERT' THEN
      v_acao := 'CRIOU_APARTAMENTO';
      v_detalhes := format('Cadastrou o Apto %s (%s).', NEW.numero, coalesce(NEW.bloco_nome, 'Geral'));
    ELSE
      v_acao := 'EXCLUIU_APARTAMENTO';
      v_detalhes := format('Removeu o Apto %s (%s).', OLD.numero, coalesce(OLD.bloco_nome, 'Geral'));
    END IF;

  ELSIF TG_TABLE_NAME = 'usuarios' THEN
    v_condo_id := coalesce(NEW.condominium_id, OLD.condominium_id);
    IF TG_OP = 'INSERT' THEN
      v_acao := 'CADASTROU_USUARIO';
      v_detalhes := format('Cadastrou %s (%s) — status %s.', NEW.nome, NEW.role, NEW.status);
    ELSIF TG_OP = 'UPDATE' THEN
      -- Ignora vinculação automática silenciosa do auth_user_id sem mudança funcional
      IF OLD.status = NEW.status AND OLD.role = NEW.role AND OLD.nome = NEW.nome AND OLD.telefone = NEW.telefone AND OLD.apartamento_id IS NOT DISTINCT FROM NEW.apartamento_id THEN
        RETURN COALESCE(NEW, OLD);
      END IF;
      IF OLD.status IS DISTINCT FROM NEW.status THEN
        v_acao := CASE WHEN NEW.status = 'INATIVO' THEN 'DESLIGOU_USUARIO' ELSE 'ATIVOU_USUARIO' END;
        v_detalhes := format(
          '%s %s (%s)%s.',
          CASE WHEN NEW.status = 'INATIVO' THEN 'Bloqueou/desligou' ELSE 'Liberou/reativou' END,
          NEW.nome,
          NEW.role,
          CASE WHEN coalesce(NEW.motivo_desligamento, '') <> '' THEN ' — Motivo: ' || NEW.motivo_desligamento ELSE '' END
        );
      ELSE
        v_acao := 'EDITOU_USUARIO';
        v_detalhes := format('Atualizou dados de %s (%s).', NEW.nome, NEW.role);
      END IF;
    ELSE
      v_acao := 'EXCLUIU_USUARIO';
      v_detalhes := format('Removeu o usuário %s (%s).', OLD.nome, OLD.role);
    END IF;

  ELSIF TG_TABLE_NAME = 'entregas' THEN
    v_condo_id := NEW.condominium_id;
    IF TG_OP = 'INSERT' THEN
      v_acao := 'REGISTROU_ENTREGA';
      v_detalhes := format('Registrou encomenda %s para Apto %s (%s).', NEW.empresa_entrega, NEW.apartamento_numero, NEW.morador_principal_nome);
    ELSIF OLD.status IS DISTINCT FROM NEW.status THEN
      IF NEW.status = 'RETIRADA' THEN
        v_acao := 'CONFIRMOU_RETIRADA';
        v_detalhes := format('Retirada confirmada (%s • Apto %s) por %s.', NEW.empresa_entrega, NEW.apartamento_numero, coalesce(NEW.retirado_por_nome, 'Morador'));
      ELSIF NEW.status = 'CANCELADA' THEN
        v_acao := 'CANCELOU_ENTREGA';
        v_detalhes := format('Cancelou entrega (%s • Apto %s).', NEW.empresa_entrega, NEW.apartamento_numero);
      ELSE
        RETURN NEW;
      END IF;
    ELSE
      RETURN NEW;
    END IF;

  ELSIF TG_TABLE_NAME = 'backups_diarios' THEN
    IF NEW.origem <> 'MANUAL' THEN
      RETURN NEW;
    END IF;
    v_condo_id := NEW.condominium_id;
    v_acao := 'EXECUTOU_BACKUP_MANUAL';
    v_detalhes := format('Gerou backup manual do condomínio (ref. %s).', NEW.data_referencia);
  ELSE
    RETURN COALESCE(NEW, OLD);
  END IF;

  IF v_condo_nome IS NULL AND v_condo_id IS NOT NULL THEN
    SELECT nome INTO v_condo_nome FROM public.condominios WHERE id = v_condo_id LIMIT 1;
  END IF;

  INSERT INTO public.audit_logs (
    id, condominium_id, condominio_nome, acao, entidade,
    usuario_id, usuario_nome, usuario_role, detalhes, dados_resumo, timestamp
  ) VALUES (
    'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
    coalesce(v_condo_id, 'plataforma'),
    coalesce(v_condo_nome, v_condo_id),
    v_acao,
    v_entidade,
    coalesce(v_actor_id, 'sistema'),
    coalesce(v_actor_nome, 'Sistema'),
    v_actor_role,
    v_detalhes,
    v_resumo,
    v_now_ms
  );

  RETURN COALESCE(NEW, OLD);
EXCEPTION
  WHEN OTHERS THEN
    RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_audit_condominios ON public.condominios;
CREATE TRIGGER trg_audit_condominios
  AFTER INSERT OR UPDATE ON public.condominios
  FOR EACH ROW EXECUTE FUNCTION public.trg_registrar_audit_log();

DROP TRIGGER IF EXISTS trg_audit_blocos ON public.blocos;
CREATE TRIGGER trg_audit_blocos
  AFTER INSERT OR DELETE ON public.blocos
  FOR EACH ROW EXECUTE FUNCTION public.trg_registrar_audit_log();

DROP TRIGGER IF EXISTS trg_audit_apartamentos ON public.apartamentos;
CREATE TRIGGER trg_audit_apartamentos
  AFTER INSERT OR DELETE ON public.apartamentos
  FOR EACH ROW EXECUTE FUNCTION public.trg_registrar_audit_log();

DROP TRIGGER IF EXISTS trg_audit_usuarios ON public.usuarios;
CREATE TRIGGER trg_audit_usuarios
  AFTER INSERT OR UPDATE OR DELETE ON public.usuarios
  FOR EACH ROW EXECUTE FUNCTION public.trg_registrar_audit_log();

DROP TRIGGER IF EXISTS trg_audit_entregas ON public.entregas;
CREATE TRIGGER trg_audit_entregas
  AFTER INSERT OR UPDATE ON public.entregas
  FOR EACH ROW EXECUTE FUNCTION public.trg_registrar_audit_log();

DROP TRIGGER IF EXISTS trg_audit_backups ON public.backups_diarios;
CREATE TRIGGER trg_audit_backups
  AFTER INSERT OR UPDATE ON public.backups_diarios
  FOR EACH ROW EXECUTE FUNCTION public.trg_registrar_audit_log();

-- Visão geral global do Super Admin (todos os condomínios, síndicos, usuários, entregas e logs)
CREATE OR REPLACE FUNCTION public.super_admin_visao_geral(
  p_token TEXT,
  p_limit_logs INTEGER DEFAULT 250
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_condos JSONB;
  v_usuarios JSONB;
  v_entregas JSONB;
  v_logs JSONB;
  v_day_ms BIGINT := 86400000;
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);

  SELECT coalesce(jsonb_agg(row_json ORDER BY nome), '[]'::jsonb)
    INTO v_condos
    FROM (
      SELECT
        c.nome,
        jsonb_build_object(
          'id', c.id,
          'nome', c.nome,
          'endereco', c.endereco,
          'possuiBlocos', c.possui_blocos,
          'notifyMode', c.notify_mode,
          'criadoEm', c.criado_em,
          'logoUrl', coalesce(c.logo_url, ''),
          'codigoAcesso', c.codigo_acesso,
          'plano', c.plano,
          'ativo', c.ativo,
          'totalBlocos', (SELECT count(*) FROM public.blocos b WHERE b.condominium_id = c.id),
          'totalApartamentos', (SELECT count(*) FROM public.apartamentos a WHERE a.condominium_id = c.id),
          'totalMoradores', (SELECT count(*) FROM public.usuarios u WHERE u.condominium_id = c.id AND u.role = 'MORADOR'),
          'totalPorteiros', (SELECT count(*) FROM public.usuarios u WHERE u.condominium_id = c.id AND u.role = 'PORTEIRO'),
          'totalSindicos', (SELECT count(*) FROM public.usuarios u WHERE u.condominium_id = c.id AND u.role = 'ADMIN'),
          'sindicoNome', (SELECT u.nome FROM public.usuarios u WHERE u.condominium_id = c.id AND u.role = 'ADMIN' ORDER BY u.criado_em ASC NULLS LAST LIMIT 1),
          'sindicoEmail', (SELECT u.email FROM public.usuarios u WHERE u.condominium_id = c.id AND u.role = 'ADMIN' ORDER BY u.criado_em ASC NULLS LAST LIMIT 1),
          'sindicoTelefone', (SELECT u.telefone FROM public.usuarios u WHERE u.condominium_id = c.id AND u.role = 'ADMIN' ORDER BY u.criado_em ASC NULLS LAST LIMIT 1),
          'totalEntregas', (SELECT count(*) FROM public.entregas e WHERE e.condominium_id = c.id),
          'aguardandoRetirada', (SELECT count(*) FROM public.entregas e WHERE e.condominium_id = c.id AND e.status = 'AGUARDANDO_RETIRADA'),
          'paradasMais1Dia', (SELECT count(*) FROM public.entregas e WHERE e.condominium_id = c.id AND e.status = 'AGUARDANDO_RETIRADA' AND (v_now_ms - e.timestamp_chegada) >= v_day_ms),
          'ultimoBackupData', (SELECT bkp.data_referencia FROM public.backups_diarios bkp WHERE bkp.condominium_id = c.id ORDER BY bkp.atualizado_em DESC LIMIT 1),
          'ultimoBackupEm', (SELECT to_char(bkp.atualizado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI') FROM public.backups_diarios bkp WHERE bkp.condominium_id = c.id ORDER BY bkp.atualizado_em DESC LIMIT 1)
        ) AS row_json
      FROM public.condominios c
    ) sub;

  SELECT coalesce(jsonb_agg(to_jsonb(u) ORDER BY u.condominium_id, u.role, u.nome), '[]'::jsonb)
    INTO v_usuarios
    FROM public.usuarios u;

  SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.timestamp_chegada DESC), '[]'::jsonb)
    INTO v_entregas
    FROM (
      SELECT * FROM public.entregas ORDER BY timestamp_chegada DESC LIMIT 300
    ) e;

  SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.timestamp DESC), '[]'::jsonb)
    INTO v_logs
    FROM (
      SELECT * FROM public.audit_logs ORDER BY timestamp DESC LIMIT greatest(10, least(coalesce(p_limit_logs, 250), 1000))
    ) l;

  RETURN jsonb_build_object(
    'condominios', v_condos,
    'usuarios', v_usuarios,
    'entregas', v_entregas,
    'auditLogs', v_logs
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_visao_geral(TEXT, INTEGER) TO anon, authenticated;

-- Ações administrativas do Super Admin sobre condomínios (criar, editar plano/código, suspender/ativar, backup)
CREATE OR REPLACE FUNCTION public.super_admin_gerenciar_condominio(
  p_token TEXT,
  p_acao TEXT,
  p_condominium_id TEXT DEFAULT NULL,
  p_nome TEXT DEFAULT NULL,
  p_endereco TEXT DEFAULT NULL,
  p_codigo_acesso TEXT DEFAULT NULL,
  p_plano TEXT DEFAULT NULL,
  p_ativo BOOLEAN DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_acao TEXT := upper(trim(coalesce(p_acao, '')));
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
  v_today TEXT := to_char(current_date, 'YYYY-MM-DD');
  v_condo public.condominios%ROWTYPE;
  v_condo_id TEXT;
  v_codigo TEXT;
  v_plano TEXT;
  v_snap JSONB;
  v_data_ref TEXT;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);

  IF v_acao = 'CRIAR' THEN
    IF trim(coalesce(p_nome, '')) = '' THEN
      RAISE EXCEPTION 'Informe o nome do condomínio.';
    END IF;
    v_condo_id := 'condo_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 4);
    v_codigo := upper(regexp_replace(coalesce(nullif(trim(p_codigo_acesso), ''), p_nome, 'CONDO'), '[^A-Za-z0-9]', '', 'g'));
    v_codigo := substr(v_codigo, 1, 8);
    IF length(v_codigo) < 3 THEN v_codigo := 'CONDO'; END IF;
    IF EXISTS (SELECT 1 FROM public.condominios WHERE upper(codigo_acesso) = v_codigo) THEN
      v_codigo := substr(v_codigo, 1, 6) || (100 + floor(random() * 899)::int)::text;
    END IF;
    v_plano := CASE WHEN upper(coalesce(p_plano, '')) IN ('BASICO', 'PRO', 'ENTERPRISE') THEN upper(p_plano) ELSE 'PRO' END;

    INSERT INTO public.condominios (id, nome, endereco, possui_blocos, notify_mode, criado_em, logo_url, codigo_acesso, plano, ativo)
    VALUES (
      v_condo_id,
      trim(p_nome),
      coalesce(nullif(trim(p_endereco), ''), 'Portaria Digital & Gestão de Encomendas'),
      TRUE,
      'TODOS',
      v_today,
      '',
      v_codigo,
      v_plano,
      TRUE
    )
    RETURNING * INTO v_condo;

    INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
    VALUES (
      'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
      v_condo.id,
      v_condo.nome,
      'SUPER_ADMIN_CRIOU_CONDOMINIO',
      'CONDOMINIO',
      v_conta.id,
      v_conta.nome,
      'SUPER_ADMIN',
      format('Super Admin criou o condomínio "%s" (código %s, plano %s).', v_condo.nome, v_condo.codigo_acesso, v_condo.plano),
      v_now_ms
    );

    RETURN to_jsonb(v_condo);

  ELSIF v_acao = 'ATUALIZAR' THEN
    SELECT * INTO v_condo FROM public.condominios WHERE id = p_condominium_id LIMIT 1;
    IF v_condo.id IS NULL THEN
      RAISE EXCEPTION 'Condomínio não encontrado.';
    END IF;

    v_plano := CASE WHEN upper(coalesce(p_plano, '')) IN ('BASICO', 'PRO', 'ENTERPRISE') THEN upper(p_plano) ELSE v_condo.plano END;
    v_codigo := coalesce(nullif(upper(regexp_replace(coalesce(p_codigo_acesso, ''), '[^A-Za-z0-9]', '', 'g')), ''), v_condo.codigo_acesso);

    UPDATE public.condominios
       SET nome = coalesce(nullif(trim(p_nome), ''), nome),
           endereco = coalesce(nullif(trim(p_endereco), ''), endereco),
           codigo_acesso = v_codigo,
           plano = v_plano,
           ativo = coalesce(p_ativo, ativo)
     WHERE id = v_condo.id
     RETURNING * INTO v_condo;

    INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
    VALUES (
      'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
      v_condo.id,
      v_condo.nome,
      'SUPER_ADMIN_ATUALIZOU_CONDOMINIO',
      'CONDOMINIO',
      v_conta.id,
      v_conta.nome,
      'SUPER_ADMIN',
      format('Super Admin atualizou "%s" (plano: %s, ativo: %s, código: %s).', v_condo.nome, v_condo.plano, CASE WHEN v_condo.ativo THEN 'SIM' ELSE 'NÃO' END, coalesce(v_condo.codigo_acesso, '-')),
      v_now_ms
    );

    RETURN to_jsonb(v_condo);

  ELSIF v_acao = 'TOGGLE_ATIVO' THEN
    SELECT * INTO v_condo FROM public.condominios WHERE id = p_condominium_id LIMIT 1;
    IF v_condo.id IS NULL THEN
      RAISE EXCEPTION 'Condomínio não encontrado.';
    END IF;

    UPDATE public.condominios
       SET ativo = NOT v_condo.ativo
     WHERE id = v_condo.id
     RETURNING * INTO v_condo;

    INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
    VALUES (
      'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
      v_condo.id,
      v_condo.nome,
      CASE WHEN v_condo.ativo THEN 'SUPER_ADMIN_ATIVOU_CONDOMINIO' ELSE 'SUPER_ADMIN_SUSPENDEU_CONDOMINIO' END,
      'CONDOMINIO',
      v_conta.id,
      v_conta.nome,
      'SUPER_ADMIN',
      format('Super Admin %s o condomínio "%s".', CASE WHEN v_condo.ativo THEN 'ativou' ELSE 'suspendeu' END, v_condo.nome),
      v_now_ms
    );

    RETURN to_jsonb(v_condo);

  ELSIF v_acao = 'BACKUP' THEN
    SELECT * INTO v_condo FROM public.condominios WHERE id = p_condominium_id LIMIT 1;
    IF v_condo.id IS NULL THEN
      RAISE EXCEPTION 'Condomínio não encontrado.';
    END IF;

    v_data_ref := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM-DD');
    v_snap := public.gerar_snapshot_condominio(v_condo.id);

    INSERT INTO public.backups_diarios (
      id, condominium_id, data_referencia, criado_em, atualizado_em,
      origem, criado_por_id, criado_por_nome, resumo, dados, tamanho_bytes
    ) VALUES (
      'bkp_' || v_condo.id || '_' || replace(v_data_ref, '-', ''),
      v_condo.id, v_data_ref, now(), now(),
      'MANUAL', v_conta.id, v_conta.nome || ' (Super Admin)',
      v_snap->'resumo', v_snap->'dados', octet_length((v_snap->'dados')::text)
    )
    ON CONFLICT (condominium_id, data_referencia) DO UPDATE SET
      atualizado_em = now(),
      origem = 'MANUAL',
      criado_por_id = excluded.criado_por_id,
      criado_por_nome = excluded.criado_por_nome,
      resumo = excluded.resumo,
      dados = excluded.dados,
      tamanho_bytes = excluded.tamanho_bytes;

    INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
    VALUES (
      'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
      v_condo.id,
      v_condo.nome,
      'SUPER_ADMIN_EXECUTOU_BACKUP',
      'BACKUP',
      v_conta.id,
      v_conta.nome,
      'SUPER_ADMIN',
      format('Super Admin gerou backup manual para "%s".', v_condo.nome),
      v_now_ms
    );

    RETURN jsonb_build_object('ok', TRUE, 'data_referencia', v_data_ref);
  ELSE
    RAISE EXCEPTION 'Ação inválida: %', v_acao;
  END IF;
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_gerenciar_condominio(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, BOOLEAN) TO anon, authenticated;

-- Bloquear ou reativar qualquer usuário (inclusive síndicos) pelo Super Admin com revogação imediata de sessão
CREATE OR REPLACE FUNCTION public.super_admin_alterar_status_usuario(
  p_token TEXT,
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
  v_conta public.super_admin_contas%ROWTYPE;
  v_target public.usuarios%ROWTYPE;
  v_status_norm TEXT;
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
  v_now_br TEXT := to_char(now() AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI');
  v_condo_nome TEXT;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);
  v_status_norm := CASE WHEN upper(trim(coalesce(p_novo_status, ''))) = 'INATIVO' THEN 'INATIVO' ELSE 'ATIVO' END;

  SELECT * INTO v_target FROM public.usuarios WHERE id = p_usuario_id LIMIT 1;
  IF v_target.id IS NULL THEN
    RAISE EXCEPTION 'Usuário não encontrado.';
  END IF;

  IF v_status_norm = 'INATIVO' THEN
    UPDATE public.usuarios
       SET status = 'INATIVO',
           desligado_em = v_now_br,
           motivo_desligamento = coalesce(nullif(trim(p_motivo), ''), 'Bloqueado pelo Super Admin'),
           sessao_revogada_em = v_now_ms
     WHERE id = v_target.id
     RETURNING * INTO v_target;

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
     RETURNING * INTO v_target;
  END IF;

  SELECT nome INTO v_condo_nome FROM public.condominios WHERE id = v_target.condominium_id LIMIT 1;

  INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
  VALUES (
    'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
    v_target.condominium_id,
    coalesce(v_condo_nome, v_target.condominium_id),
    CASE WHEN v_status_norm = 'INATIVO' THEN 'SUPER_ADMIN_BLOQUEOU_USUARIO' ELSE 'SUPER_ADMIN_ATIVOU_USUARIO' END,
    'USUARIO',
    v_conta.id,
    v_conta.nome,
    'SUPER_ADMIN',
    format('Super Admin %s %s (%s).', CASE WHEN v_status_norm = 'INATIVO' THEN 'bloqueou' ELSE 'liberou' END, v_target.nome, v_target.role),
    v_now_ms
  );

  RETURN to_jsonb(v_target);
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_alterar_status_usuario(TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================================
-- CONFIGURAÇÕES GLOBAIS DA PLATAFORMA & SEGURANÇA EXTRA DO SUPER ADMIN
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.platform_configuracoes (
  id TEXT PRIMARY KEY DEFAULT 'global',
  nome_plataforma TEXT NOT NULL DEFAULT 'Entrega Fácil Condomínio',
  suporte_email TEXT NOT NULL DEFAULT '',
  suporte_whatsapp TEXT NOT NULL DEFAULT '',
  permitir_auto_cadastro_sindico BOOLEAN NOT NULL DEFAULT TRUE,
  plano_padrao_novos_condos TEXT NOT NULL DEFAULT 'PRO',
  horas_aviso_encomenda_parada INTEGER NOT NULL DEFAULT 24,
  dias_retencao_auditoria INTEGER NOT NULL DEFAULT 180,
  backup_automatico_global BOOLEAN NOT NULL DEFAULT TRUE,
  aviso_global_ativo BOOLEAN NOT NULL DEFAULT FALSE,
  aviso_global_mensagem TEXT NOT NULL DEFAULT '',
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.platform_configuracoes ENABLE ROW LEVEL SECURITY;

INSERT INTO public.platform_configuracoes (id)
VALUES ('global')
ON CONFLICT (id) DO NOTHING;

-- Leitura pública segura apenas de parâmetros operacionais não sensíveis
CREATE OR REPLACE FUNCTION public.obter_configuracoes_publicas_plataforma()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object(
    'nomePlataforma', c.nome_plataforma,
    'suporteEmail', c.suporte_email,
    'suporteWhatsapp', c.suporte_whatsapp,
    'permitirAutoCadastroSindico', c.permitir_auto_cadastro_sindico,
    'planoPadraoNovosCondos', c.plano_padrao_novos_condos,
    'horasAvisoEncomendaParada', c.horas_aviso_encomenda_parada,
    'diasRetencaoAuditoria', c.dias_retencao_auditoria,
    'backupAutomaticoGlobal', c.backup_automatico_global,
    'avisoGlobalAtivo', c.aviso_global_ativo,
    'avisoGlobalMensagem', c.aviso_global_mensagem,
    'atualizadoEm', to_char(c.atualizado_em AT TIME ZONE 'America/Sao_Paulo', 'DD/MM/YYYY HH24:MI')
  )
  FROM public.platform_configuracoes c
  WHERE c.id = 'global'
  LIMIT 1;
$$;

GRANT EXECUTE ON FUNCTION public.obter_configuracoes_publicas_plataforma() TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.super_admin_obter_configuracoes(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);
  RETURN public.obter_configuracoes_publicas_plataforma();
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_obter_configuracoes(TEXT) TO anon, authenticated;

CREATE OR REPLACE FUNCTION public.super_admin_salvar_configuracoes(
  p_token TEXT,
  p_config JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
  v_plano TEXT;
  v_horas INTEGER;
  v_dias INTEGER;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);

  v_plano := upper(coalesce(p_config->>'planoPadraoNovosCondos', 'PRO'));
  IF v_plano NOT IN ('BASICO', 'PRO', 'ENTERPRISE') THEN
    v_plano := 'PRO';
  END IF;

  v_horas := greatest(1, least(coalesce((p_config->>'horasAvisoEncomendaParada')::integer, 24), 720));
  v_dias := greatest(7, least(coalesce((p_config->>'diasRetencaoAuditoria')::integer, 180), 3650));

  INSERT INTO public.platform_configuracoes (id) VALUES ('global') ON CONFLICT (id) DO NOTHING;

  UPDATE public.platform_configuracoes
     SET nome_plataforma = coalesce(nullif(trim(p_config->>'nomePlataforma'), ''), nome_plataforma),
         suporte_email = coalesce(trim(p_config->>'suporteEmail'), suporte_email),
         suporte_whatsapp = coalesce(trim(p_config->>'suporteWhatsapp'), suporte_whatsapp),
         permitir_auto_cadastro_sindico = coalesce((p_config->>'permitirAutoCadastroSindico')::boolean, permitir_auto_cadastro_sindico),
         plano_padrao_novos_condos = v_plano,
         horas_aviso_encomenda_parada = v_horas,
         dias_retencao_auditoria = v_dias,
         backup_automatico_global = coalesce((p_config->>'backupAutomaticoGlobal')::boolean, backup_automatico_global),
         aviso_global_ativo = coalesce((p_config->>'avisoGlobalAtivo')::boolean, aviso_global_ativo),
         aviso_global_mensagem = coalesce(trim(p_config->>'avisoGlobalMensagem'), aviso_global_mensagem),
         atualizado_em = now()
   WHERE id = 'global';

  INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
  VALUES (
    'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
    'plataforma', 'Plataforma Global', 'SUPER_ADMIN_ATUALIZOU_CONFIGURACOES', 'CONFIGURACAO',
    v_conta.id, v_conta.nome, 'SUPER_ADMIN',
    format('Super Admin atualizou configurações globais (aviso parada: %sh, auto-cadastro síndico: %s, aviso global: %s).',
      v_horas,
      CASE WHEN coalesce((p_config->>'permitirAutoCadastroSindico')::boolean, TRUE) THEN 'SIM' ELSE 'NÃO' END,
      CASE WHEN coalesce((p_config->>'avisoGlobalAtivo')::boolean, FALSE) THEN 'ATIVO' ELSE 'INATIVO' END
    ),
    v_now_ms
  );

  RETURN public.obter_configuracoes_publicas_plataforma();
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_salvar_configuracoes(TEXT, JSONB) TO anon, authenticated;

-- Encerrar todas as outras sessões ativas do Super Admin mantendo apenas a sessão atual
CREATE OR REPLACE FUNCTION public.super_admin_encerrar_outras_sessoes(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_removidas INTEGER := 0;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);

  DELETE FROM public.super_admin_sessoes
   WHERE super_admin_id = v_conta.id
     AND token <> trim(p_token);
  GET DIAGNOSTICS v_removidas = ROW_COUNT;

  RETURN jsonb_build_object('ok', TRUE, 'sessoesEncerradas', v_removidas);
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_encerrar_outras_sessoes(TEXT) TO anon, authenticated;

-- Executar backup diário imediato para TODOS os condomínios da plataforma
CREATE OR REPLACE FUNCTION public.super_admin_executar_backup_global(p_token TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_condos INTEGER := 0;
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);
  v_condos := public.executar_backup_diario_todos();

  INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
  VALUES (
    'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
    'plataforma', 'Plataforma Global', 'SUPER_ADMIN_EXECUTOU_BACKUP_GLOBAL', 'BACKUP',
    v_conta.id, v_conta.nome, 'SUPER_ADMIN',
    format('Super Admin executou backup global imediato em %s condomínio(s).', v_condos),
    v_now_ms
  );

  RETURN jsonb_build_object('ok', TRUE, 'condominiosProcessados', v_condos);
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_executar_backup_global(TEXT) TO anon, authenticated;

-- Limpar logs de auditoria mais antigos que N dias
CREATE OR REPLACE FUNCTION public.super_admin_limpar_logs_antigos(
  p_token TEXT,
  p_dias INTEGER DEFAULT 180
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_conta public.super_admin_contas%ROWTYPE;
  v_dias_norm INTEGER := greatest(7, least(coalesce(p_dias, 180), 3650));
  v_now_ms BIGINT := floor(extract(epoch FROM clock_timestamp()) * 1000);
  v_cutoff_ms BIGINT;
  v_removidos INTEGER := 0;
BEGIN
  v_conta := public._validar_sessao_super_admin(p_token);
  v_cutoff_ms := v_now_ms - (v_dias_norm::bigint * 86400000);

  DELETE FROM public.audit_logs WHERE timestamp < v_cutoff_ms;
  GET DIAGNOSTICS v_removidos = ROW_COUNT;

  INSERT INTO public.audit_logs (id, condominium_id, condominio_nome, acao, entidade, usuario_id, usuario_nome, usuario_role, detalhes, timestamp)
  VALUES (
    'aud_' || v_now_ms::text || '_' || substr(md5(random()::text), 1, 6),
    'plataforma', 'Plataforma Global', 'SUPER_ADMIN_LIMPOU_AUDITORIA', 'CONFIGURACAO',
    v_conta.id, v_conta.nome, 'SUPER_ADMIN',
    format('Super Admin removeu %s registro(s) de auditoria anteriores a %s dias.', v_removidos, v_dias_norm),
    v_now_ms
  );

  RETURN jsonb_build_object('ok', TRUE, 'registrosRemovidos', v_removidos);
END;
$$;

GRANT EXECUTE ON FUNCTION public.super_admin_limpar_logs_antigos(TEXT, INTEGER) TO anon, authenticated;
