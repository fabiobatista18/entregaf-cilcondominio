import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  DatabaseBackup,
  Download,
  Edit3,
  Eye,
  EyeOff,
  Filter,
  KeyRound,
  Lock,
  LogOut,
  Mail,
  Megaphone,
  Package,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Unlock,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  AuditLog,
  PlatformSettings,
  SuperAdminCondoSummary,
  SuperAdminOverviewData,
  SuperAdminUser,
  User,
} from '../types';
import {
  changeSuperAdminCredentials,
  DEFAULT_PLATFORM_SETTINGS,
  fetchPlatformSettings,
  fetchSuperAdminOverview,
  purgeOldAuditLogs,
  revokeOtherSuperAdminSessions,
  runGlobalBackupAllCondos,
  savePlatformSettings,
  superAdminAlterarStatusUsuario,
  superAdminGerenciarCondominio,
} from '../services/superAdminService';

interface SuperAdminDashboardProps {
  superAdmin: SuperAdminUser;
  onLogout: () => void;
  onProfileUpdated: (updated: SuperAdminUser) => void;
}

type SuperAdminTab =
  | 'VISAO_GERAL'
  | 'ATIVIDADES_SINDICO'
  | 'CONDOMINIOS'
  | 'SINDICOS_USUARIOS'
  | 'CONFIGURACOES';

const ROLE_LABEL: Record<string, string> = {
  ADMIN: 'Síndico',
  PORTEIRO: 'Porteiro',
  MORADOR: 'Morador',
  SUPER_ADMIN: 'Super Admin',
  SISTEMA: 'Sistema',
};

const ROLE_BADGE_STYLE: Record<string, string> = {
  ADMIN: 'bg-purple-100 text-purple-900 border-purple-200',
  PORTEIRO: 'bg-blue-100 text-blue-900 border-blue-200',
  MORADOR: 'bg-emerald-100 text-emerald-900 border-emerald-200',
  SUPER_ADMIN: 'bg-indigo-100 text-indigo-900 border-indigo-200',
  SISTEMA: 'bg-neutral-100 text-neutral-700 border-neutral-200',
};

const PLANO_BADGE_STYLE: Record<string, string> = {
  BASICO: 'bg-neutral-100 text-neutral-700 border-neutral-200',
  PRO: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  ENTERPRISE: 'bg-amber-100 text-amber-900 border-amber-200',
};

