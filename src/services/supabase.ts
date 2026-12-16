import { createClient, SupabaseClient } from '@supabase/supabase-js';
import {
  Apartamento,
  Bloco,
  Condominio,
  Entrega,
  Motorista,
  PushNotification,
  RegistroMotorista,
  User,
} from '../types';

const env = (import.meta as unknown as { env?: Record<string, string> }).env || {};

function normalizeSupabaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  return trimmed.replace(/\/rest\/v1\/?$/i, '').replace(/\/+$/, '');
}

const supabaseUrl = normalizeSupabaseUrl(env.VITE_SUPABASE_URL || '');
const supabaseAnonKey = (env.VITE_SUPABASE_ANON_KEY || '').trim();

export const isSupabaseConfigured = (): boolean => {
  return Boolean(
    supabaseUrl &&
      supabaseUrl.startsWith('https://') &&
      !supabaseUrl.includes('seu-projeto.supabase.co') &&
      supabaseAnonKey &&
      !supabaseAnonKey.includes('sua-chave-')
  );
};

let supabaseInstance: SupabaseClient | null = null;
let supabaseEphemeralInstance: SupabaseClient | null = null;

if (isSupabaseConfigured()) {
  try {
    supabaseInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch (err) {
    console.warn('Aviso ao inicializar cliente Supabase:', err);
  }
}

export const supabase = supabaseInstance;

// Cliente secundário sem persistência de sessão para o síndico criar contas de moradores/porteiros sem sair da própria sessão
export function getEphemeralSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!supabaseEphemeralInstance) {
    supabaseEphemeralInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        storageKey: 'sb-ephemeral-admin-create',
      },
    });
  }
  return supabaseEphemeralInstance;
}

// ============================================================================
// MAPPERS ENTRE MODELOS TYPESCRIPT (camelCase) E TABELAS SUPABASE (snake_case)
// ============================================================================

export function mapCondominioFromDb(row: Record<string, any>): Condominio {
  return {
    id: row.id,
    nome: row.nome,
    endereco: row.endereco || '',
    possuiBlocos: Boolean(row.possui_blocos ?? true),
    notifyMode: row.notify_mode === 'PRINCIPAL' ? 'PRINCIPAL' : 'TODOS',
    criadoEm: row.criado_em || '',
    logoUrl: row.logo_url || '',
    codigoAcesso: row.codigo_acesso || undefined,
    plano: row.plano || 'PRO',
    ativo: row.ativo !== undefined ? Boolean(row.ativo) : true,
  };
}

export function mapCondominioToDb(c: Condominio): Record<string, any> {
  return {
    id: c.id,
    nome: c.nome,
    endereco: c.endereco,
    possui_blocos: c.possuiBlocos,
    notify_mode: c.notifyMode,
    criado_em: c.criadoEm,
    logo_url: c.logoUrl || '',
    ...(c.codigoAcesso ? { codigo_acesso: c.codigoAcesso.toUpperCase() } : {}),
    plano: c.plano || 'PRO',
    ativo: c.ativo !== undefined ? c.ativo : true,
  };
}

export function mapBlocoFromDb(row: Record<string, any>): Bloco {
  return {
    id: row.id,
    condominiumId: row.condominium_id,
    nome: row.nome,
  };
}

export function mapBlocoToDb(b: Bloco): Record<string, any> {
  return {
    id: b.id,
    condominium_id: b.condominiumId,
    nome: b.nome,
  };
}

export function mapApartamentoFromDb(row: Record<string, any>): Apartamento {
  return {
    id: row.id,
    condominiumId: row.condominium_id,
    blocoId: row.bloco_id || undefined,
    blocoNome: row.bloco_nome || undefined,
    numero: row.numero,
    andar: row.andar || undefined,
  };
}

export function mapApartamentoToDb(a: Apartamento): Record<string, any> {
  return {
    id: a.id,
    condominium_id: a.condominiumId,
    bloco_id: a.blocoId || null,
    bloco_nome: a.blocoNome || null,
    numero: a.numero,
    andar: a.andar || null,
  };
}

