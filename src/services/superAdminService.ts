import {
  AuditLog,
  Condominio,
  Entrega,
  PlatformSettings,
  SuperAdminCondoSummary,
  SuperAdminOverviewData,
  SuperAdminUser,
  User,
} from '../types';
import { isSupabaseConfigured, mapEntregaFromDb, mapUsuarioFromDb, supabase } from './supabase';

const STORAGE_KEY_SUPER_ADMIN_SESSION = 'entrega_facil_super_admin_session';
const STORAGE_KEY_LOCAL_SUPER_ADMIN = 'entrega_facil_local_super_admin';
const STORAGE_KEY_LOCAL_AUDIT_LOGS = 'entrega_facil_audit_logs';
const STORAGE_KEY_PLATFORM_SETTINGS = 'entrega_facil_platform_settings';

export const DEFAULT_PLATFORM_SETTINGS: PlatformSettings = {
  nomePlataforma: 'Entrega Fácil Condomínio',
  suporteEmail: '',
  suporteWhatsapp: '',
  permitirAutoCadastroSindico: true,
  planoPadraoNovosCondos: 'PRO',
  horasAvisoEncomendaParada: 24,
  diasRetencaoAuditoria: 180,
  backupAutomaticoGlobal: true,
  avisoGlobalAtivo: false,
  avisoGlobalMensagem: '',
};

interface StoredSuperAdminSession {
  token: string;
  superAdmin: SuperAdminUser;
}

interface LocalSuperAdminCred {
  id: string;
  usuario: string;
  nome: string;
  email?: string;
  passwordHash: string;
  ultimoAcesso?: string;
}

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(text);
    const hashBuf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

export function getSavedSuperAdminSession(): StoredSuperAdminSession | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_SUPER_ADMIN_SESSION);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSuperAdminSession;
    if (!parsed?.token || !parsed?.superAdmin?.usuario) return null;
    return parsed;
  } catch {
    return null;
  }
}

function saveSuperAdminSession(session: StoredSuperAdminSession | null): void {
  try {
    if (!session) {
      localStorage.removeItem(STORAGE_KEY_SUPER_ADMIN_SESSION);
    } else {
      localStorage.setItem(STORAGE_KEY_SUPER_ADMIN_SESSION, JSON.stringify(session));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function recordLocalAuditLog(entry: {
  condominiumId: string;
  condominioNome?: string;
  acao: string;
  entidade?: string;
  usuarioId?: string;
  usuarioNome?: string;
  usuarioRole?: string;
  detalhes: string;
  dadosResumo?: Record<string, unknown> | null;
}): void {
  try {
    let actorId = entry.usuarioId || 'sistema';
    let actorNome = entry.usuarioNome || 'Sistema';
    let actorRole = entry.usuarioRole || 'ADMIN';
    const rawCurrentUser = localStorage.getItem('entrega_facil_current_user');
    if (rawCurrentUser && !entry.usuarioId) {
      const parsedUser = JSON.parse(rawCurrentUser) as User;
      actorId = parsedUser.id;
      actorNome = parsedUser.nome;
      actorRole = parsedUser.role;
    }

    let condoNome = entry.condominioNome;
    if (!condoNome) {
      const rawCondos = localStorage.getItem('entrega_facil_condominios_list');
      if (rawCondos) {
        const list = JSON.parse(rawCondos) as Condominio[];
        condoNome = list.find((c) => c.id === entry.condominiumId)?.nome;
      }
    }

    const log: AuditLog = {
      id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      condominiumId: entry.condominiumId,
      condominioNome: condoNome || entry.condominiumId,
      acao: entry.acao,
      entidade: entry.entidade,
      usuarioId: actorId,
      usuarioNome: actorNome,
      usuarioRole: actorRole,
      detalhes: entry.detalhes,
      dadosResumo: entry.dadosResumo || null,
      timestamp: Date.now(),
    };

    const raw = localStorage.getItem(STORAGE_KEY_LOCAL_AUDIT_LOGS);
    const current = raw ? (JSON.parse(raw) as AuditLog[]) : [];
    const next = [log, ...current].slice(0, 500);
    localStorage.setItem(STORAGE_KEY_LOCAL_AUDIT_LOGS, JSON.stringify(next));
  } catch {
    // Auditoria local nunca bloqueia operação principal
  }
}

export async function checkSuperAdminSetupStatus(): Promise<{
  configured: boolean;
  mode: 'SUPABASE' | 'LOCAL';
}> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('super_admin_status_configuracao');
      if (!error && data) {
        return {
          configured: Boolean(data.possuiSuperAdmin),
          mode: 'SUPABASE',
        };
      }
    } catch {
      // ignore
    }
    return { configured: false, mode: 'SUPABASE' };
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY_LOCAL_SUPER_ADMIN);
    return { configured: Boolean(raw), mode: 'LOCAL' };
  } catch {
    return { configured: false, mode: 'LOCAL' };
  }
}