export const SuperAdminDashboard: React.FC<SuperAdminDashboardProps> = ({
  superAdmin,
  onLogout,
  onProfileUpdated,
}) => {
  const [activeTab, setActiveTab] = useState<SuperAdminTab>('VISAO_GERAL');
  const [overview, setOverview] = useState<SuperAdminOverviewData>({
    condominios: [],
    usuarios: [],
    entregas: [],
    auditLogs: [],
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [bannerFeedback, setBannerFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Filtros - Auditoria ("O que o Síndico faz")
  const [auditCondoFilter, setAuditCondoFilter] = useState('TODOS');
  const [auditRoleFilter, setAuditRoleFilter] = useState<'ADMIN' | 'EQUIPE_MORADORES' | 'SUPER_ADMIN' | 'TODOS'>('ADMIN');
  const [auditEntidadeFilter, setAuditEntidadeFilter] = useState('TODAS');
  const [auditSearch, setAuditSearch] = useState('');

  // Filtros - Condomínios
  const [condoSearch, setCondoSearch] = useState('');
  const [condoStatusFilter, setCondoStatusFilter] = useState<'TODOS' | 'ATIVOS' | 'SUSPENSOS'>('TODOS');

  // Filtros - Síndicos e Usuários
  const [userCondoFilter, setUserCondoFilter] = useState('TODOS');
  const [userRoleFilter, setUserRoleFilter] = useState<'TODOS' | 'ADMIN' | 'PORTEIRO' | 'MORADOR'>('TODOS');
  const [userStatusFilter, setUserStatusFilter] = useState<'TODOS' | 'ATIVO' | 'INATIVO'>('TODOS');
  const [userSearch, setUserSearch] = useState('');

  // Modais de Condomínio
  const [showCondoModal, setShowCondoModal] = useState(false);
  const [editingCondo, setEditingCondo] = useState<SuperAdminCondoSummary | null>(null);
  const [condoFormNome, setCondoFormNome] = useState('');
  const [condoFormEndereco, setCondoFormEndereco] = useState('');
  const [condoFormCodigo, setCondoFormCodigo] = useState('');
  const [condoFormPlano, setCondoFormPlano] = useState<'BASICO' | 'PRO' | 'ENTERPRISE'>('PRO');
  const [isSavingCondo, setIsSavingCondo] = useState(false);

  // Modal de Inspeção do Condomínio
  const [inspectingCondo, setInspectingCondo] = useState<SuperAdminCondoSummary | null>(null);

  // Modal de Confirmação Suspender/Ativar Condomínio
  const [confirmToggleCondo, setConfirmToggleCondo] = useState<SuperAdminCondoSummary | null>(null);

  // Modal de Bloqueio/Reativação de Usuário (incluindo Síndicos)
  const [userActionTarget, setUserActionTarget] = useState<User | null>(null);
  const [userBlockReason, setUserBlockReason] = useState('');
  const [isUpdatingUserStatus, setIsUpdatingUserStatus] = useState(false);

  // Formulário Configurações -> Credenciais e Senha do Super Admin
  const [credNome, setCredNome] = useState(superAdmin.nome);
  const [credUsuario, setCredUsuario] = useState(superAdmin.usuario);
  const [credEmail, setCredEmail] = useState(superAdmin.email || '');
  const [credSenhaAtual, setCredSenhaAtual] = useState('');
  const [credNovaSenha, setCredNovaSenha] = useState('');
  const [credConfirmarNovaSenha, setCredConfirmarNovaSenha] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [isSavingCreds, setIsSavingCreds] = useState(false);
  const [isRevokingSessions, setIsRevokingSessions] = useState(false);
  const [credFeedback, setCredFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Configurações Globais da Plataforma
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [settingsFeedback, setSettingsFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isRunningGlobalBackup, setIsRunningGlobalBackup] = useState(false);
  const [confirmPurgeLogs, setConfirmPurgeLogs] = useState(false);
  const [isPurgingLogs, setIsPurgingLogs] = useState(false);

  const loadData = async (silent = false) => {
    if (!silent) setIsLoading(true);
    else setIsRefreshing(true);
    try {
      const [data, cfg] = await Promise.all([
        fetchSuperAdminOverview(),
        fetchPlatformSettings(),
      ]);
      setOverview(data);
      setPlatformSettings(cfg);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar dados do Super Admin.';
      setBannerFeedback({ type: 'error', text: msg });
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    loadData(false);
  }, []);

  useEffect(() => {
    setCredNome(superAdmin.nome);
    setCredUsuario(superAdmin.usuario);
    setCredEmail(superAdmin.email || '');
  }, [superAdmin]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setBannerFeedback({ type, text });
    window.setTimeout(() => {
      setBannerFeedback((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  const condoNameById = useMemo(() => {
    const map = new Map<string, string>();
    overview.condominios.forEach((c) => map.set(c.id, c.nome));
    return map;
  }, [overview.condominios]);

  // Métricas Globais
  const metrics = useMemo(() => {
    const totalCondos = overview.condominios.length;
    const condosAtivos = overview.condominios.filter((c) => c.ativo !== false).length;
    const condosSuspensos = totalCondos - condosAtivos;
    const totalSindicos = overview.usuarios.filter((u) => u.role === 'ADMIN').length;
    const sindicosAtivos = overview.usuarios.filter((u) => u.role === 'ADMIN' && u.status === 'ATIVO').length;
    const totalPorteiros = overview.usuarios.filter((u) => u.role === 'PORTEIRO').length;
    const totalMoradores = overview.usuarios.filter((u) => u.role === 'MORADOR').length;
    const entregasPendentes = overview.condominios.reduce((acc, c) => acc + (c.aguardandoRetirada || 0), 0);
    const entregasParadas1Dia = overview.condominios.reduce((acc, c) => acc + (c.paradasMais1Dia || 0), 0);
    const acoesSindicos = overview.auditLogs.filter((l) => l.usuarioRole === 'ADMIN').length;
    return {
      totalCondos,
      condosAtivos,
      condosSuspensos,
      totalSindicos,
      sindicosAtivos,
      totalPorteiros,
      totalMoradores,
      entregasPendentes,
      entregasParadas1Dia,
      acoesSindicos,
    };
  }, [overview]);

  // Logs recentes exclusivos dos síndicos
  const recentSindicoLogs = useMemo(() => {
    return overview.auditLogs.filter((l) => l.usuarioRole === 'ADMIN').slice(0, 12);
  }, [overview.auditLogs]);

  // Logs filtrados da aba de Auditoria
  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    return overview.auditLogs.filter((log) => {
      if (auditCondoFilter !== 'TODOS' && log.condominiumId !== auditCondoFilter) return false;
      if (auditRoleFilter === 'ADMIN' && log.usuarioRole !== 'ADMIN') return false;
      if (
        auditRoleFilter === 'EQUIPE_MORADORES' &&
        log.usuarioRole !== 'PORTEIRO' &&
        log.usuarioRole !== 'MORADOR'
      ) {
        return false;
      }
      if (auditRoleFilter === 'SUPER_ADMIN' && log.usuarioRole !== 'SUPER_ADMIN') return false;
      if (auditEntidadeFilter !== 'TODAS' && log.entidade !== auditEntidadeFilter) return false;

      if (q) {
        const condoName = (log.condominioNome || condoNameById.get(log.condominiumId) || '').toLowerCase();
        const hay = `${log.usuarioNome} ${log.acao} ${log.detalhes} ${condoName} ${log.entidade || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview.auditLogs, auditCondoFilter, auditRoleFilter, auditEntidadeFilter, auditSearch, condoNameById]);

  // Condomínios filtrados
  const filteredCondominios = useMemo(() => {
    const q = condoSearch.trim().toLowerCase();
    return overview.condominios.filter((c) => {
      if (condoStatusFilter === 'ATIVOS' && c.ativo === false) return false;
      if (condoStatusFilter === 'SUSPENSOS' && c.ativo !== false) return false;
      if (q) {
        const hay = `${c.nome} ${c.endereco} ${c.codigoAcesso || ''} ${c.sindicoNome || ''} ${c.sindicoEmail || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview.condominios, condoSearch, condoStatusFilter]);

  // Usuários filtrados
  const filteredUsuarios = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return overview.usuarios.filter((u) => {
      if (userCondoFilter !== 'TODOS' && u.condominiumId !== userCondoFilter) return false;
      if (userRoleFilter !== 'TODOS' && u.role !== userRoleFilter) return false;
      if (userStatusFilter !== 'TODOS' && u.status !== userStatusFilter) return false;
      if (q) {
        const condoName = (condoNameById.get(u.condominiumId) || '').toLowerCase();
        const hay = `${u.nome} ${u.email} ${u.telefone} ${condoName} ${u.cargo || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [overview.usuarios, userCondoFilter, userRoleFilter, userStatusFilter, userSearch, condoNameById]);

  // Abrir modal Criar/Editar Condomínio
  const openCreateCondoModal = () => {
    setEditingCondo(null);
    setCondoFormNome('');
    setCondoFormEndereco('');
    setCondoFormCodigo('');
    setCondoFormPlano('PRO');
    setShowCondoModal(true);
  };

  const openEditCondoModal = (condo: SuperAdminCondoSummary) => {
    setEditingCondo(condo);
    setCondoFormNome(condo.nome);
    setCondoFormEndereco(condo.endereco);
    setCondoFormCodigo(condo.codigoAcesso || '');
    setCondoFormPlano(condo.plano || 'PRO');
    setShowCondoModal(true);
  };

  const handleSaveCondo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!condoFormNome.trim()) return;
    setIsSavingCondo(true);
    try {
      await superAdminGerenciarCondominio({
        acao: editingCondo ? 'ATUALIZAR' : 'CRIAR',
        condominiumId: editingCondo?.id,
        nome: condoFormNome.trim(),
        endereco: condoFormEndereco.trim() || 'Portaria Digital',
        codigoAcesso: condoFormCodigo.trim().toUpperCase() || undefined,
        plano: condoFormPlano,
      });
      setShowCondoModal(false);
      await loadData(true);
      showToast(
        'success',
        editingCondo
          ? `Condomínio "${condoFormNome.trim()}" atualizado com sucesso.`
          : `Condomínio "${condoFormNome.trim()}" criado e pronto para uso.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao salvar condomínio.');
    } finally {
      setIsSavingCondo(false);
    }
  };

  const handleConfirmToggleCondo = async () => {
    if (!confirmToggleCondo) return;
    try {
      await superAdminGerenciarCondominio({
        acao: 'TOGGLE_ATIVO',
        condominiumId: confirmToggleCondo.id,
      });
      const wasActive = confirmToggleCondo.ativo !== false;
      const name = confirmToggleCondo.nome;
      setConfirmToggleCondo(null);
      await loadData(true);
      showToast(
        'success',
        wasActive
          ? `Condomínio "${name}" foi suspenso.`
          : `Condomínio "${name}" foi reativado.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao alterar status do condomínio.');
    }
  };

  const handleTriggerCondoBackup = async (condo: SuperAdminCondoSummary) => {
    try {
      await superAdminGerenciarCondominio({
        acao: 'BACKUP',
        condominiumId: condo.id,
      });
      await loadData(true);
      showToast('success', `Backup gerado agora para "${condo.nome}".`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao gerar backup do condomínio.');
    }
  };

  const handleConfirmUserStatusChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userActionTarget) return;
    const novoStatus = userActionTarget.status === 'ATIVO' ? 'INATIVO' : 'ATIVO';
    setIsUpdatingUserStatus(true);
    try {
      await superAdminAlterarStatusUsuario({
        usuarioId: userActionTarget.id,
        novoStatus,
        motivo: novoStatus === 'INATIVO' ? userBlockReason.trim() || 'Bloqueado pelo Super Admin' : undefined,
      });
      const nomeAlvo = userActionTarget.nome;
      setUserActionTarget(null);
      setUserBlockReason('');
      await loadData(true);
      showToast(
        'success',
        novoStatus === 'INATIVO'
          ? `Acesso de ${nomeAlvo} bloqueado imediatamente.`
          : `Acesso de ${nomeAlvo} reativado com sucesso.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao atualizar acesso do usuário.');
    } finally {
      setIsUpdatingUserStatus(false);
    }
  };

  const handleSaveCredentials = async (e: React.FormEvent) => {
    e.preventDefault();
    setCredFeedback(null);

    if (!credSenhaAtual) {
      setCredFeedback({ type: 'error', text: 'Informe a senha atual para confirmar as alterações.' });
      return;
    }
    if (credNovaSenha && credNovaSenha.length < 6) {
      setCredFeedback({ type: 'error', text: 'A nova senha deve ter pelo menos 6 caracteres.' });
      return;
    }
    if (credNovaSenha && credNovaSenha !== credConfirmarNovaSenha) {
      setCredFeedback({ type: 'error', text: 'A confirmação da nova senha não confere.' });
      return;
    }

    setIsSavingCreds(true);
    try {
      const updated = await changeSuperAdminCredentials({
        senhaAtual: credSenhaAtual,
        novoNome: credNome.trim(),
        novoUsuario: credUsuario.trim(),
        novoEmail: credEmail.trim(),
        novaSenha: credNovaSenha || undefined,
      });
      onProfileUpdated(updated);
      setCredSenhaAtual('');
      setCredNovaSenha('');
      setCredConfirmarNovaSenha('');
      setCredFeedback({
        type: 'success',
        text: credNovaSenha
          ? 'Senha e credenciais do Super Admin alteradas com segurança.'
          : 'Dados de acesso do Super Admin atualizados com sucesso.',
      });
    } catch (err) {
      setCredFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao atualizar credenciais.',
      });
    } finally {
      setIsSavingCreds(false);
    }
  };

  const handleRevokeOtherSessions = async () => {
    setIsRevokingSessions(true);
    setCredFeedback(null);
    try {
      const count = await revokeOtherSuperAdminSessions();
      setCredFeedback({
        type: 'success',
        text:
          count > 0
            ? `${count} outra(s) sessão(ões) do Super Admin encerrada(s) com segurança.`
            : 'Nenhuma outra sessão conectada foi encontrada; apenas este dispositivo permanece ativo.',
      });
    } catch (err) {
      setCredFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao encerrar sessões antigas.',
      });
    } finally {
      setIsRevokingSessions(false);
    }
  };

  const handleSavePlatformSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSettingsFeedback(null);
    setIsSavingSettings(true);
    try {
      const saved = await savePlatformSettings(platformSettings);
      setPlatformSettings(saved);
      setSettingsFeedback({
        type: 'success',
        text: 'Configurações globais da plataforma salvas e aplicadas.',
      });
      await loadData(true);
    } catch (err) {
      setSettingsFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar configurações globais.',
      });
    } finally {
      setIsSavingSettings(false);
    }
  };

  const handleRunGlobalBackup = async () => {
    setIsRunningGlobalBackup(true);
    try {
      const count = await runGlobalBackupAllCondos();
      await loadData(true);
      showToast('success', `Backup global concluído para ${count} condomínio(s).`);
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao executar backup global.');
    } finally {
      setIsRunningGlobalBackup(false);
    }
  };

  const handleExportGlobalJson = () => {
    try {
      const payload = {
        exportadoEm: new Date().toISOString(),
        exportadoPor: superAdmin.usuario,
        configuracoesPlataforma: platformSettings,
        resumo: {
          totalCondominios: overview.condominios.length,
          totalUsuarios: overview.usuarios.length,
          totalEntregas: overview.entregas.length,
          totalLogsAuditoria: overview.auditLogs.length,
        },
        condominios: overview.condominios,
        usuarios: overview.usuarios,
        entregas: overview.entregas,
        auditLogs: overview.auditLogs,
      };
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `relatorio-super-admin-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast('success', 'Relatório completo da plataforma exportado em JSON.');
    } catch {
      showToast('error', 'Não foi possível exportar o arquivo JSON.');
    }
  };

  const handleConfirmPurgeLogs = async () => {
    setIsPurgingLogs(true);
    try {
      const removed = await purgeOldAuditLogs(platformSettings.diasRetencaoAuditoria);
      setConfirmPurgeLogs(false);
      await loadData(true);
      showToast(
        'success',
        removed > 0
          ? `${removed} registro(s) de auditoria anteriores a ${platformSettings.diasRetencaoAuditoria} dias removidos.`
          : `Nenhum log anterior a ${platformSettings.diasRetencaoAuditoria} dias para limpar.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Erro ao limpar histórico de auditoria.');
    } finally {
      setIsPurgingLogs(false);
    }
  };

  const formatDadosResumo = (dados?: Record<string, unknown> | null): string[] => {
    if (!dados || typeof dados !== 'object') return [];
    return Object.entries(dados)
      .filter(([, val]) => val !== null && val !== undefined && val !== '')
      .map(([k, val]) => `${k}: ${typeof val === 'object' ? JSON.stringify(val) : String(val)}`);
  };

  const inspectingUsers = useMemo(() => {
    if (!inspectingCondo) return [];
    return overview.usuarios.filter((u) => u.condominiumId === inspectingCondo.id);
  }, [inspectingCondo, overview.usuarios]);

  const inspectingEntregas = useMemo(() => {
    if (!inspectingCondo) return [];
    return overview.entregas.filter((e) => e.condominiumId === inspectingCondo.id).slice(0, 25);
  }, [inspectingCondo, overview.entregas]);

  const inspectingLogs = useMemo(() => {
    if (!inspectingCondo) return [];
    return overview.auditLogs.filter((l) => l.condominiumId === inspectingCondo.id).slice(0, 25);
  }, [inspectingCondo, overview.auditLogs]);

  return (
    <div className="min-h-screen bg-slate-100 flex flex-col font-sans">
      {/* Barra Superior Executiva Exclusiva do Super Admin */}
      <header className="bg-slate-950 text-white border-b border-slate-800 sticky top-0 z-40">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center shadow-lg shadow-indigo-500/25 shrink-0">
              <Crown className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-600 text-white">
                  SUPER ADMIN
                </span>
                <h1 className="font-bold text-sm sm:text-base truncate">
                  Central Global da Plataforma
                </h1>
              </div>
              <p className="text-[11px] text-slate-400 truncate">
                Logado como <strong className="text-slate-200">{superAdmin.nome}</strong> (@{superAdmin.usuario})
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('CONFIGURACOES')}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeTab === 'CONFIGURACOES'
                  ? 'bg-indigo-600 border-indigo-500 text-white'
                  : 'bg-slate-900 hover:bg-slate-800 border-slate-700 text-slate-200'
              }`}
              title="Abrir Configurações e Troca de Senha"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Configurações</span>
            </button>

            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={isRefreshing}
              className="px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Atualizar dados e auditoria"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-indigo-400 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Atualizar</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="px-3 py-2 rounded-xl bg-rose-950/70 hover:bg-rose-900 border border-rose-800/70 text-xs font-bold text-rose-100 flex items-center gap-1.5 transition-colors cursor-pointer"
              title="Sair do Super Admin"
            >
              <LogOut className="w-3.5 h-3.5 text-rose-300" />
              <span className="sm:hidden">Sair</span>
              <span className="hidden sm:inline">Sair do Super Admin</span>
            </button>
          </div>
        </div>

        {/* Navegação de Abas */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-slate-900">
          {[
            { id: 'VISAO_GERAL', label: 'Visão Geral', icon: ShieldCheck },
            { id: 'ATIVIDADES_SINDICO', label: 'O que o Síndico Faz', icon: Activity, badge: metrics.acoesSindicos },
            { id: 'CONDOMINIOS', label: 'Condomínios', icon: Building2, badge: metrics.totalCondos },
            { id: 'SINDICOS_USUARIOS', label: 'Síndicos & Usuários', icon: Users, badge: overview.usuarios.length },
            { id: 'CONFIGURACOES', label: 'Configurações', icon: Settings },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as SuperAdminTab)}
                className={`px-3.5 py-2.5 text-xs font-bold flex items-center gap-2 border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'border-indigo-400 text-white bg-slate-900/60'
                    : 'border-transparent text-slate-400 hover:text-slate-200 hover:bg-slate-900/30'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${active ? 'text-indigo-400' : ''}`} />
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && (
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] font-black ${
                      active ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {bannerFeedback && (
          <div
            className={`p-3.5 rounded-2xl border flex items-center justify-between gap-3 text-xs font-semibold shadow-sm ${
              bannerFeedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-rose-50 border-rose-200 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerFeedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <span>{bannerFeedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerFeedback(null)}
              className="p-1 rounded-lg hover:bg-black/5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {isLoading ? (
          <div className="bg-white rounded-3xl border border-slate-200 p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
            <div className="w-8 h-8 border-3 border-indigo-600 border-t-transparent rounded-full animate-spin" />
            <p className="text-xs font-semibold">Carregando dados globais e trilha de auditoria...</p>
          </div>
        ) : (
          <>
            {/* ============================================================== */}
            {/* ABA 1: VISÃO GERAL                                             */}
            {/* ============================================================== */}
            {activeTab === 'VISAO_GERAL' && (
              <div className="space-y-6">
                {/* Cards KPI Globais */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-500">Condomínios</span>
                      <Building2 className="w-4 h-4 text-indigo-600" />
                    </div>
                    <p className="text-2xl font-black text-slate-900 mt-1">{metrics.totalCondos}</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      <span className="text-emerald-700 font-bold">{metrics.condosAtivos} ativos</span>
                      {metrics.condosSuspensos > 0 && (
                        <span className="text-rose-700 font-bold"> • {metrics.condosSuspensos} suspensos</span>
                      )}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-500">Síndicos & Equipes</span>
                      <UserCheck className="w-4 h-4 text-purple-600" />
                    </div>
                    <p className="text-2xl font-black text-slate-900 mt-1">{metrics.totalSindicos}</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      {metrics.sindicosAtivos} síndicos ativos • {metrics.totalPorteiros} porteiros • {metrics.totalMoradores} moradores
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-500">Encomendas Aguardando</span>
                      <Package className="w-4 h-4 text-amber-600" />
                    </div>
                    <p className="text-2xl font-black text-slate-900 mt-1">{metrics.entregasPendentes}</p>
                    <p className="text-[11px] mt-1">
                      {metrics.entregasParadas1Dia > 0 ? (
                        <span className="text-rose-700 font-bold">
                          {metrics.entregasParadas1Dia} parada(s) há +1 dia
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-semibold">Nenhuma parada há +1 dia</span>
                      )}
                    </p>
                  </div>

                  <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-xs">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase text-slate-500">Ações dos Síndicos</span>
                      <Activity className="w-4 h-4 text-indigo-600" />
                    </div>
                    <p className="text-2xl font-black text-slate-900 mt-1">{metrics.acoesSindicos}</p>
                    <p className="text-[11px] text-slate-600 mt-1">
                      Total de {overview.auditLogs.length} eventos auditados na plataforma
                    </p>
                  </div>
                </div>

                {/* Duas colunas: Atividade Recente dos Síndicos + Condomínios */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Últimas ações dos síndicos */}
                  <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                      <div>
                        <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                          <Activity className="w-4 h-4 text-purple-600" />
                          Últimas Ações dos Síndicos
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Monitoramento em tempo real de alterações administrativas
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setAuditRoleFilter('ADMIN');
                          setActiveTab('ATIVIDADES_SINDICO');
                        }}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        Ver tudo
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 flex-1">
                      {recentSindicoLogs.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">
                          Nenhuma ação registrada por síndicos até o momento. Todas as edições em condomínios, blocos, apartamentos, funcionários e backups aparecerão aqui automaticamente.
                        </div>
                      ) : (
                        recentSindicoLogs.map((log) => (
                          <div key={log.id} className="p-4 hover:bg-slate-50/70 transition-colors space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold border bg-purple-100 text-purple-900 border-purple-200 shrink-0">
                                  Síndico
                                </span>
                                <span className="font-bold text-xs text-slate-900 truncate">
                                  {log.usuarioNome}
                                </span>
                              </div>
                              <span className="text-[10px] text-slate-400 shrink-0">
                                {new Date(log.timestamp).toLocaleString('pt-BR')}
                              </span>
                            </div>
                            <p className="text-xs text-slate-700">{log.detalhes}</p>
                            <div className="flex items-center gap-2 text-[10px] text-slate-500">
                              <span className="font-semibold text-indigo-700">
                                {log.condominioNome || condoNameById.get(log.condominiumId) || log.condominiumId}
                              </span>
                              <span>•</span>
                              <span className="font-mono">{log.acao}</span>
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Resumo dos Condomínios */}
                  <div className="lg:col-span-6 bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                      <div>
                        <h2 className="font-bold text-sm text-slate-900 flex items-center gap-2">
                          <Building2 className="w-4 h-4 text-indigo-600" />
                          Condomínios na Plataforma
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Saúde operacional, síndico responsável e pendências
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('CONDOMINIOS')}
                        className="text-xs font-bold text-indigo-600 hover:text-indigo-800 cursor-pointer"
                      >
                        Gerenciar
                      </button>
                    </div>

                    <div className="divide-y divide-slate-100 flex-1">
                      {overview.condominios.length === 0 ? (
                        <div className="p-8 text-center text-xs text-slate-500">
                          Nenhum condomínio cadastrado ainda.
                        </div>
                      ) : (
                        overview.condominios.map((condo) => (
                          <div key={condo.id} className="p-4 hover:bg-slate-50/70 transition-colors space-y-2">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <h3 className="font-bold text-xs sm:text-sm text-slate-900 truncate">
                                    {condo.nome}
                                  </h3>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                      condo.ativo !== false
                                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                        : 'bg-rose-50 text-rose-800 border-rose-200'
                                    }`}
                                  >
                                    {condo.ativo !== false ? 'ATIVO' : 'SUSPENSO'}
                                  </span>
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                      PLANO_BADGE_STYLE[condo.plano || 'PRO']
                                    }`}
                                  >
                                    {condo.plano || 'PRO'}
                                  </span>
                                </div>
                                <p className="text-[11px] text-slate-500 truncate mt-0.5">
                                  Síndico: <strong className="text-slate-700">{condo.sindicoNome || 'Não vinculado'}</strong>
                                  {condo.codigoAcesso ? ` • Código: ${condo.codigoAcesso}` : ''}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => setInspectingCondo(condo)}
                                className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" />
                                Inspecionar
                              </button>
                            </div>

                            <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                              <span>{condo.totalApartamentos} aptos</span>
                              <span>•</span>
                              <span>{condo.totalPorteiros} porteiros</span>
                              <span>•</span>
                              <span>{condo.totalMoradores} moradores</span>
                              <span>•</span>
                              <span>{condo.aguardandoRetirada} pendentes</span>
                              {condo.paradasMais1Dia > 0 && (
                                <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 font-bold text-[10px] flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3" />
                                  {condo.paradasMais1Dia} parada(s) +1d
                                </span>
                              )}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 2: O QUE O SÍNDICO FAZ (AUDITORIA DETALHADA)               */}
            {/* ============================================================== */}
            {activeTab === 'ATIVIDADES_SINDICO' && (
              <div className="space-y-4">
                <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                        <Activity className="w-5 h-5 text-indigo-600" />
                        Monitoramento de Atividades (Auditoria)
                      </h2>
                      <p className="text-xs text-slate-500">
                        Veja tudo o que os síndicos (e equipes) alteram nos condomínios em tempo real.
                      </p>
                    </div>
                    <span className="text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200 px-3 py-1 rounded-xl self-start sm:self-auto">
                      {filteredAuditLogs.length} registro(s) exibido(s)
                    </span>
                  </div>

                  {/* Filtros */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Perfil Monitorado
                      </label>
                      <select
                        value={auditRoleFilter}
                        onChange={(e) => setAuditRoleFilter(e.target.value as any)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                      >
                        <option value="ADMIN">Apenas Síndicos (ADMIN)</option>
                        <option value="EQUIPE_MORADORES">Porteiros e Moradores</option>
                        <option value="SUPER_ADMIN">Ações do Super Admin</option>
                        <option value="TODOS">Todos os Perfis</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Condomínio
                      </label>
                      <select
                        value={auditCondoFilter}
                        onChange={(e) => setAuditCondoFilter(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                      >
                        <option value="TODOS">Todos os Condomínios</option>
                        {overview.condominios.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Área / Entidade
                      </label>
                      <select
                        value={auditEntidadeFilter}
                        onChange={(e) => setAuditEntidadeFilter(e.target.value)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                      >
                        <option value="TODAS">Todas as Áreas</option>
                        <option value="CONDOMINIO">Configurações do Condomínio</option>
                        <option value="USUARIO">Equipe, Síndico & Moradores</option>
                        <option value="BLOCO">Blocos / Torres</option>
                        <option value="APARTAMENTO">Apartamentos / Unidades</option>
                        <option value="ENTREGA">Entregas & Retiradas</option>
                        <option value="BACKUP">Backups</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                        Buscar por Nome ou Ação
                      </label>
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={auditSearch}
                          onChange={(e) => setAuditSearch(e.target.value)}
                          placeholder="Ex: síndico, bloco, desligou..."
                          className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs text-slate-800"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Lista da Trilha de Auditoria */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100">
                  {filteredAuditLogs.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-500">
                      Nenhum registro encontrado para os filtros selecionados.
                    </div>
                  ) : (
                    filteredAuditLogs.map((log: AuditLog) => {
                      const resumoChips = formatDadosResumo(log.dadosResumo);
                      const roleBadge = ROLE_BADGE_STYLE[log.usuarioRole || 'SISTEMA'] || ROLE_BADGE_STYLE.SISTEMA;
                      const roleText = ROLE_LABEL[log.usuarioRole || 'SISTEMA'] || log.usuarioRole || 'Sistema';
                      return (
                        <div key={log.id} className="p-4 sm:px-5 hover:bg-slate-50/70 transition-colors space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${roleBadge}`}>
                                {roleText}
                              </span>
                              <span className="font-bold text-xs sm:text-sm text-slate-900">
                                {log.usuarioNome}
                              </span>
                              <span className="text-[11px] font-semibold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                                {log.condominioNome || condoNameById.get(log.condominiumId) || log.condominiumId}
                              </span>
                              {log.entidade && (
                                <span className="text-[10px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                                  {log.entidade}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              <span>{new Date(log.timestamp).toLocaleString('pt-BR')}</span>
                            </div>
                          </div>

                          <p className="text-xs sm:text-sm text-slate-800">{log.detalhes}</p>

                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] font-mono font-bold text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                              {log.acao}
                            </span>
                            {resumoChips.map((chip, idx) => (
                              <span
                                key={idx}
                                className="text-[10px] text-slate-600 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded"
                              >
                                {chip}
                              </span>
                            ))}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 3: CONDOMÍNIOS                                             */}
            {/* ============================================================== */}
            {activeTab === 'CONDOMINIOS' && (
              <div className="space-y-4">
                <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={condoSearch}
                        onChange={(e) => setCondoSearch(e.target.value)}
                        placeholder="Buscar condomínio, código, endereço ou síndico..."
                        className="w-full pl-9 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-2">
                      <Filter className="w-4 h-4 text-slate-400 shrink-0" />
                      <select
                        value={condoStatusFilter}
                        onChange={(e) => setCondoStatusFilter(e.target.value as any)}
                        className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                      >
                        <option value="TODOS">Todos os Status</option>
                        <option value="ATIVOS">Apenas Ativos</option>
                        <option value="SUSPENSOS">Apenas Suspensos</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={openCreateCondoModal}
                    className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm cursor-pointer shrink-0"
                  >
                    <Plus className="w-4 h-4" />
                    Novo Condomínio
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredCondominios.map((condo) => {
                    const isAtivo = condo.ativo !== false;
                    return (
                      <div
                        key={condo.id}
                        className={`bg-white rounded-3xl border p-5 shadow-xs space-y-4 ${
                          isAtivo ? 'border-slate-200' : 'border-rose-200 bg-rose-50/20'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <h3 className="font-bold text-sm sm:text-base text-slate-900">
                                {condo.nome}
                              </h3>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  isAtivo
                                    ? 'bg-emerald-100 text-emerald-900 border-emerald-200'
                                    : 'bg-rose-100 text-rose-900 border-rose-200'
                                }`}
                              >
                                {isAtivo ? 'ATIVO' : 'SUSPENSO'}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  PLANO_BADGE_STYLE[condo.plano || 'PRO']
                                }`}
                              >
                                {condo.plano || 'PRO'}
                              </span>
                            </div>
                            <p className="text-xs text-slate-500 mt-1">{condo.endereco}</p>
                            <p className="text-[11px] text-slate-600 mt-1">
                              Código de Acesso: <strong className="font-mono text-indigo-700">{condo.codigoAcesso || '-'}</strong>
                            </p>
                          </div>
                        </div>

                        {/* Info do Síndico e Último Backup */}
                        <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200/80 text-xs space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500">Síndico Responsável:</span>
                            <strong className="text-slate-900 truncate">
                              {condo.sindicoNome || 'Sem síndico vinculado'}
                            </strong>
                          </div>
                          {condo.sindicoEmail && (
                            <div className="flex items-center justify-between gap-2 text-[11px] text-slate-600">
                              <span className="flex items-center gap-1">
                                <Mail className="w-3 h-3" /> {condo.sindicoEmail}
                              </span>
                              {condo.sindicoTelefone && (
                                <span className="flex items-center gap-1">
                                  <Phone className="w-3 h-3" /> {condo.sindicoTelefone}
                                </span>
                              )}
                            </div>
                          )}
                          <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 pt-1 border-t border-slate-200/70">
                            <span>Último backup:</span>
                            <span className="font-semibold text-slate-700">
                              {condo.ultimoBackupEm || condo.ultimoBackupData || 'Nenhum registrado'}
                            </span>
                          </div>
                        </div>

                        {/* Números do Condomínio */}
                        <div className="grid grid-cols-4 gap-2 text-center">
                          <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <p className="text-sm font-black text-slate-900">{condo.totalBlocos}</p>
                            <p className="text-[10px] text-slate-500">Blocos</p>
                          </div>
                          <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <p className="text-sm font-black text-slate-900">{condo.totalApartamentos}</p>
                            <p className="text-[10px] text-slate-500">Aptos</p>
                          </div>
                          <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <p className="text-sm font-black text-slate-900">{condo.totalMoradores}</p>
                            <p className="text-[10px] text-slate-500">Moradores</p>
                          </div>
                          <div className="bg-slate-50 rounded-xl p-2 border border-slate-100">
                            <p className={`text-sm font-black ${condo.paradasMais1Dia > 0 ? 'text-rose-700' : 'text-slate-900'}`}>
                              {condo.aguardandoRetirada}
                            </p>
                            <p className="text-[10px] text-slate-500">Pendentes</p>
                          </div>
                        </div>

                        {/* Ações */}
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setInspectingCondo(condo)}
                            className="flex-1 py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            Inspecionar
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditCondoModal(condo)}
                            className="py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTriggerCondoBackup(condo)}
                            className="py-2 px-3 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                            title="Gerar snapshot de backup imediato"
                          >
                            <DatabaseBackup className="w-3.5 h-3.5" />
                            Backup
                          </button>

                          <button
                            type="button"
                            onClick={() => setConfirmToggleCondo(condo)}
                            className={`py-2 px-3 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
                              isAtivo
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                            }`}
                          >
                            {isAtivo ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            {isAtivo ? 'Suspender' : 'Reativar'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 4: SÍNDICOS & USUÁRIOS                                     */}
            {/* ============================================================== */}
            {activeTab === 'SINDICOS_USUARIOS' && (
              <div className="space-y-4">
                <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-base text-slate-900 flex items-center gap-2">
                        <Users className="w-5 h-5 text-indigo-600" />
                        Síndicos, Porteiros e Moradores da Plataforma
                      </h2>
                      <p className="text-xs text-slate-500">
                        Controle de acesso global: bloqueie ou reative qualquer conta instantaneamente.
                      </p>
                    </div>
                    <span className="text-xs font-bold text-slate-700 bg-slate-100 px-3 py-1 rounded-xl self-start sm:self-auto">
                      {filteredUsuarios.length} conta(s)
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="text"
                        value={userSearch}
                        onChange={(e) => setUserSearch(e.target.value)}
                        placeholder="Nome, e-mail, telefone..."
                        className="w-full pl-8 pr-3 py-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                      />
                    </div>

                    <select
                      value={userRoleFilter}
                      onChange={(e) => setUserRoleFilter(e.target.value as any)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                    >
                      <option value="TODOS">Todos os Perfis</option>
                      <option value="ADMIN">Apenas Síndicos (ADMIN)</option>
                      <option value="PORTEIRO">Porteiros</option>
                      <option value="MORADOR">Moradores</option>
                    </select>

                    <select
                      value={userCondoFilter}
                      onChange={(e) => setUserCondoFilter(e.target.value)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                    >
                      <option value="TODOS">Todos os Condomínios</option>
                      {overview.condominios.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>

                    <select
                      value={userStatusFilter}
                      onChange={(e) => setUserStatusFilter(e.target.value as any)}
                      className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800"
                    >
                      <option value="TODOS">Todos os Status</option>
                      <option value="ATIVO">Apenas Ativos</option>
                      <option value="INATIVO">Apenas Bloqueados/Inativos</option>
                    </select>
                  </div>
                </div>

                <div className="bg-white rounded-3xl border border-slate-200 shadow-xs overflow-hidden divide-y divide-slate-100">
                  {filteredUsuarios.length === 0 ? (
                    <div className="p-10 text-center text-xs text-slate-500">
                      Nenhum usuário encontrado com os filtros atuais.
                    </div>
                  ) : (
                    filteredUsuarios.map((u) => {
                      const isAtivo = u.status === 'ATIVO';
                      return (
                        <div
                          key={u.id}
                          className="p-4 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/70"
                        >
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                  ROLE_BADGE_STYLE[u.role] || ROLE_BADGE_STYLE.SISTEMA
                                }`}
                              >
                                {ROLE_LABEL[u.role] || u.role}
                              </span>
                              <span className="font-bold text-sm text-slate-900">{u.nome}</span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                  isAtivo ? 'bg-emerald-100 text-emerald-900' : 'bg-rose-100 text-rose-900'
                                }`}
                              >
                                {u.status}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-600">
                              <span className="font-semibold text-indigo-700">
                                {condoNameById.get(u.condominiumId) || u.condominiumId}
                              </span>
                              <span>•</span>
                              <span>{u.email}</span>
                              {u.telefone && (
                                <>
                                  <span>•</span>
                                  <span>{u.telefone}</span>
                                </>
                              )}
                              {u.cargo && (
                                <>
                                  <span>•</span>
                                  <span>{u.cargo}</span>
                                </>
                              )}
                            </div>

                            {!isAtivo && (u.desligadoEm || u.motivoDesligamento) && (
                              <p className="text-[11px] text-rose-700 font-medium">
                                Bloqueado/Desligado {u.desligadoEm ? `em ${u.desligadoEm}` : ''}
                                {u.motivoDesligamento ? ` — Motivo: ${u.motivoDesligamento}` : ''}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setUserActionTarget(u);
                                setUserBlockReason('');
                              }}
                              className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border cursor-pointer ${
                                isAtivo
                                  ? 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
                                  : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border-emerald-200'
                              }`}
                            >
                              {isAtivo ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                              {isAtivo ? 'Bloquear Acesso' : 'Reativar Acesso'}
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* ============================================================== */}
            {/* ABA 5: CONFIGURAÇÕES (SENHA, REGRAS GLOBAIS E MANUTENÇÃO)      */}
            {/* ============================================================== */}
            {activeTab === 'CONFIGURACOES' && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Coluna Esquerda: Segurança & Troca de Senha do Super Admin */}
                <div className="lg:col-span-5 space-y-6">
                  <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
                          <KeyRound className="w-5 h-5" />
                        </div>
                        <div>
                          <h2 className="font-bold text-base text-slate-900">
                            Alterar Senha & Acesso
                          </h2>
                          <p className="text-xs text-slate-500">
                            Troque sua senha mestre, usuário ou e-mail do Super Admin.
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPasswords((v) => !v)}
                        className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 cursor-pointer"
                        title={showPasswords ? 'Ocultar senhas' : 'Mostrar senhas'}
                      >
                        {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>

                    {credFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                          credFeedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                        }`}
                      >
                        {credFeedback.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{credFeedback.text}</span>
                      </div>
                    )}

                    <form onSubmit={handleSaveCredentials} className="space-y-3.5">
                      <div>
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Nome de Exibição
                        </label>
                        <input
                          type="text"
                          required
                          value={credNome}
                          onChange={(e) => setCredNome(e.target.value)}
                          className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                            Usuário de Login
                          </label>
                          <input
                            type="text"
                            required
                            minLength={3}
                            value={credUsuario}
                            onChange={(e) => setCredUsuario(e.target.value)}
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                            E-mail do Super Admin
                          </label>
                          <input
                            type="email"
                            value={credEmail}
                            onChange={(e) => setCredEmail(e.target.value)}
                            placeholder="seu@email.com"
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                          />
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-100">
                        <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                          Senha Atual (Obrigatória para confirmar)
                        </label>
                        <input
                          type={showPasswords ? 'text' : 'password'}
                          required
                          value={credSenhaAtual}
                          onChange={(e) => setCredSenhaAtual(e.target.value)}
                          placeholder="Digite sua senha atual"
                          className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                            Nova Senha
                          </label>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={credNovaSenha}
                            onChange={(e) => setCredNovaSenha(e.target.value)}
                            placeholder="Mín. 6 caracteres"
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                            Confirmar Nova Senha
                          </label>
                          <input
                            type={showPasswords ? 'text' : 'password'}
                            value={credConfirmarNovaSenha}
                            onChange={(e) => setCredConfirmarNovaSenha(e.target.value)}
                            placeholder="Repita a nova senha"
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isSavingCreds}
                        className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-bold shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <Save className="w-4 h-4" />
                        {isSavingCreds ? 'Salvando...' : 'Atualizar Senha & Credenciais'}
                      </button>
                    </form>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-3">
                      <div className="text-[11px] text-slate-500">
                        <strong className="text-slate-700 block">Segurança de Sessões</strong>
                        Desconecta outros navegadores ou celulares onde você entrou como Super Admin.
                      </div>
                      <button
                        type="button"
                        onClick={handleRevokeOtherSessions}
                        disabled={isRevokingSessions}
                        className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {isRevokingSessions ? 'Encerrando...' : 'Encerrar Outras Sessões'}
                      </button>
                    </div>
                  </div>

                  {/* Card Manutenção, Backup Global & Exportação */}
                  <div className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-4">
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-3">
                      <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                        <DatabaseBackup className="w-5 h-5" />
                      </div>
                      <div>
                        <h3 className="font-bold text-sm text-slate-900">Backup Global & Manutenção</h3>
                        <p className="text-[11px] text-slate-500">
                          Proteção de dados e limpeza de logs antigos.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2.5">
                      <button
                        type="button"
                        onClick={handleRunGlobalBackup}
                        disabled={isRunningGlobalBackup}
                        className="w-full py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                      >
                        <DatabaseBackup className="w-4 h-4" />
                        {isRunningGlobalBackup
                          ? 'Gerando backup de todos os condomínios...'
                          : 'Gerar Backup Global de Todos os Condomínios Agora'}
                      </button>

                      <button
                        type="button"
                        onClick={handleExportGlobalJson}
                        className="w-full py-2.5 px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                        Exportar Relatório Completo da Plataforma (JSON)
                      </button>

                      {!confirmPurgeLogs ? (
                        <button
                          type="button"
                          onClick={() => setConfirmPurgeLogs(true)}
                          className="w-full py-2.5 px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          Limpar Logs de Auditoria Anteriores a {platformSettings.diasRetencaoAuditoria} Dias
                        </button>
                      ) : (
                        <div className="p-3 rounded-2xl bg-rose-50 border border-rose-200 space-y-2">
                          <p className="text-[11px] text-rose-900 font-semibold">
                            Confirmar remoção de logs com mais de {platformSettings.diasRetencaoAuditoria} dias?
                          </p>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setConfirmPurgeLogs(false)}
                              className="flex-1 py-2 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                            >
                              Cancelar
                            </button>
                            <button
                              type="button"
                              onClick={handleConfirmPurgeLogs}
                              disabled={isPurgingLogs}
                              className="flex-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                            >
                              {isPurgingLogs ? 'Limpando...' : 'Confirmar Limpeza'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Coluna Direita: Configurações Globais da Plataforma */}
                <div className="lg:col-span-7">
                  <form
                    onSubmit={handleSavePlatformSettings}
                    className="bg-white rounded-3xl border border-slate-200 p-6 shadow-xs space-y-5"
                  >
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 pb-4">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                          <Sliders className="w-5 h-5" />
                        </div>
                        <div>
                          <h2 className="font-bold text-base text-slate-900">
                            Configurações Globais da Plataforma
                          </h2>
                          <p className="text-xs text-slate-500">
                            Regras de operação, prazos de aviso, cadastros e comunicado geral.
                          </p>
                        </div>
                      </div>
                      {platformSettings.atualizadoEm && (
                        <span className="text-[10px] font-semibold text-slate-500 bg-slate-100 px-2.5 py-1 rounded-lg shrink-0">
                          Salvo: {platformSettings.atualizadoEm}
                        </span>
                      )}
                    </div>

                    {settingsFeedback && (
                      <div
                        className={`p-3 rounded-xl border text-xs font-semibold flex items-center gap-2 ${
                          settingsFeedback.type === 'success'
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-rose-50 border-rose-200 text-rose-900'
                        }`}
                      >
                        {settingsFeedback.type === 'success' ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
                        )}
                        <span>{settingsFeedback.text}</span>
                      </div>
                    )}

                    {/* Identidade & Suporte */}
                    <div className="space-y-3">
                      <h3 className="text-[11px] font-bold uppercase text-slate-500">
                        Identidade & Canais de Suporte aos Síndicos
                      </h3>
                      <div>
                        <label className="block text-[11px] font-bold text-slate-700 mb-1">
                          Nome da Plataforma
                        </label>
                        <input
                          type="text"
                          required
                          value={platformSettings.nomePlataforma}
                          onChange={(e) =>
                            setPlatformSettings((p) => ({ ...p, nomePlataforma: e.target.value }))
                          }
                          className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            WhatsApp de Suporte Oficial
                          </label>
                          <input
                            type="text"
                            value={platformSettings.suporteWhatsapp}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({ ...p, suporteWhatsapp: e.target.value }))
                            }
                            placeholder="Ex: (11) 99999-9999"
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            E-mail de Suporte Oficial
                          </label>
                          <input
                            type="email"
                            value={platformSettings.suporteEmail}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({ ...p, suporteEmail: e.target.value }))
                            }
                            placeholder="suporte@entregueiai.com.br"
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Regras Operacionais */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <h3 className="text-[11px] font-bold uppercase text-slate-500">
                        Regras de Negócio & Prazos Automáticos
                      </h3>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Plano Padrão (Novos Condos)
                          </label>
                          <select
                            value={platformSettings.planoPadraoNovosCondos}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({
                                ...p,
                                planoPadraoNovosCondos: e.target.value as 'BASICO' | 'PRO' | 'ENTERPRISE',
                              }))
                            }
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold"
                          >
                            <option value="BASICO">BÁSICO</option>
                            <option value="PRO">PRO</option>
                            <option value="ENTERPRISE">ENTERPRISE</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Aviso Encomenda Parada
                          </label>
                          <select
                            value={platformSettings.horasAvisoEncomendaParada}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({
                                ...p,
                                horasAvisoEncomendaParada: Number(e.target.value),
                              }))
                            }
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold"
                          >
                            <option value={12}>Após 12 horas</option>
                            <option value={24}>Após 24 horas (1 dia)</option>
                            <option value={48}>Após 48 horas (2 dias)</option>
                            <option value={72}>Após 72 horas (3 dias)</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Retenção da Auditoria
                          </label>
                          <select
                            value={platformSettings.diasRetencaoAuditoria}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({
                                ...p,
                                diasRetencaoAuditoria: Number(e.target.value),
                              }))
                            }
                            className="w-full p-2.5 bg-slate-50 border border-slate-300 rounded-xl text-xs font-semibold"
                          >
                            <option value={30}>30 dias</option>
                            <option value={90}>90 dias</option>
                            <option value={180}>180 dias (Padrão)</option>
                            <option value={365}>365 dias (1 ano)</option>
                          </select>
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-1">
                        <label className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={platformSettings.permitirAutoCadastroSindico}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({
                                ...p,
                                permitirAutoCadastroSindico: e.target.checked,
                              }))
                            }
                            className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
                          />
                          <div className="text-xs">
                            <strong className="text-slate-900 block">
                              Permitir auto-cadastro de novos síndicos e condomínios na tela inicial
                            </strong>
                            <span className="text-slate-500">
                              Se desmarcado, apenas você (Super Admin) poderá criar novos condomínios pelo painel.
                            </span>
                          </div>
                        </label>

                        <label className="flex items-start gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={platformSettings.backupAutomaticoGlobal}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({
                                ...p,
                                backupAutomaticoGlobal: e.target.checked,
                              }))
                            }
                            className="mt-0.5 w-4 h-4 accent-indigo-600 rounded"
                          />
                          <div className="text-xs">
                            <strong className="text-slate-900 block">
                              Manter rotina automática de backup diário habilitada
                            </strong>
                            <span className="text-slate-500">
                              Gera cópia automática diária para todos os condomínios ativos da plataforma.
                            </span>
                          </div>
                        </label>
                      </div>
                    </div>

                    {/* Comunicado Global */}
                    <div className="space-y-3 pt-3 border-t border-slate-100">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[11px] font-bold uppercase text-slate-500 flex items-center gap-1.5">
                          <Megaphone className="w-3.5 h-3.5 text-amber-600" />
                          Comunicado Global no Aplicativo
                        </h3>
                        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={platformSettings.avisoGlobalAtivo}
                            onChange={(e) =>
                              setPlatformSettings((p) => ({ ...p, avisoGlobalAtivo: e.target.checked }))
                            }
                            className="w-4 h-4 accent-indigo-600 rounded"
                          />
                          Ativar aviso no topo
                        </label>
                      </div>

                      <textarea
                        rows={2}
                        value={platformSettings.avisoGlobalMensagem}
                        onChange={(e) =>
                          setPlatformSettings((p) => ({ ...p, avisoGlobalMensagem: e.target.value }))
                        }
                        placeholder="Ex: Manutenção programada neste domingo às 22h ou aviso importante aos síndicos e portarias."
                        className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isSavingSettings}
                      className="w-full py-3.5 rounded-xl bg-slate-950 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                    >
                      <Save className="w-4 h-4" />
                      {isSavingSettings ? 'Salvando configurações...' : 'Salvar Todas as Configurações Globais'}
                    </button>
                  </form>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* ================================================================== */}
      {/* MODAL: CRIAR / EDITAR CONDOMÍNIO                                   */}
      {/* ================================================================== */}
      {showCondoModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                <Building2 className="w-5 h-5 text-indigo-600" />
                {editingCondo ? 'Editar Condomínio' : 'Cadastrar Novo Condomínio'}
              </h3>
              <button
                type="button"
                onClick={() => setShowCondoModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveCondo} className="space-y-3.5">
              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                  Nome do Condomínio *
                </label>
                <input
                  type="text"
                  required
                  value={condoFormNome}
                  onChange={(e) => setCondoFormNome(e.target.value)}
                  placeholder="Ex: Residencial Vista Verde"
                  className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                  Endereço
                </label>
                <input
                  type="text"
                  value={condoFormEndereco}
                  onChange={(e) => setCondoFormEndereco(e.target.value)}
                  placeholder="Ex: Av. Paulista, 1000 - São Paulo"
                  className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Código de Acesso
                  </label>
                  <input
                    type="text"
                    value={condoFormCodigo}
                    onChange={(e) => setCondoFormCodigo(e.target.value.toUpperCase())}
                    placeholder="Auto se vazio"
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-mono uppercase"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Plano
                  </label>
                  <select
                    value={condoFormPlano}
                    onChange={(e) => setCondoFormPlano(e.target.value as any)}
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm font-semibold"
                  >
                    <option value="BASICO">BÁSICO</option>
                    <option value="PRO">PRO</option>
                    <option value="ENTERPRISE">ENTERPRISE</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCondoModal(false)}
                  className="flex-1 py-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSavingCondo}
                  className="flex-1 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60"
                >
                  {isSavingCondo ? 'Salvando...' : editingCondo ? 'Salvar Alterações' : 'Criar Condomínio'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: CONFIRMAÇÃO SUSPENDER / REATIVAR CONDOMÍNIO                 */}
      {/* ================================================================== */}
      {confirmToggleCondo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-2 text-slate-900 font-bold text-base">
              <ShieldAlert className="w-5 h-5 text-amber-600" />
              <span>
                {confirmToggleCondo.ativo !== false ? 'Suspender Condomínio?' : 'Reativar Condomínio?'}
              </span>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {confirmToggleCondo.ativo !== false
                ? `Ao suspender "${confirmToggleCondo.nome}", ele ficará bloqueado para novos cadastros e marcado como suspenso na plataforma.`
                : `Ao reativar "${confirmToggleCondo.nome}", o condomínio voltará a operar normalmente.`}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmToggleCondo(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmToggleCondo}
                className={`flex-1 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer ${
                  confirmToggleCondo.ativo !== false
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL: BLOQUEAR / REATIVAR USUÁRIO (INCLUINDO SÍNDICOS)            */}
      {/* ================================================================== */}
      {userActionTarget && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base text-slate-900 flex items-center gap-2">
                {userActionTarget.status === 'ATIVO' ? (
                  <Lock className="w-5 h-5 text-rose-600" />
                ) : (
                  <Unlock className="w-5 h-5 text-emerald-600" />
                )}
                {userActionTarget.status === 'ATIVO'
                  ? 'Bloquear Acesso do Usuário'
                  : 'Reativar Acesso do Usuário'}
              </h3>
              <button
                type="button"
                onClick={() => setUserActionTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 text-xs space-y-1">
              <p>
                <strong>Nome:</strong> {userActionTarget.nome} ({ROLE_LABEL[userActionTarget.role] || userActionTarget.role})
              </p>
              <p>
                <strong>E-mail:</strong> {userActionTarget.email}
              </p>
              <p>
                <strong>Condomínio:</strong>{' '}
                {condoNameById.get(userActionTarget.condominiumId) || userActionTarget.condominiumId}
              </p>
            </div>

            <form onSubmit={handleConfirmUserStatusChange} className="space-y-4">
              {userActionTarget.status === 'ATIVO' ? (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Motivo do Bloqueio (Opcional)
                  </label>
                  <input
                    type="text"
                    value={userBlockReason}
                    onChange={(e) => setUserBlockReason(e.target.value)}
                    placeholder="Ex: Troca de síndico / Encerramento de contrato"
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-xs"
                  />
                  <p className="text-[11px] text-rose-700 mt-1.5">
                    A sessão do usuário será encerrada imediatamente em qualquer dispositivo conectado.
                  </p>
                </div>
              ) : (
                <p className="text-xs text-slate-600">
                  O usuário voltará a ter acesso imediato ao aplicativo com seu e-mail e senha cadastrados.
                </p>
              )}

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUserActionTarget(null)}
                  className="flex-1 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isUpdatingUserStatus}
                  className={`flex-1 py-2.5 rounded-xl text-white text-xs font-bold cursor-pointer disabled:opacity-60 ${
                    userActionTarget.status === 'ATIVO'
                      ? 'bg-rose-600 hover:bg-rose-700'
                      : 'bg-emerald-600 hover:bg-emerald-700'
                  }`}
                >
                  {isUpdatingUserStatus
                    ? 'Processando...'
                    : userActionTarget.status === 'ATIVO'
                    ? 'Confirmar Bloqueio'
                    : 'Confirmar Reativação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* MODAL DE INSPEÇÃO PROFUNDA DO CONDOMÍNIO                           */}
      {/* ================================================================== */}
      {inspectingCondo && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-slate-950 text-white flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Building2 className="w-5 h-5 text-indigo-400 shrink-0" />
                  <h3 className="font-bold text-base truncate">{inspectingCondo.nome}</h3>
                </div>
                <p className="text-[11px] text-slate-400 truncate mt-0.5">
                  {inspectingCondo.endereco} • Código: {inspectingCondo.codigoAcesso || '-'} • Plano {inspectingCondo.plano || 'PRO'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectingCondo(null)}
                className="p-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-6">
              {/* Métricas do Condomínio */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 text-center">
                  <p className="text-lg font-black text-slate-900">{inspectingCondo.totalBlocos}</p>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Blocos</p>
                </div>
                <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 text-center">
                  <p className="text-lg font-black text-slate-900">{inspectingCondo.totalApartamentos}</p>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Apartamentos</p>
                </div>
                <div className="bg-slate-50 rounded-2xl p-3 border border-slate-200 text-center">
                  <p className="text-lg font-black text-slate-900">{inspectingCondo.totalEntregas}</p>
                  <p className="text-[10px] font-bold uppercase text-slate-500">Entregas Totais</p>
                </div>
                <div className="bg-amber-50 rounded-2xl p-3 border border-amber-200 text-center">
                  <p className="text-lg font-black text-amber-900">{inspectingCondo.aguardandoRetirada}</p>
                  <p className="text-[10px] font-bold uppercase text-amber-700">Aguardando</p>
                </div>
                <div className="bg-rose-50 rounded-2xl p-3 border border-rose-200 text-center">
                  <p className="text-lg font-black text-rose-900">{inspectingCondo.paradasMais1Dia}</p>
                  <p className="text-[10px] font-bold uppercase text-rose-700">Paradas +1d</p>
                </div>
              </div>

              {/* Usuários deste Condomínio */}
              <div className="space-y-2">
                <h4 className="font-bold text-xs uppercase text-slate-500">
                  Síndico, Porteiros e Moradores ({inspectingUsers.length})
                </h4>
                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {inspectingUsers.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Nenhum usuário vinculado.</p>
                  ) : (
                    inspectingUsers.map((u) => (
                      <div key={u.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                ROLE_BADGE_STYLE[u.role] || ROLE_BADGE_STYLE.SISTEMA
                              }`}
                            >
                              {ROLE_LABEL[u.role] || u.role}
                            </span>
                            <strong className="text-slate-900 truncate">{u.nome}</strong>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                u.status === 'ATIVO'
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-rose-100 text-rose-800'
                              }`}
                            >
                              {u.status}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {u.email} {u.telefone ? `• ${u.telefone}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setUserActionTarget(u);
                            setUserBlockReason('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-[11px] font-bold shrink-0 cursor-pointer"
                        >
                          {u.status === 'ATIVO' ? 'Bloquear' : 'Reativar'}
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Últimas Entregas do Condomínio */}
              <div className="space-y-2">
                <h4 className="font-bold text-xs uppercase text-slate-500">
                  Últimas Entregas ({inspectingEntregas.length})
                </h4>
                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {inspectingEntregas.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Nenhuma entrega registrada ainda.</p>
                  ) : (
                    inspectingEntregas.map((ent) => {
                      const isOverdue =
                        ent.status === 'AGUARDANDO_RETIRADA' &&
                        Date.now() - ent.timestampChegada >= 86400000;
                      return (
                        <div key={ent.id} className="p-3 flex items-center justify-between gap-2 text-xs">
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">
                              {ent.empresaEntrega} — Apto {ent.apartamentoNumero} ({ent.moradorPrincipalNome})
                            </p>
                            <p className="text-[11px] text-slate-500">
                              Chegada: {ent.dataChegada} às {ent.horaChegada} • Porteiro: {ent.registradoPorNome}
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isOverdue && (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-900 text-[10px] font-bold">
                                +1 DIA
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                ent.status === 'AGUARDANDO_RETIRADA'
                                  ? 'bg-amber-100 text-amber-900'
                                  : ent.status === 'RETIRADA'
                                  ? 'bg-emerald-100 text-emerald-900'
                                  : 'bg-neutral-100 text-neutral-700'
                              }`}
                            >
                              {ent.status === 'AGUARDANDO_RETIRADA'
                                ? 'Aguardando'
                                : ent.status === 'RETIRADA'
                                ? 'Retirada'
                                : 'Cancelada'}
                            </span>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Ações Recentes neste Condomínio */}
              <div className="space-y-2">
                <h4 className="font-bold text-xs uppercase text-slate-500">
                  Histórico de Ações (Síndico e Equipe) ({inspectingLogs.length})
                </h4>
                <div className="border border-slate-200 rounded-2xl divide-y divide-slate-100 max-h-56 overflow-y-auto">
                  {inspectingLogs.length === 0 ? (
                    <p className="p-4 text-xs text-slate-500">Nenhuma ação auditada neste condomínio ainda.</p>
                  ) : (
                    inspectingLogs.map((log) => (
                      <div key={log.id} className="p-3 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-slate-900">
                            {log.usuarioNome} ({ROLE_LABEL[log.usuarioRole || 'SISTEMA'] || log.usuarioRole})
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {new Date(log.timestamp).toLocaleString('pt-BR')}
                          </span>
                        </div>
                        <p className="text-slate-700">{log.detalhes}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