export function mapUsuarioFromDb(row: Record<string, any>): User {
  return {
    id: row.id,
    nome: row.nome,
    email: row.email,
    telefone: row.telefone,
    role: row.role,
    condominiumId: row.condominium_id,
    blocoId: row.bloco_id || undefined,
    apartamentoId: row.apartamento_id || undefined,
    status: row.status === 'INATIVO' ? 'INATIVO' : 'ATIVO',
    fcmTokens: Array.isArray(row.fcm_tokens) ? row.fcm_tokens : [],
    isPrincipal: Boolean(row.is_principal),
    criadoEm: row.criado_em || undefined,
    cargo: row.cargo || undefined,
    turno: row.turno || undefined,
    authUserId: row.auth_user_id || undefined,
    desligadoEm: row.desligado_em || undefined,
    motivoDesligamento: row.motivo_desligamento || undefined,
    sessaoRevogadaEm: row.sessao_revogada_em ? Number(row.sessao_revogada_em) : undefined,
  };
}

export function mapUsuarioToDb(u: User): Record<string, any> {
  return {
    id: u.id,
    nome: u.nome,
    email: u.email,
    telefone: u.telefone,
    role: u.role,
    condominium_id: u.condominiumId,
    bloco_id: u.blocoId || null,
    apartamento_id: u.apartamentoId || null,
    status: u.status,
    fcm_tokens: u.fcmTokens || [],
    is_principal: Boolean(u.isPrincipal),
    criado_em: u.criadoEm || null,
    cargo: u.cargo || null,
    turno: u.turno || null,
    ...(u.authUserId ? { auth_user_id: u.authUserId } : {}),
    ...(u.desligadoEm !== undefined ? { desligado_em: u.desligadoEm || null } : {}),
    ...(u.motivoDesligamento !== undefined ? { motivo_desligamento: u.motivoDesligamento || null } : {}),
    ...(u.sessaoRevogadaEm !== undefined ? { sessao_revogada_em: u.sessaoRevogadaEm } : {}),
  };
}

export function mapEntregaFromDb(row: Record<string, any>): Entrega {
  return {
    id: row.id,
    condominiumId: row.condominium_id,
    blocoId: row.bloco_id || undefined,
    blocoNome: row.bloco_nome || undefined,
    apartamentoId: row.apartamento_id,
    apartamentoNumero: row.apartamento_numero,
    moradorIds: Array.isArray(row.morador_ids) ? row.morador_ids : [],
    moradorNomes: Array.isArray(row.morador_nomes) ? row.morador_nomes : [],
    moradorPrincipalNome: row.morador_principal_nome,
    registradoPorId: row.registrado_por_id,
    registradoPorNome: row.registrado_por_nome,
    tipoEntrega: row.tipo_entrega,
    empresaEntrega: row.empresa_entrega,
    fotoUrl: row.foto_url,
    dataChegada: row.data_chegada,
    horaChegada: row.hora_chegada,
    timestampChegada: Number(row.timestamp_chegada),
    status: row.status,
    dataRetirada: row.data_retirada || undefined,
    horaRetirada: row.hora_retirada || undefined,
    timestampRetirada: row.timestamp_retirada ? Number(row.timestamp_retirada) : undefined,
    retiradoPorId: row.retirado_por_id || undefined,
    retiradoPorNome: row.retirado_por_nome || undefined,
    observacao: row.observacao || undefined,
    codigoBarras: row.codigo_barras || undefined,
    assinaturaUrl: row.assinatura_url || undefined,
  };
}

export function mapEntregaToDb(e: Entrega): Record<string, any> {
  return {
    id: e.id,
    condominium_id: e.condominiumId,
    bloco_id: e.blocoId || null,
    bloco_nome: e.blocoNome || null,
    apartamento_id: e.apartamentoId,
    apartamento_numero: e.apartamentoNumero,
    morador_ids: e.moradorIds || [],
    morador_nomes: e.moradorNomes || [],
    morador_principal_nome: e.moradorPrincipalNome,
    registrado_por_id: e.registradoPorId,
    registrado_por_nome: e.registradoPorNome,
    tipo_entrega: e.tipoEntrega,
    empresa_entrega: e.empresaEntrega,
    foto_url: e.fotoUrl,
    data_chegada: e.dataChegada,
    hora_chegada: e.horaChegada,
    timestamp_chegada: e.timestampChegada,
    status: e.status,
    data_retirada: e.dataRetirada || null,
    hora_retirada: e.horaRetirada || null,
    timestamp_retirada: e.timestampRetirada || null,
    retirado_por_id: e.retiradoPorId || null,
    retirado_por_nome: e.retiradoPorNome || null,
    observacao: e.observacao || null,
    codigo_barras: e.codigoBarras || null,
    assinatura_url: e.assinaturaUrl || null,
  };
}