/**
 * Usado apenas em ambiente offline/demonstração local (quando Supabase não está configurado).
 */
export async function setupLocalSandboxSuperAdmin(params: {
  usuario: string;
  senha: string;
  nome?: string;
}): Promise<SuperAdminUser> {
  if (isSupabaseConfigured() && supabase) {
    throw new Error('Em produção com Supabase, configure o Super Admin via SQL Editor.');
  }
  const usuario = params.usuario.trim().toLowerCase();
  if (usuario.length < 3) throw new Error('Informe um usuário com pelo menos 3 caracteres.');
  if (params.senha.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.');

  const hash = await sha256Hex(`${usuario}:${params.senha}`);
  const nowBr = new Date().toLocaleString('pt-BR');
  const cred: LocalSuperAdminCred = {
    id: `super_local_${Date.now()}`,
    usuario,
    nome: params.nome?.trim() || 'Super Administrador',
    passwordHash: hash,
    ultimoAcesso: nowBr,
  };
  localStorage.setItem(STORAGE_KEY_LOCAL_SUPER_ADMIN, JSON.stringify(cred));
  const profile: SuperAdminUser = {
    id: cred.id,
    usuario: cred.usuario,
    nome: cred.nome,
    ultimoAcesso: nowBr,
  };
  saveSuperAdminSession({ token: `local_${hash}`, superAdmin: profile });
  return profile;
}

export async function loginSuperAdmin(
  usuario: string,
  senha: string
): Promise<SuperAdminUser> {
  const usuarioLimpo = usuario.trim().toLowerCase();
  if (!usuarioLimpo || !senha) {
    throw new Error('Informe o usuário e a senha do Super Admin.');
  }

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_login', {
      p_usuario: usuarioLimpo,
      p_senha: senha,
    });
    if (error || !data?.token || !data?.superAdmin) {
      throw new Error(error?.message || 'Usuário ou senha do Super Admin incorretos.');
    }
    const superAdmin = data.superAdmin as SuperAdminUser;
    saveSuperAdminSession({ token: String(data.token), superAdmin });
    return superAdmin;
  }

  // Fallback local/sandbox
  const raw = localStorage.getItem(STORAGE_KEY_LOCAL_SUPER_ADMIN);
  if (!raw) {
    throw new Error('Nenhuma conta Super Admin local configurada ainda neste dispositivo.');
  }
  const cred = JSON.parse(raw) as LocalSuperAdminCred;
  const candidateHash = await sha256Hex(`${usuarioLimpo}:${senha}`);
  if (cred.usuario !== usuarioLimpo || cred.passwordHash !== candidateHash) {
    throw new Error('Usuário ou senha do Super Admin incorretos.');
  }
  const nowBr = new Date().toLocaleString('pt-BR');
  cred.ultimoAcesso = nowBr;
  localStorage.setItem(STORAGE_KEY_LOCAL_SUPER_ADMIN, JSON.stringify(cred));
  const profile: SuperAdminUser = {
    id: cred.id,
    usuario: cred.usuario,
    nome: cred.nome,
    email: cred.email,
    ultimoAcesso: nowBr,
  };
  saveSuperAdminSession({ token: `local_${candidateHash}`, superAdmin: profile });
  return profile;
}

