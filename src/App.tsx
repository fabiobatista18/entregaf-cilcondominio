import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Shield, 
  User as UserIcon, 
  LogOut, 
  Sparkles, 
  Package, 
  Clock, 
  CheckCircle2, 
  X, 
  Info,
  ChevronRight,
  Megaphone
} from 'lucide-react';
import { User, UserRole, Entrega, Condominio, PlatformSettings, SuperAdminUser } from './types';
import {
  getCurrentUser,
  logout,
  getEntregas,
  getApartamentos,
  getCondominio,
  restoreAuthenticatedSession,
  buscarCondominioPorCodigo,
  verificarSessaoAtivaUsuario,
  setSessionRevokedNotice,
  isSupabaseConfigured,
} from './services/firebase';
import { supabase } from './services/supabase';
import { ensureDailyBackup } from './services/backupService';
import { processarAvisosEncomendasParadas } from './services/overdueReminderService';
import {
  DEFAULT_PLATFORM_SETTINGS,
  fetchPublicPlatformSettings,
  logoutSuperAdmin,
  restoreSuperAdminSession,
} from './services/superAdminService';
import { PortariaView } from './components/PortariaView';
import { MoradorView } from './components/MoradorView';
import { AdminDashboard } from './components/AdminDashboard';
import { SuperAdminDashboard } from './components/SuperAdminDashboard';
import { AuthPage } from './components/AuthPage';
import { PushNotificationToast } from './components/PushNotificationToast';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