export function mapNotificacaoFromDb(row: Record<string, any>): PushNotification {
  return {
    id: row.id,
    entregaId: row.entrega_id,
    moradorId: row.morador_id,
    condominiumId: row.condominium_id,
    titulo: row.titulo,
    corpo: row.corpo,
    dataHora: row.data_hora,
    timestamp: Number(row.timestamp),
    lida: Boolean(row.lida),
    apartamentoNumero: row.apartamento_numero,
    empresaEntrega: row.empresa_entrega,
    horaChegada: row.hora_chegada,
    fotoUrl: row.foto_url || undefined,
  };
}

export function mapNotificacaoToDb(n: PushNotification): Record<string, any> {
  return {
    id: n.id,
    entrega_id: n.entregaId,
    morador_id: n.moradorId,
    condominium_id: n.condominiumId,
    titulo: n.titulo,
    corpo: n.corpo,
    data_hora: n.dataHora,
    timestamp: n.timestamp,
    lida: n.lida,
    apartamento_numero: n.apartamentoNumero,
    empresa_entrega: n.empresaEntrega,
    hora_chegada: n.horaChegada,
    foto_url: n.fotoUrl || null,
  };
}

export function mapMotoristaFromDb(row: Record<string, any>): Motorista {
  return {
    id: row.id,
    condominiumId: row.condominium_id,
    nome: row.nome,
    documento: row.documento,
    documentoNormalizado: row.documento_normalizado,
    placaVeiculo: row.placa_veiculo,
    empresa: row.empresa,
    criadoEm: row.criado_em,
    ultimaEntregaData: row.ultima_entrega_data,
    ultimaEntregaHora: row.ultima_entrega_hora,
    ultimaEntregaTimestamp: Number(row.ultima_entrega_timestamp),
    totalEntregas: Number(row.total_entregas || 1),
    registradoPorId: row.registrado_por_id,
    registradoPorNome: row.registrado_por_nome,
  };
}

export function mapMotoristaToDb(m: Motorista): Record<string, any> {
  return {
    id: m.id,
    condominium_id: m.condominiumId,
    nome: m.nome,
    documento: m.documento,
    documento_normalizado: m.documentoNormalizado,
    placa_veiculo: m.placaVeiculo,
    empresa: m.empresa,
    criado_em: m.criadoEm,
    ultima_entrega_data: m.ultimaEntregaData,
    ultima_entrega_hora: m.ultimaEntregaHora,
    ultima_entrega_timestamp: m.ultimaEntregaTimestamp,
    total_entregas: m.totalEntregas,
    registrado_por_id: m.registradoPorId,
    registrado_por_nome: m.registradoPorNome,
  };
}

export function mapRegistroMotoristaFromDb(row: Record<string, any>): RegistroMotorista {
  return {
    id: row.id,
    motoristaId: row.motorista_id,
    condominiumId: row.condominium_id,
    nome: row.nome,
    documento: row.documento,
    placaVeiculo: row.placa_veiculo,
    empresa: row.empresa,
    data: row.data,
    hora: row.hora,
    timestamp: Number(row.timestamp),
    registradoPorId: row.registrado_por_id,
    registradoPorNome: row.registrado_por_nome,
  };
}

export function mapRegistroMotoristaToDb(r: RegistroMotorista): Record<string, any> {
  return {
    id: r.id,
    motorista_id: r.motoristaId,
    condominium_id: r.condominiumId,
    nome: r.nome,
    documento: r.documento,
    placa_veiculo: r.placaVeiculo,
    empresa: r.empresa,
    data: r.data,
    hora: r.hora,
    timestamp: r.timestamp,
    registrado_por_id: r.registradoPorId,
    registrado_por_nome: r.registradoPorNome,
  };
}
