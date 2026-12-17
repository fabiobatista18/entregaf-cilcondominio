export type UserRole = 'ADMIN' | 'PORTEIRO' | 'MORADOR';

export type DeliveryStatus = 'AGUARDANDO_RETIRADA' | 'RETIRADA' | 'CANCELADA';

export interface User {
  id: string;
  nome: string;
  email: string;
  telefone: string;
  role: UserRole;
  condominiumId: string;
  blocoId?: string;
  apartamentoId?: string;
  status: 'ATIVO' | 'INATIVO';
  fcmTokens?: string[];
  isPrincipal?: boolean;
  criadoEm?: string;
  cargo?: string;
  turno?: string;
  authUserId?: string;
  desligadoEm?: string;
  motivoDesligamento?: string;
  sessaoRevogadaEm?: number;
}

export interface Condominio {
  id: string;
  nome: string;
  endereco: string;
  possuiBlocos: boolean;
  notifyMode: 'TODOS' | 'PRINCIPAL';
  criadoEm: string;
  logoUrl?: string;
  codigoAcesso?: string;
  plano?: 'BASICO' | 'PRO' | 'ENTERPRISE';
  ativo?: boolean;
}

export interface Bloco {
  id: string;
  condominiumId: string;
  nome: string;
}

export interface Apartamento {
  id: string;
  condominiumId: string;
  blocoId?: string;
  blocoNome?: string;
  numero: string;
  andar?: string;
}

export interface Entrega {
  id: string;
  condominiumId: string;
  blocoId?: string;
  blocoNome?: string;
  apartamentoId: string;
  apartamentoNumero: string;
  moradorIds: string[];
  moradorNomes: string[];
  moradorPrincipalNome: string;
  registradoPorId: string;
  registradoPorNome: string;
  tipoEntrega: string;
  empresaEntrega: string;
  fotoUrl: string;
  dataChegada: string; // Ex: 02/09/2026
  horaChegada: string; // Ex: 14:35
  timestampChegada: number;
  status: DeliveryStatus;
  dataRetirada?: string;
  horaRetirada?: string;
  timestampRetirada?: number;
  retiradoPorId?: string;
  retiradoPorNome?: string;
  observacao?: string;
  codigoBarras?: string;
  assinaturaUrl?: string;
}

export interface PushNotification {
  id: string;
  entregaId: string;
  moradorId: string;
  condominiumId: string;
  titulo: string;
  corpo: string;
  dataHora: string;
  timestamp: number;
  lida: boolean;
  apartamentoNumero: string;
  empresaEntrega: string;
  horaChegada: string;
  fotoUrl?: string;
}

export interface AuditLog {
  id: string;
  condominiumId: string;
  condominioNome?: string;
  acao: string;
  usuarioId: string;
  usuarioNome: string;
  usuarioRole?: string;
  entidade?: string;
  detalhes: string;
  dadosResumo?: Record<string, unknown> | null;
  timestamp: number;
}

export interface SuperAdminUser {
  id: string;
  usuario: string;
  nome: string;
  email?: string;
  ultimoAcesso?: string;
}

export interface SuperAdminCondoSummary extends Condominio {
  totalBlocos: number;
  totalApartamentos: number;
  totalMoradores: number;
  totalPorteiros: number;
  totalSindicos: number;
  sindicoNome?: string;
  sindicoEmail?: string;
  sindicoTelefone?: string;
  totalEntregas: number;
  aguardandoRetirada: number;
  paradasMais1Dia: number;
  ultimoBackupData?: string;
  ultimoBackupEm?: string;
}

export interface SuperAdminOverviewData {
  condominios: SuperAdminCondoSummary[];
  usuarios: User[];
  entregas: Entrega[];
  auditLogs: AuditLog[];
}

export interface PlatformSettings {
  nomePlataforma: string;
  suporteEmail: string;
  suporteWhatsapp: string;
  permitirAutoCadastroSindico: boolean;
  planoPadraoNovosCondos: 'BASICO' | 'PRO' | 'ENTERPRISE';
  horasAvisoEncomendaParada: number;
  diasRetencaoAuditoria: number;
  backupAutomaticoGlobal: boolean;
  avisoGlobalAtivo: boolean;
  avisoGlobalMensagem: string;
  atualizadoEm?: string;
}

export interface Motorista {
  id: string;
  condominiumId: string;
  nome: string;
  documento: string;
  documentoNormalizado: string;
  placaVeiculo: string;
  empresa: string;
  criadoEm: string;
  ultimaEntregaData: string;
  ultimaEntregaHora: string;
  ultimaEntregaTimestamp: number;
  totalEntregas: number;
  registradoPorId: string;
  registradoPorNome: string;
}

export interface RegistroMotorista {
  id: string;
  motoristaId: string;
  condominiumId: string;
  nome: string;
  documento: string;
  placaVeiculo: string;
  empresa: string;
  data: string;
  hora: string;
  timestamp: number;
  registradoPorId: string;
  registradoPorNome: string;
}