export async function restoreSuperAdminSession(): Promise<SuperAdminUser | null> {
  const saved = getSavedSuperAdminSession();
  if (!saved) return null;

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('super_admin_validar_sessao', {
        p_token: saved.token,
      });
      if (!error && data?.valid && data?.superAdmin) {
        const superAdmin = data.superAdmin as SuperAdminUser;
        saveSuperAdminSession({ token: saved.token, superAdmin });
        return superAdmin;
      }
      saveSuperAdminSession(null);
      return null;
    } catch {
      return null;
    }
  }

  return saved.superAdmin;
}

export async function logoutSuperAdmin(): Promise<void> {
  const saved = getSavedSuperAdminSession();
  if (saved?.token && isSupabaseConfigured() && supabase) {
    try {
      await supabase.rpc('super_admin_logout', { p_token: saved.token });
    } catch {
      // ignore
    }
  }
  saveSuperAdminSession(null);
}

export async function changeSuperAdminCredentials(params: {
  senhaAtual: string;
  novoUsuario?: string;
  novaSenha?: string;
  novoNome?: string;
  novoEmail?: string;
}): Promise<SuperAdminUser> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) {
    throw new Error('Sessão Super Admin expirada. Entre novamente.');
  }

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_alterar_credenciais', {
      p_token: saved.token,
      p_senha_atual: params.senhaAtual,
      p_novo_usuario: params.novoUsuario?.trim() || null,
      p_nova_senha: params.novaSenha || null,
      p_novo_nome: params.novoNome?.trim() || null,
      p_novo_email: params.novoEmail !== undefined ? params.novoEmail.trim() : null,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Não foi possível atualizar as credenciais.');
    }
    const updated: SuperAdminUser = {
      id: data.id,
      usuario: data.usuario,
      nome: data.nome,
      email: data.email,
      ultimoAcesso: saved.superAdmin.ultimoAcesso,
    };
    saveSuperAdminSession({ token: saved.token, superAdmin: updated });
    return updated;
  }

  const raw = localStorage.getItem(STORAGE_KEY_LOCAL_SUPER_ADMIN);
  if (!raw) throw new Error('Conta local não encontrada.');
  const cred = JSON.parse(raw) as LocalSuperAdminCred;
  const currentHash = await sha256Hex(`${cred.usuario}:${params.senhaAtual}`);
  if (cred.passwordHash !== currentHash) {
    throw new Error('A senha atual informada está incorreta.');
  }
  const nextUser = params.novoUsuario?.trim().toLowerCase() || cred.usuario;
  if (nextUser.length < 3) throw new Error('O usuário deve ter pelo menos 3 caracteres.');
  const nextPass = params.novaSenha || params.senhaAtual;
  if (nextPass.length < 6) throw new Error('A nova senha deve ter pelo menos 6 caracteres.');

  cred.usuario = nextUser;
  cred.nome = params.novoNome?.trim() || cred.nome;
  if (params.novoEmail !== undefined) {
    cred.email = params.novoEmail.trim() || undefined;
  }
  cred.passwordHash = await sha256Hex(`${nextUser}:${nextPass}`);
  localStorage.setItem(STORAGE_KEY_LOCAL_SUPER_ADMIN, JSON.stringify(cred));

  const updated: SuperAdminUser = {
    id: cred.id,
    usuario: cred.usuario,
    nome: cred.nome,
    email: cred.email,
    ultimoAcesso: cred.ultimoAcesso,
  };
  saveSuperAdminSession({ token: `local_${cred.passwordHash}`, superAdmin: updated });
  return updated;
}

export async function revokeOtherSuperAdminSessions(): Promise<number> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) {
    throw new Error('Sessão Super Admin expirada.');
  }

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_encerrar_outras_sessoes', {
      p_token: saved.token,
    });
    if (error) {
      throw new Error(error.message || 'Não foi possível encerrar as outras sessões.');
    }
    return Number(data?.sessoesEncerradas || 0);
  }

  return 0;
}