export default function App() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [superAdminUser, setSuperAdminUser] = useState<SuperAdminUser | null>(null);
  const [condominio, setCondominio] = useState<Condominio | null>(null);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);
  const [globalNoticeDismissed, setGlobalNoticeDismissed] = useState(false);
  const [isAuthChecking, setIsAuthChecking] = useState(true);
  const [openedDelivery, setOpenedDelivery] = useState<Entrega | null>(null);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [moradorAptoDesc, setMoradorAptoDesc] = useState<string>('');

  // Carregar usuário salvo / sessão autenticada e dados do condomínio
  useEffect(() => {
    let active = true;

    async function initSession() {
      try {
        const params = new URLSearchParams(window.location.search);
        const condoCodeParam = params.get('condo');
        if (condoCodeParam) {
          await buscarCondominioPorCodigo(condoCodeParam);
        }

        const [saSession, user, pubCfg] = await Promise.all([
          restoreSuperAdminSession(),
          restoreAuthenticatedSession(),
          fetchPublicPlatformSettings(),
        ]);
        if (!active) return;
        setPlatformSettings(pubCfg);
        if (saSession) {
          setSuperAdminUser(saSession);
        }
        setCurrentUser(user);
        const condo = await getCondominio();
        if (active) setCondominio(condo);
      } catch (err) {
        console.warn('Erro ao inicializar sessão:', err);
        if (active) setCurrentUser(null);
      } finally {
        if (active) setIsAuthChecking(false);
      }
    }

    initSession();

    const handleAuthChange = () => {
      const u = getCurrentUser();
      setCurrentUser((prev) => {
        if (prev?.id === u?.id && prev?.condominiumId === u?.condominiumId && prev?.role === u?.role) {
          return prev;
        }
        return u;
      });
      if (u) {
        getCondominio().then((c) => {
          if (active) setCondominio(c);
        });
      }
    };
    const handleCondoUpdate = (e: any) => {
      if (e?.detail) setCondominio(e.detail);
      else getCondominio().then((c) => {
        if (active) setCondominio(c);
      });
    };
    const handlePlatformSettingsUpdate = (e: any) => {
      if (e?.detail) {
        setPlatformSettings(e.detail);
        setGlobalNoticeDismissed(false);
      }
    };
    window.addEventListener('auth-changed', handleAuthChange);
    window.addEventListener('condominio-updated', handleCondoUpdate);
    window.addEventListener('platform-settings-updated', handlePlatformSettingsUpdate);
    return () => {
      active = false;
      window.removeEventListener('auth-changed', handleAuthChange);
      window.removeEventListener('condominio-updated', handleCondoUpdate);
      window.removeEventListener('platform-settings-updated', handlePlatformSettingsUpdate);
    };
  }, []);

  // Obter detalhes da unidade do morador logado para identificação segura
  useEffect(() => {
    if (currentUser?.role === 'MORADOR' && currentUser.apartamentoId) {
      getApartamentos().then((aptos) => {
        const found = aptos.find((a) => a.id === currentUser.apartamentoId);
        if (found) {
          setMoradorAptoDesc(`Apto ${found.numero}${found.blocoNome ? ` (${found.blocoNome})` : ''}`);
        }
      });
    } else {
      setMoradorAptoDesc('');
    }
  }, [currentUser]);

  // Rotina automática de backup diário em segundo plano (Síndico / Portaria)
  useEffect(() => {
    if (!currentUser || (currentUser.role !== 'ADMIN' && currentUser.role !== 'PORTEIRO')) {
      return;
    }
    if (platformSettings.backupAutomaticoGlobal === false) {
      return;
    }

    const bootTimer = window.setTimeout(() => {
      ensureDailyBackup(currentUser, { reason: 'BOOT' });
    }, 2500);

    const intervalId = window.setInterval(() => {
      ensureDailyBackup(currentUser, { reason: 'SCHEDULED' });
    }, 30 * 60 * 1000);

    let updateTimer: number | undefined;
    const handleDataSaved = () => {
      if (updateTimer) window.clearTimeout(updateTimer);
      updateTimer = window.setTimeout(() => {
        ensureDailyBackup(currentUser, { reason: 'DATA_SAVED' });
      }, 6000);
    };
    window.addEventListener('storage-updated', handleDataSaved);

    return () => {
      window.clearTimeout(bootTimer);
      window.clearInterval(intervalId);
      if (updateTimer) window.clearTimeout(updateTimer);
      window.removeEventListener('storage-updated', handleDataSaved);
    };
  }, [currentUser?.id, currentUser?.condominiumId, currentUser?.role, platformSettings.backupAutomaticoGlobal]);

  // Avisos recorrentes de encomendas paradas há +1 dia (param somente após assinatura de retirada no app)
  useEffect(() => {
    if (!currentUser) return;
    let active = true;

    const checkOverdue = () => {
      if (!active) return;
      processarAvisosEncomendasParadas(currentUser).catch((err) => {
        console.warn('Aviso ao verificar encomendas paradas:', err);
      });
    };

    const bootTimer = window.setTimeout(checkOverdue, 3500);
    const intervalId = window.setInterval(checkOverdue, 15 * 60 * 1000);

    return () => {
      active = false;
      window.clearTimeout(bootTimer);
      window.clearInterval(intervalId);
    };
  }, [currentUser?.id, currentUser?.condominiumId, currentUser?.role]);

  // Segurança em tempo real: derruba imediatamente qualquer sessão aberta se o funcionário for desligado/inativado
  useEffect(() => {
    if (!currentUser) return;
    let active = true;

    const verifyNow = async () => {
      const check = await verificarSessaoAtivaUsuario(currentUser);
      if (!active) return;
      if (!check.active) {
        setCurrentUser(null);
      }
    };

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        verifyNow();
      }
    };

    window.addEventListener('focus', verifyNow);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    const guardInterval = window.setInterval(verifyNow, 20000);

    let channel: ReturnType<NonNullable<typeof supabase>['channel']> | null = null;
    if (isSupabaseConfigured() && supabase) {
      try {
        channel = supabase
          .channel(`user-access-guard-${currentUser.id}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'usuarios',
              filter: `id=eq.${currentUser.id}`,
            },
            (payload) => {
              const updatedRow = (payload.new || {}) as Record<string, any>;
              if (updatedRow.status === 'INATIVO') {
                const motivo = updatedRow.motivo_desligamento
                  ? `Acesso bloqueado pelo síndico (${updatedRow.motivo_desligamento}).`
                  : 'Seu acesso foi encerrado pela administração do condomínio.';
                setSessionRevokedNotice(motivo);
                logout();
                if (active) setCurrentUser(null);
              }
            }
          )
          .subscribe();
      } catch {
        // segue com verificação periódica e por foco
      }
    }

    return () => {
      active = false;
      window.removeEventListener('focus', verifyNow);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(guardInterval);
      if (channel && supabase) {
        supabase.removeChannel(channel).catch(() => {});
      }
    };
  }, [currentUser?.id, currentUser?.condominiumId]);

  const handleLogout = () => {
    logout();
    setCurrentUser(null);
  };

  // Abrir entrega ao clicar na notificação push ou na lista
  const handleOpenDeliveryById = async (entregaId: string) => {
    const entregas = await getEntregas();
    const found = entregas.find((e) => e.id === entregaId);
    if (found) {
      setOpenedDelivery(found);
    }
  };

  const handleSuperAdminLogout = async () => {
    await logoutSuperAdmin();
    setSuperAdminUser(null);
  };

  if (isAuthChecking) {
    return (
      <div className="min-h-screen bg-neutral-900 flex items-center justify-center text-white">
        <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  // Painel exclusivo do Super Admin (separado das contas de condomínio)
  if (superAdminUser) {
    return (
      <>
        <SuperAdminDashboard
          superAdmin={superAdminUser}
          onLogout={handleSuperAdminLogout}
          onProfileUpdated={(updated) => setSuperAdminUser(updated)}
        />
        <OfflineIndicator />
      </>
    );
  }

  // Se não estiver logado, exibe tela de login e cadastro com suporte aos 3 perfis
  if (!currentUser) {
    return (
      <AuthPage
        onLoginSuccess={(user) => setCurrentUser(user)}
        onSuperAdminLoginSuccess={(sa) => setSuperAdminUser(sa)}
      />
    );
  }

  const roleBadgeStyle = {
    PORTEIRO: 'bg-blue-600 text-white',
    MORADOR: 'bg-emerald-600 text-white',
    ADMIN: 'bg-purple-600 text-white',
  }[currentUser.role];

  const roleLabel = {
    PORTEIRO: 'Portaria',
    MORADOR: 'Morador',
    ADMIN: 'Síndico',
  }[currentUser.role];

  return (
    <div className="min-h-screen bg-neutral-100 flex flex-col font-sans">
      {/* Toast de Notificação Push Realista no Topo */}
      <PushNotificationToast
        onOpenDelivery={handleOpenDeliveryById}
        currentUserId={currentUser.id}
      />

      {/* Barra Superior: Exibe EXCLUSIVAMENTE o usuário logado e sua sessão restrita */}
      <nav className="bg-neutral-950 text-white px-3 sm:px-4 py-2.5 text-xs flex items-center justify-between gap-3 border-b border-neutral-800 z-40">
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {/* Marca / Identidade do Condomínio */}
          <div className="flex items-center gap-2 pr-2 border-r border-neutral-800">
            {condominio?.logoUrl ? (
              <img
                src={condominio.logoUrl}
                alt={condominio.nome || 'Logo'}
                className="w-6 h-6 rounded-md object-cover border border-neutral-700 bg-white shrink-0"
              />
            ) : (
              <div className="w-6 h-6 rounded-md bg-blue-600/30 border border-blue-500/40 flex items-center justify-center shrink-0">
                <Building2 className="w-3.5 h-3.5 text-blue-400" />
              </div>
            )}
            <span className="hidden md:inline font-bold text-neutral-300 text-xs truncate max-w-[150px]">
              {condominio?.nome || 'Condomínio'}
            </span>
          </div>

          {/* Identificação única e exclusiva de quem fez o login */}
          <div className="flex items-center gap-2 bg-neutral-900 px-3 py-1.5 rounded-xl border border-neutral-800">
            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 ${roleBadgeStyle}`}>
              {currentUser.role === 'PORTEIRO' && <Shield className="w-3 h-3" />}
              {currentUser.role === 'MORADOR' && <UserIcon className="w-3 h-3" />}
              {currentUser.role === 'ADMIN' && <Building2 className="w-3 h-3" />}
              {roleLabel}
            </span>

            <span className="font-bold text-neutral-100 truncate text-xs sm:text-sm">
              {currentUser.nome}
            </span>

            {/* Informações complementares da unidade ou do cargo do usuário logado */}
            {currentUser.role === 'MORADOR' && moradorAptoDesc && (
              <span className="hidden sm:inline text-neutral-400 font-medium text-xs border-l border-neutral-700 pl-2">
                {moradorAptoDesc}
              </span>
            )}

            {currentUser.role === 'PORTEIRO' && currentUser.turno && (
              <span className="hidden sm:inline text-neutral-400 font-medium text-xs border-l border-neutral-700 pl-2">
                Turno: {currentUser.turno}
              </span>
            )}

            {currentUser.role === 'ADMIN' && (
              <span className="hidden sm:inline text-neutral-400 font-medium text-xs border-l border-neutral-700 pl-2">
                Painel Administrativo
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" />

          {/* Botão para Encerrar Sessão com Segurança */}
          <button
            type="button"
            onClick={handleLogout}
            className="px-3 py-1.5 text-neutral-300 hover:text-white font-semibold rounded-xl flex items-center gap-1.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-800 transition-colors cursor-pointer"
            title="Encerrar sessão com segurança"
          >
            <LogOut className="w-3.5 h-3.5 text-rose-400" />
            <span className="text-xs">Sair da Conta</span>
          </button>

          <button
            type="button"
            onClick={() => setShowInfoModal(true)}
            className="p-1.5 text-neutral-400 hover:text-blue-400 rounded-lg hover:bg-neutral-800 transition-colors cursor-pointer"
            title="Instruções de uso do aplicativo"
          >
            <Info className="w-4 h-4" />
          </button>
        </div>
      </nav>

      {/* Comunicado Global configurado pelo Super Admin */}
      {platformSettings.avisoGlobalAtivo && platformSettings.avisoGlobalMensagem && !globalNoticeDismissed && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 text-xs text-amber-950 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Megaphone className="w-4 h-4 text-amber-600 shrink-0" />
            <span className="font-semibold truncate sm:whitespace-normal">
              {platformSettings.avisoGlobalMensagem}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setGlobalNoticeDismissed(true)}
            className="p-1 text-amber-700 hover:bg-amber-100 rounded-lg shrink-0 cursor-pointer"
            title="Fechar aviso"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Renderização Condicional da Tela Baseada no Perfil */}
      <div className="flex-1">
        {currentUser.role === 'PORTEIRO' && (
          <PortariaView
            currentUser={currentUser}
            onOpenDeliveryDetail={(del) => setOpenedDelivery(del)}
          />
        )}

        {currentUser.role === 'MORADOR' && (
          <MoradorView
            currentUser={currentUser}
            initialSelectedDeliveryId={openedDelivery?.id}
          />
        )}

        {currentUser.role === 'ADMIN' && (
          <AdminDashboard currentUser={currentUser} />
        )}
      </div>

      {/* Modal de Detalhes da Encomenda Aberta Globalmente */}
      {openedDelivery && currentUser.role !== 'MORADOR' && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-neutral-900 text-base flex items-center gap-2">
                <Package className="w-5 h-5 text-blue-600" />
                {openedDelivery.empresaEntrega}
              </h3>
              <button
                type="button"
                onClick={() => setOpenedDelivery(null)}
                className="p-1 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="relative rounded-2xl overflow-hidden aspect-4/3 bg-neutral-900 border border-neutral-200">
              <img
                src={openedDelivery.fotoUrl}
                alt="Foto da encomenda"
                className="w-full h-full object-cover"
              />
            </div>

            <div className="space-y-2 text-xs text-neutral-700 bg-neutral-50 p-3.5 rounded-2xl border border-neutral-200">
              <div className="flex justify-between">
                <span className="text-neutral-500">Apartamento:</span>
                <strong>
                  {openedDelivery.blocoNome ? `${openedDelivery.blocoNome} - ` : ''}
                  Apto {openedDelivery.apartamentoNumero}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Morador:</span>
                <strong>{openedDelivery.moradorPrincipalNome}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Horário de Chegada:</span>
                <span>{openedDelivery.dataChegada} às {openedDelivery.horaChegada}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Registrado por:</span>
                <span>{openedDelivery.registradoPorNome}</span>
              </div>
              <div className="flex justify-between items-center pt-2 border-t border-neutral-200">
                <span className="text-neutral-500">Status:</span>
                <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${
                  openedDelivery.status === 'AGUARDANDO_RETIRADA'
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-emerald-100 text-emerald-900'
                }`}>
                  {openedDelivery.status === 'AGUARDANDO_RETIRADA' ? 'Aguardando Retirada' : 'Retirada'}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setOpenedDelivery(null)}
              className="w-full py-3 bg-neutral-900 text-white rounded-xl text-xs font-bold hover:bg-neutral-800"
            >
              Fechar
            </button>
          </div>
        </div>
      )}

      {/* Modal Informativo com Guia Completo e Arquitetura */}
      {showInfoModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2 text-blue-600 font-bold">
                <Building2 className="w-5 h-5" />
                <span>Entrega Fácil Condomínio</span>
              </div>
              <button
                type="button"
                onClick={() => setShowInfoModal(false)}
                className="p-1 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-neutral-700 space-y-3 leading-relaxed">
              <h4 className="font-bold text-sm text-neutral-900">Como Funciona o Fluxo:</h4>
              <ol className="list-decimal list-inside space-y-1.5 pl-1">
                <li>
                  <strong>Portaria:</strong> Clica em <em>"+ NOVA ENTREGA"</em> ou <em>"LER CÓDIGO DE BARRAS"</em>, seleciona ou lê o apartamento (o morador já aparece na hora) e confirma o registro.
                </li>
                <li>
                  <strong>Aviso Imediato:</strong> O morador recebe o aviso no celular (e no WhatsApp configurado) informando que a encomenda chegou na portaria.
                </li>
                <li>
                  <strong>Morador:</strong> Acessa com sua conta própria no celular, visualiza a foto da encomenda e acompanha ou confirma a retirada na portaria com assinatura digital.
                </li>
                <li>
                  <strong>Síndico / Admin:</strong> Gerencia blocos e apartamentos organizados por pasta, moradores, porteiros, histórico completo e métricas do condomínio.
                </li>
              </ol>

              <h4 className="font-bold text-sm text-neutral-900 pt-2 border-t border-neutral-100">
                Segurança & Multi-Condomínio:
              </h4>
              <p>
                Cada condomínio opera em ambiente totalmente isolado (<code>condominium_id</code>) com autenticação por e-mail/senha, controle de acesso por perfil (Síndico, Portaria e Morador) e armazenamento seguro na nuvem.
              </p>
            </div>

            <button
              type="button"
              onClick={() => setShowInfoModal(false)}
              className="w-full py-3 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 shadow-md"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
      <OfflineIndicator />
    </div>
  );
}