export function getCachedPlatformSettings(): PlatformSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PLATFORM_SETTINGS);
    if (!raw) return DEFAULT_PLATFORM_SETTINGS;
    return { ...DEFAULT_PLATFORM_SETTINGS, ...(JSON.parse(raw) as Partial<PlatformSettings>) };
  } catch {
    return DEFAULT_PLATFORM_SETTINGS;
  }
}

function cachePlatformSettings(settings: PlatformSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY_PLATFORM_SETTINGS, JSON.stringify(settings));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('platform-settings-updated', { detail: settings }));
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchPublicPlatformSettings(): Promise<PlatformSettings> {
  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('obter_configuracoes_publicas_plataforma');
      if (!error && data) {
        const merged: PlatformSettings = { ...DEFAULT_PLATFORM_SETTINGS, ...(data as Partial<PlatformSettings>) };
        cachePlatformSettings(merged);
        return merged;
      }
    } catch {
      // fallback para cache local se SQL ainda não foi aplicado
    }
  }
  return getCachedPlatformSettings();
}

export async function fetchPlatformSettings(): Promise<PlatformSettings> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) throw new Error('Sessão Super Admin expirada.');

  if (isSupabaseConfigured() && supabase) {
    try {
      const { data, error } = await supabase.rpc('super_admin_obter_configuracoes', {
        p_token: saved.token,
      });
      if (!error && data) {
        const merged: PlatformSettings = { ...DEFAULT_PLATFORM_SETTINGS, ...(data as Partial<PlatformSettings>) };
        cachePlatformSettings(merged);
        return merged;
      }
    } catch {
      // fallback local caso SQL das configurações ainda não tenha sido aplicado
    }
  }
  return getCachedPlatformSettings();
}

export async function savePlatformSettings(settings: PlatformSettings): Promise<PlatformSettings> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) throw new Error('Sessão Super Admin expirada.');

  const sanitized: PlatformSettings = {
    ...DEFAULT_PLATFORM_SETTINGS,
    ...settings,
    nomePlataforma: settings.nomePlataforma.trim() || DEFAULT_PLATFORM_SETTINGS.nomePlataforma,
    suporteEmail: settings.suporteEmail.trim(),
    suporteWhatsapp: settings.suporteWhatsapp.trim(),
    horasAvisoEncomendaParada: Math.max(1, Math.min(720, Number(settings.horasAvisoEncomendaParada) || 24)),
    diasRetencaoAuditoria: Math.max(7, Math.min(3650, Number(settings.diasRetencaoAuditoria) || 180)),
    avisoGlobalMensagem: settings.avisoGlobalMensagem.trim(),
  };

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_salvar_configuracoes', {
      p_token: saved.token,
      p_config: sanitized,
    });
    if (error) {
      throw new Error(error.message || 'Erro ao salvar configurações globais no Supabase.');
    }
    const merged: PlatformSettings = { ...sanitized, ...((data as Partial<PlatformSettings>) || {}) };
    cachePlatformSettings(merged);
    return merged;
  }

  sanitized.atualizadoEm = new Date().toLocaleString('pt-BR');
  cachePlatformSettings(sanitized);
  recordLocalAuditLog({
    condominiumId: 'plataforma',
    condominioNome: 'Plataforma Global',
    acao: 'SUPER_ADMIN_ATUALIZOU_CONFIGURACOES',
    entidade: 'CONFIGURACAO',
    usuarioId: saved.superAdmin.id,
    usuarioNome: saved.superAdmin.nome,
    usuarioRole: 'SUPER_ADMIN',
    detalhes: `Super Admin atualizou configurações globais (aviso parada: ${sanitized.horasAvisoEncomendaParada}h, auto-cadastro síndico: ${sanitized.permitirAutoCadastroSindico ? 'SIM' : 'NÃO'}).`,
  });
  return sanitized;
}

export async function runGlobalBackupAllCondos(): Promise<number> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) throw new Error('Sessão Super Admin expirada.');

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_executar_backup_global', {
      p_token: saved.token,
    });
    if (error) {
      throw new Error(error.message || 'Não foi possível gerar o backup global.');
    }
    return Number(data?.condominiosProcessados || 0);
  }

  const rawCondos = localStorage.getItem('entrega_facil_condominios_list');
  const list: Condominio[] = rawCondos ? JSON.parse(rawCondos) : [];
  recordLocalAuditLog({
    condominiumId: 'plataforma',
    condominioNome: 'Plataforma Global',
    acao: 'SUPER_ADMIN_EXECUTOU_BACKUP_GLOBAL',
    entidade: 'BACKUP',
    usuarioId: saved.superAdmin.id,
    usuarioNome: saved.superAdmin.nome,
    usuarioRole: 'SUPER_ADMIN',
    detalhes: `Super Admin executou backup global imediato em ${list.length || 1} condomínio(s).`,
  });
  return list.length || 1;
}

export async function purgeOldAuditLogs(dias: number): Promise<number> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) throw new Error('Sessão Super Admin expirada.');

  const diasNorm = Math.max(7, Math.min(3650, Number(dias) || 180));

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_limpar_logs_antigos', {
      p_token: saved.token,
      p_dias: diasNorm,
    });
    if (error) {
      throw new Error(error.message || 'Não foi possível limpar os registros antigos.');
    }
    return Number(data?.registrosRemovidos || 0);
  }

  const cutoff = Date.now() - diasNorm * 86400000;
  const raw = localStorage.getItem(STORAGE_KEY_LOCAL_AUDIT_LOGS);
  const current: AuditLog[] = raw ? JSON.parse(raw) : [];
  const kept = current.filter((l) => l.timestamp >= cutoff);
  const removed = current.length - kept.length;
  localStorage.setItem(STORAGE_KEY_LOCAL_AUDIT_LOGS, JSON.stringify(kept));
  recordLocalAuditLog({
    condominiumId: 'plataforma',
    condominioNome: 'Plataforma Global',
    acao: 'SUPER_ADMIN_LIMPOU_AUDITORIA',
    entidade: 'CONFIGURACAO',
    usuarioId: saved.superAdmin.id,
    usuarioNome: saved.superAdmin.nome,
    usuarioRole: 'SUPER_ADMIN',
    detalhes: `Super Admin removeu ${removed} registro(s) de auditoria anteriores a ${diasNorm} dias.`,
  });
  return removed;
}

function mapAuditLogFromDb(row: Record<string, any>): AuditLog {
  return {
    id: row.id,
    condominiumId: row.condominium_id,
    condominioNome: row.condominio_nome || undefined,
    acao: row.acao,
    entidade: row.entidade || undefined,
    usuarioId: row.usuario_id,
    usuarioNome: row.usuario_nome,
    usuarioRole: row.usuario_role || undefined,
    detalhes: row.detalhes,
    dadosResumo: row.dados_resumo || null,
    timestamp: Number(row.timestamp),
  };
}

export async function fetchSuperAdminOverview(): Promise<SuperAdminOverviewData> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) {
    throw new Error('Sessão Super Admin expirada. Faça login novamente.');
  }

  if (isSupabaseConfigured() && supabase) {
    const { data, error } = await supabase.rpc('super_admin_visao_geral', {
      p_token: saved.token,
      p_limit_logs: 300,
    });
    if (error || !data) {
      throw new Error(error?.message || 'Não foi possível carregar os dados globais da plataforma.');
    }
    const condominios: SuperAdminCondoSummary[] = Array.isArray(data.condominios)
      ? data.condominios
      : [];
    const usuarios: User[] = Array.isArray(data.usuarios)
      ? data.usuarios.map(mapUsuarioFromDb)
      : [];
    const entregas: Entrega[] = Array.isArray(data.entregas)
      ? data.entregas.map(mapEntregaFromDb)
      : [];
    const auditLogs: AuditLog[] = Array.isArray(data.auditLogs)
      ? data.auditLogs.map(mapAuditLogFromDb)
      : [];

    return { condominios, usuarios, entregas, auditLogs };
  }

  // Fallback local/offline
  const parseArr = <T,>(k: string): T[] => {
    try {
      const r = localStorage.getItem(k);
      return r ? (JSON.parse(r) as T[]) : [];
    } catch {
      return [];
    }
  };

  const condos = parseArr<Condominio>('entrega_facil_condominios_list');
  const usuarios = parseArr<User>('entrega_facil_usuarios');
  const entregas = parseArr<Entrega>('entrega_facil_entregas');
  const blocos = parseArr<{ id: string; condominiumId: string }>('entrega_facil_blocos');
  const aptos = parseArr<{ id: string; condominiumId: string }>('entrega_facil_apartamentos');
  const auditLogs = parseArr<AuditLog>(STORAGE_KEY_LOCAL_AUDIT_LOGS);
  const nowMs = Date.now();

  const summaries: SuperAdminCondoSummary[] = condos.map((c) => {
    const uCondo = usuarios.filter((u) => u.condominiumId === c.id);
    const eCondo = entregas.filter((e) => e.condominiumId === c.id);
    const sindico = uCondo.find((u) => u.role === 'ADMIN');
    return {
      ...c,
      totalBlocos: blocos.filter((b) => b.condominiumId === c.id).length,
      totalApartamentos: aptos.filter((a) => a.condominiumId === c.id).length,
      totalMoradores: uCondo.filter((u) => u.role === 'MORADOR').length,
      totalPorteiros: uCondo.filter((u) => u.role === 'PORTEIRO').length,
      totalSindicos: uCondo.filter((u) => u.role === 'ADMIN').length,
      sindicoNome: sindico?.nome,
      sindicoEmail: sindico?.email,
      sindicoTelefone: sindico?.telefone,
      totalEntregas: eCondo.length,
      aguardandoRetirada: eCondo.filter((e) => e.status === 'AGUARDANDO_RETIRADA').length,
      paradasMais1Dia: eCondo.filter(
        (e) => e.status === 'AGUARDANDO_RETIRADA' && nowMs - e.timestampChegada >= 86400000
      ).length,
    };
  });

  return {
    condominios: summaries,
    usuarios,
    entregas,
    auditLogs,
  };
}

export async function superAdminGerenciarCondominio(params: {
  acao: 'CRIAR' | 'ATUALIZAR' | 'TOGGLE_ATIVO' | 'BACKUP';
  condominiumId?: string;
  nome?: string;
  endereco?: string;
  codigoAcesso?: string;
  plano?: 'BASICO' | 'PRO' | 'ENTERPRISE';
  ativo?: boolean;
}): Promise<void> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) throw new Error('Sessão Super Admin expirada.');

  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.rpc('super_admin_gerenciar_condominio', {
      p_token: saved.token,
      p_acao: params.acao,
      p_condominium_id: params.condominiumId || null,
      p_nome: params.nome || null,
      p_endereco: params.endereco || null,
      p_codigo_acesso: params.codigoAcesso || null,
      p_plano: params.plano || null,
      p_ativo: params.ativo !== undefined ? params.ativo : null,
    });
    if (error) {
      throw new Error(error.message || 'Erro ao executar ação no condomínio.');
    }
    return;
  }

  // Fallback local
  const raw = localStorage.getItem('entrega_facil_condominios_list');
  const list: Condominio[] = raw ? JSON.parse(raw) : [];
  if (params.acao === 'CRIAR') {
    const id = `condo_${Date.now()}`;
    const created: Condominio = {
      id,
      nome: params.nome?.trim() || 'Novo Condomínio',
      endereco: params.endereco?.trim() || 'Portaria Digital',
      possuiBlocos: true,
      notifyMode: 'TODOS',
      criadoEm: new Date().toISOString().slice(0, 10),
      codigoAcesso: (params.codigoAcesso || params.nome || 'CONDO').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8),
      plano: params.plano || 'PRO',
      ativo: true,
    };
    list.push(created);
    localStorage.setItem('entrega_facil_condominios_list', JSON.stringify(list));
    recordLocalAuditLog({
      condominiumId: id,
      condominioNome: created.nome,
      acao: 'SUPER_ADMIN_CRIOU_CONDOMINIO',
      entidade: 'CONDOMINIO',
      usuarioId: saved.superAdmin.id,
      usuarioNome: saved.superAdmin.nome,
      usuarioRole: 'SUPER_ADMIN',
      detalhes: `Super Admin criou o condomínio "${created.nome}" (plano ${created.plano}).`,
    });
  } else if (params.condominiumId) {
    const idx = list.findIndex((c) => c.id === params.condominiumId);
    if (idx >= 0) {
      if (params.acao === 'TOGGLE_ATIVO') {
        list[idx].ativo = list[idx].ativo === false;
      } else if (params.acao === 'ATUALIZAR') {
        if (params.nome) list[idx].nome = params.nome;
        if (params.endereco) list[idx].endereco = params.endereco;
        if (params.codigoAcesso) list[idx].codigoAcesso = params.codigoAcesso.toUpperCase();
        if (params.plano) list[idx].plano = params.plano;
        if (params.ativo !== undefined) list[idx].ativo = params.ativo;
      }
      localStorage.setItem('entrega_facil_condominios_list', JSON.stringify(list));
      recordLocalAuditLog({
        condominiumId: list[idx].id,
        condominioNome: list[idx].nome,
        acao: params.acao === 'TOGGLE_ATIVO' ? 'SUPER_ADMIN_STATUS_CONDO' : 'SUPER_ADMIN_ATUALIZOU_CONDOMINIO',
        entidade: 'CONDOMINIO',
        usuarioId: saved.superAdmin.id,
        usuarioNome: saved.superAdmin.nome,
        usuarioRole: 'SUPER_ADMIN',
        detalhes: `Super Admin atualizou o condomínio "${list[idx].nome}".`,
      });
    }
  }
}

export async function superAdminAlterarStatusUsuario(params: {
  usuarioId: string;
  novoStatus: 'ATIVO' | 'INATIVO';
  motivo?: string;
}): Promise<void> {
  const saved = getSavedSuperAdminSession();
  if (!saved?.token) throw new Error('Sessão Super Admin expirada.');

  if (isSupabaseConfigured() && supabase) {
    const { error } = await supabase.rpc('super_admin_alterar_status_usuario', {
      p_token: saved.token,
      p_usuario_id: params.usuarioId,
      p_novo_status: params.novoStatus,
      p_motivo: params.motivo || null,
    });
    if (error) {
      throw new Error(error.message || 'Não foi possível alterar o status do usuário.');
    }
    return;
  }

  const raw = localStorage.getItem('entrega_facil_usuarios');
  const users: User[] = raw ? JSON.parse(raw) : [];
  const idx = users.findIndex((u) => u.id === params.usuarioId);
  if (idx >= 0) {
    users[idx].status = params.novoStatus;
    if (params.novoStatus === 'INATIVO') {
      users[idx].desligadoEm = new Date().toLocaleString('pt-BR');
      users[idx].motivoDesligamento = params.motivo || 'Bloqueado pelo Super Admin';
    } else {
      users[idx].desligadoEm = undefined;
      users[idx].motivoDesligamento = undefined;
    }
    localStorage.setItem('entrega_facil_usuarios', JSON.stringify(users));
    recordLocalAuditLog({
      condominiumId: users[idx].condominiumId,
      acao: params.novoStatus === 'INATIVO' ? 'SUPER_ADMIN_BLOQUEOU_USUARIO' : 'SUPER_ADMIN_ATIVOU_USUARIO',
      entidade: 'USUARIO',
      usuarioId: saved.superAdmin.id,
      usuarioNome: saved.superAdmin.nome,
      usuarioRole: 'SUPER_ADMIN',
      detalhes: `Super Admin ${params.novoStatus === 'INATIVO' ? 'bloqueou' : 'liberou'} ${users[idx].nome} (${users[idx].role}).`,
    });
  }
}
