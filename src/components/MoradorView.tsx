import React, { useState, useEffect, useMemo } from 'react';
import { 
  Package, 
  Clock, 
  Calendar, 
  CheckCircle2, 
  X, 
  ChevronRight, 
  Building2, 
  Bell, 
  ShieldCheck, 
  AlertCircle,
  AlertTriangle,
  Camera,
  PenLine,
  FileCheck2
} from 'lucide-react';
import { User, Entrega, PushNotification, Condominio } from '../types';
import {
  getEntregas,
  confirmarRetirada,
  getNotificacoes,
  marcarNotificacaoLida,
  getCondominio,
  getApartamentos,
} from '../services/firebase';
import {
  isEntregaParadaMaisDeUmDia,
  getTempoParadaLabel,
} from '../services/overdueReminderService';
import { SignaturePad } from './SignaturePad';

interface MoradorViewProps {
  currentUser: User;
  initialSelectedDeliveryId?: string | null;
}

export const MoradorView: React.FC<MoradorViewProps> = ({
  currentUser,
  initialSelectedDeliveryId,
}) => {
  const [condominio, setCondominio] = useState<Condominio | null>(null);
  const [unidadeLabel, setUnidadeLabel] = useState<string>('');
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [notificacoes, setNotificacoes] = useState<PushNotification[]>([]);
  const [selectedEntrega, setSelectedEntrega] = useState<Entrega | null>(null);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [assinaturaRetirada, setAssinaturaRetirada] = useState<string | null>(null);
  const [isConfirming, setIsConfirming] = useState(false);
  const [confirmError, setConfirmError] = useState('');
  const [activeTab, setActiveTab] = useState<'DISPONIVEIS' | 'HISTORICO'>('DISPONIVEIS');
  const [pushStatus] = useState<'granted' | 'default' | 'denied' | 'unsupported'>(() => {
    if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
    return Notification.permission;
  });

  const loadData = async () => {
    try {
      const [allEntregas, condo, aptos] = await Promise.all([
        getEntregas(),
        getCondominio(),
        getApartamentos(),
      ]);
      setCondominio(condo);

      const aptoUser = currentUser.apartamentoId
        ? aptos.find((a) => a.id === currentUser.apartamentoId)
        : undefined;
      if (aptoUser) {
        setUnidadeLabel(
          `Apto ${aptoUser.numero}${aptoUser.blocoNome ? ` • ${aptoUser.blocoNome}` : ''}`
        );
      }

      // Filtrar entregas deste morador / apartamento
      const moradorEntregas = allEntregas.filter((e) => {
        const isSameApto = currentUser.apartamentoId && e.apartamentoId === currentUser.apartamentoId;
        const isLinkedMorador = e.moradorIds?.includes(currentUser.id);
        return isSameApto || isLinkedMorador;
      });
      setEntregas(moradorEntregas);

      const notifs = await getNotificacoes(currentUser.id);
      setNotificacoes(notifs);

      // Se passou id inicial (por exemplo via push toast), abre direto
      if (initialSelectedDeliveryId) {
        const target = moradorEntregas.find((e) => e.id === initialSelectedDeliveryId);
        if (target) setSelectedEntrega(target);
      }
    } catch (err) {
      console.error('Erro ao carregar dados do morador:', err);
    }
  };

  useEffect(() => {
    loadData();
    const handleStorageUpdate = () => loadData();
    window.addEventListener('storage-updated', handleStorageUpdate);
    return () => window.removeEventListener('storage-updated', handleStorageUpdate);
  }, [currentUser, initialSelectedDeliveryId]);

  // Encomendas aguardando retirada vs histórico
  const entregasDisponiveis = useMemo(
    () => entregas.filter((e) => e.status === 'AGUARDANDO_RETIRADA'),
    [entregas]
  );

  const entregasHistorico = useMemo(
    () => entregas.filter((e) => e.status === 'RETIRADA' || e.status === 'CANCELADA'),
    [entregas]
  );

  const entregasParadas = useMemo(
    () => entregasDisponiveis.filter((e) => isEntregaParadaMaisDeUmDia(e)),
    [entregasDisponiveis]
  );

  // Ação de confirmar retirada com assinatura digital obrigatória no app
  const handleConfirmarRetirada = async () => {
    if (!selectedEntrega || isConfirming) return;
    if (!assinaturaRetirada) {
      setConfirmError('Assine na tela antes de confirmar a retirada para encerrar as notificações.');
      return;
    }
    setIsConfirming(true);
    setConfirmError('');
    try {
      const updated = await confirmarRetirada(
        selectedEntrega.id,
        {
          id: currentUser.id,
          nome: currentUser.nome,
        },
        assinaturaRetirada
      );
      setSelectedEntrega(updated);
      setAssinaturaRetirada(null);
      setShowConfirmModal(false);
      await loadData();
    } catch (err) {
      console.error('Erro ao confirmar retirada:', err);
      setConfirmError(
        err instanceof Error ? err.message : 'Não foi possível confirmar a retirada. Tente novamente.'
      );
    } finally {
      setIsConfirming(false);
    }
  };

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 pb-20">
      {/* Topo do Morador */}
      <header className="bg-white border-b border-neutral-200 px-4 pt-6 pb-5 sticky top-0 z-30 shadow-xs">
        <div className="max-w-md mx-auto">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-semibold text-neutral-500 uppercase tracking-wider block">
                {condominio?.nome || 'Condomínio Residencial'}
              </span>
              <h1 className="text-2xl font-bold text-neutral-900 tracking-tight">
                Olá, {currentUser.nome.split(' ')[0]}!
              </h1>
            </div>

            <div className="bg-blue-50 border border-blue-200 px-3 py-1 rounded-xl text-right">
              <span className="text-[10px] uppercase font-bold text-blue-600 block">Sua Unidade</span>
              <span className="text-sm font-black text-blue-900">
                {unidadeLabel || (entregas[0]?.apartamentoNumero ? `Apto ${entregas[0].apartamentoNumero}` : 'Morador')}
              </span>
            </div>
          </div>

          {/* Banner de Notificação Push */}
          <div
            className={`mt-3 border rounded-xl p-2.5 flex items-center justify-between text-xs ${
              pushStatus === 'denied'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <div
                className={`w-2 h-2 rounded-full ${
                  pushStatus === 'denied' ? 'bg-amber-500' : 'bg-emerald-500 animate-ping'
                }`}
              />
              <span>
                {pushStatus === 'granted'
                  ? 'Notificações push ativadas neste aparelho'
                  : pushStatus === 'denied'
                  ? 'Notificações bloqueadas no navegador — avisos seguem dentro do app'
                  : 'Avisos de encomendas ativos dentro do aplicativo'}
              </span>
            </div>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-md shrink-0 ${
                pushStatus === 'denied'
                  ? 'bg-amber-100 text-amber-800'
                  : 'bg-emerald-100 text-emerald-700'
              }`}
            >
              {pushStatus === 'denied' ? 'Só no app' : 'Conectado'}
            </span>
          </div>

          {/* Tabs: Disponíveis vs Histórico */}
          <div className="flex gap-2 mt-4 p-1 bg-neutral-100 rounded-xl">
            <button
              type="button"
              onClick={() => setActiveTab('DISPONIVEIS')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'DISPONIVEIS'
                  ? 'bg-white text-blue-700 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              Aguardando Retirada
              {entregasDisponiveis.length > 0 && (
                <span className="w-4 h-4 rounded-full bg-amber-500 text-white text-[10px] flex items-center justify-center font-bold">
                  {entregasDisponiveis.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('HISTORICO')}
              className={`flex-1 py-2 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-1.5 ${
                activeTab === 'HISTORICO'
                  ? 'bg-white text-neutral-800 shadow-xs'
                  : 'text-neutral-600 hover:text-neutral-900'
              }`}
            >
              <Clock className="w-3.5 h-3.5" />
              Histórico ({entregasHistorico.length})
            </button>
          </div>
        </div>
      </header>

      {/* Lista de Encomendas do Morador */}
      <main className="max-w-md mx-auto px-4 pt-5 space-y-4">
        {activeTab === 'DISPONIVEIS' && entregasParadas.length > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 shadow-xs flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div className="text-xs text-rose-900 space-y-1">
              <div className="font-bold text-sm text-rose-950">
                {entregasParadas.length === 1
                  ? 'Você tem 1 encomenda parada há mais de 1 dia!'
                  : `Você tem ${entregasParadas.length} encomendas paradas há mais de 1 dia!`}
              </div>
              <p className="leading-relaxed text-rose-800">
                Os avisos diários continuam ativos até que a retirada seja feita e confirmada com{' '}
                <strong>assinatura digital no aplicativo</strong>.
              </p>
            </div>
          </div>
        )}

        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold tracking-wide text-neutral-700 uppercase">
            {activeTab === 'DISPONIVEIS' ? 'Suas entregas na portaria' : 'Histórico de recebidas'}
          </h2>
          <span className="text-xs text-neutral-500">
            {activeTab === 'DISPONIVEIS' ? entregasDisponiveis.length : entregasHistorico.length} encomenda(s)
          </span>
        </div>

        {activeTab === 'DISPONIVEIS' && entregasDisponiveis.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center border border-neutral-200 shadow-xs">
            <div className="w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 mx-auto flex items-center justify-center mb-3">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-neutral-800 text-base">Tudo retirado!</h3>
            <p className="text-xs text-neutral-500 mt-1 max-w-xs mx-auto">
              Você não possui nenhuma encomenda aguardando retirada na portaria neste momento.
            </p>
          </div>
        ) : activeTab === 'HISTORICO' && entregasHistorico.length === 0 ? (
          <div className="bg-white rounded-3xl p-8 text-center border border-neutral-200 shadow-xs">
            <div className="w-14 h-14 rounded-full bg-neutral-100 text-neutral-400 mx-auto flex items-center justify-center mb-3">
              <Clock className="w-7 h-7" />
            </div>
            <h3 className="font-bold text-neutral-800 text-base">Nenhum histórico ainda</h3>
            <p className="text-xs text-neutral-500 mt-1">
              As encomendas retiradas aparecerão aqui para sua consulta.
            </p>
          </div>
        ) : (
          (activeTab === 'DISPONIVEIS' ? entregasDisponiveis : entregasHistorico).map((entrega) => {
            const isAguardando = entrega.status === 'AGUARDANDO_RETIRADA';
            const isParada = isEntregaParadaMaisDeUmDia(entrega);
            const paradaLabel = getTempoParadaLabel(entrega);
            return (
              /* Cartão de Encomenda conforme especificação do usuário */
              <div
                key={entrega.id}
                className={`bg-white rounded-3xl p-5 shadow-sm transition-all space-y-4 ${
                  isParada
                    ? 'border-2 border-rose-300 ring-1 ring-rose-100'
                    : 'border border-neutral-200/80 hover:border-neutral-300'
                }`}
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="text-lg">📦</span>
                    <span
                      className={`text-xs font-bold uppercase tracking-wider ${
                        isParada ? 'text-rose-600' : 'text-amber-600'
                      }`}
                    >
                      {isParada
                        ? 'RETIRADA PENDENTE'
                        : isAguardando
                        ? 'NOVA ENTREGA'
                        : 'ENTREGA RETIRADA'}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {isParada && (
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-rose-100 text-rose-800 border border-rose-200 flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {paradaLabel}
                      </span>
                    )}
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        isAguardando
                          ? 'bg-amber-100 text-amber-900 animate-pulse'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {isAguardando ? '🟠 Aguardando retirada' : '🟢 Retirada'}
                    </span>
                  </div>
                </div>

                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-xl font-bold text-neutral-900">
                      {entrega.empresaEntrega}
                    </h3>
                    <p className="text-xs font-medium text-neutral-600 mt-0.5">
                      Apartamento {entrega.apartamentoNumero}
                      {entrega.blocoNome ? ` • ${entrega.blocoNome}` : ''}
                    </p>
                    <p className="text-xs text-neutral-500 mt-2 flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5 text-neutral-400" />
                      Chegou {entrega.dataChegada} às {entrega.horaChegada}
                    </p>
                  </div>

                  {/* Thumbnail com foto */}
                  <div 
                    onClick={() => setSelectedEntrega(entrega)}
                    className="w-16 h-16 rounded-2xl bg-neutral-100 overflow-hidden shrink-0 border border-neutral-200 cursor-pointer"
                  >
                    <img
                      src={entrega.fotoUrl}
                      alt="Miniatura"
                      className="w-full h-full object-cover"
                    />
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setSelectedEntrega(entrega)}
                  className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold tracking-wider uppercase flex items-center justify-center gap-2 shadow-xs transition-transform active:scale-[0.99]"
                >
                  [ VER ENCOMENDA ]
                </button>
              </div>
            );
          })
        )}
      </main>

      {/* ====================================================================== */}
      {/* TELA / MODAL DE DETALHES DA ENCOMENDA (Item 5 da especificação) */}
      {/* ====================================================================== */}
      {selectedEntrega && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
            {/* Header */}
            <div className="p-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="font-bold text-neutral-900 text-base flex items-center gap-2">
                <Package className="w-5 h-5 text-blue-600" />
                Detalhes da Encomenda
              </h3>
              <button
                type="button"
                onClick={() => setSelectedEntrega(null)}
                className="p-1 rounded-lg text-neutral-400 hover:text-neutral-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Conteúdo com Foto Grande */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {/* Foto grande da encomenda */}
              <div className="relative rounded-2xl overflow-hidden bg-neutral-950 aspect-4/3 shadow-md border border-neutral-200">
                <img
                  src={selectedEntrega.fotoUrl}
                  alt={`Encomenda ${selectedEntrega.empresaEntrega}`}
                  className="w-full h-full object-cover"
                />
                <span className="absolute bottom-2 left-2 bg-black/70 text-white text-[11px] px-2.5 py-1 rounded-lg backdrop-blur-xs font-medium">
                  Foto registrada na portaria
                </span>
              </div>

              {/* Informações detalhadas */}
              <div className="bg-neutral-50 rounded-2xl p-4 space-y-3 border border-neutral-200/80">
                <div>
                  <span className="text-xs font-semibold text-neutral-500 uppercase block">
                    Empresa:
                  </span>
                  <span className="text-lg font-bold text-neutral-900">
                    {selectedEntrega.empresaEntrega}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-200">
                  <div>
                    <span className="text-xs font-semibold text-neutral-500 uppercase block">
                      Apartamento:
                    </span>
                    <span className="text-sm font-bold text-neutral-800">
                      {selectedEntrega.blocoNome ? `${selectedEntrega.blocoNome} - ` : ''}
                      Apto {selectedEntrega.apartamentoNumero}
                    </span>
                  </div>

                  <div>
                    <span className="text-xs font-semibold text-neutral-500 uppercase block">
                      Status:
                    </span>
                    <span
                      className={`text-xs font-bold px-2 py-0.5 rounded-full inline-block mt-0.5 ${
                        selectedEntrega.status === 'AGUARDANDO_RETIRADA'
                          ? 'bg-amber-100 text-amber-900'
                          : 'bg-emerald-100 text-emerald-900'
                      }`}
                    >
                      {selectedEntrega.status === 'AGUARDANDO_RETIRADA'
                        ? 'AGUARDANDO RETIRADA'
                        : 'RETIRADA'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-2 border-t border-neutral-200">
                  <div>
                    <span className="text-xs font-semibold text-neutral-500 uppercase block">
                      Data:
                    </span>
                    <span className="text-sm font-semibold text-neutral-700">
                      {selectedEntrega.dataChegada}
                    </span>
                  </div>

                  <div>
                    <span className="text-xs font-semibold text-neutral-500 uppercase block">
                      Horário:
                    </span>
                    <span className="text-sm font-semibold text-neutral-700">
                      {selectedEntrega.horaChegada}
                    </span>
                  </div>
                </div>

                {selectedEntrega.status === 'RETIRADA' && (
                  <div className="pt-2 border-t border-neutral-200 bg-emerald-50/50 p-2.5 rounded-xl text-xs text-emerald-900 space-y-1.5">
                    <span className="font-bold flex items-center gap-1 text-emerald-800">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Encomenda Retirada
                    </span>
                    <div>Retirada em: {selectedEntrega.dataRetirada} às {selectedEntrega.horaRetirada}</div>
                    <div>Confirmada por: {selectedEntrega.retiradoPorNome || currentUser.nome}</div>
                    {selectedEntrega.assinaturaUrl && (
                      <div className="pt-1.5">
                        <span className="text-[11px] font-semibold text-emerald-800 flex items-center gap-1 mb-1">
                          <FileCheck2 className="w-3.5 h-3.5" /> Assinatura registrada:
                        </span>
                        <img
                          src={selectedEntrega.assinaturaUrl}
                          alt="Assinatura de retirada"
                          className="w-full max-h-24 object-contain bg-white rounded-lg border border-emerald-200 p-1"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>

              {isEntregaParadaMaisDeUmDia(selectedEntrega) && (
                <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3 text-xs text-rose-900 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="block">{getTempoParadaLabel(selectedEntrega)} na portaria</strong>
                    <span>
                      Os lembretes continuam diariamente até que você retire e assine a confirmação abaixo.
                    </span>
                  </div>
                </div>
              )}

              {/* Botão de Confirmar Retirada */}
              {selectedEntrega.status === 'AGUARDANDO_RETIRADA' ? (
                <button
                  type="button"
                  onClick={() => {
                    setAssinaturaRetirada(null);
                    setConfirmError('');
                    setShowConfirmModal(true);
                  }}
                  className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base rounded-2xl shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                >
                  <PenLine className="w-5 h-5" />
                  ASSINAR E CONFIRMAR RETIRADA
                </button>
              ) : (
                <div className="p-3 bg-neutral-100 rounded-xl text-center text-xs text-neutral-600 font-medium">
                  Esta encomenda já foi entregue e arquivada em seu histórico.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL DE CONFIRMAÇÃO DE RETIRADA COM ASSINATURA DIGITAL OBRIGATÓRIA */}
      {/* ====================================================================== */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-60 bg-black/75 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl space-y-4 max-h-[94vh] overflow-y-auto animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <PenLine className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">Assinar e Confirmar Retirada</h3>
                  <p className="text-xs text-neutral-500">
                    {selectedEntrega?.empresaEntrega} • Apto {selectedEntrega?.apartamentoNumero}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="p-1.5 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-neutral-600">
              Para encerrar as notificações desta encomenda, assine no quadro abaixo confirmando o recebimento:
            </p>

            <SignaturePad onSignatureChange={setAssinaturaRetirada} />

            {!assinaturaRetirada && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                A assinatura na tela é obrigatória para confirmar a retirada e parar os avisos diários.
              </p>
            )}

            {confirmError && (
              <div className="text-xs font-semibold text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-xl">
                {confirmError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="flex-1 py-3 px-4 border border-neutral-300 rounded-xl text-neutral-700 font-bold hover:bg-neutral-50 text-sm"
              >
                CANCELAR
              </button>
              <button
                type="button"
                disabled={!assinaturaRetirada || isConfirming}
                onClick={handleConfirmarRetirada}
                className="flex-1 py-3 px-4 bg-emerald-600 disabled:opacity-50 disabled:pointer-events-none text-white rounded-xl font-bold hover:bg-emerald-700 shadow-md shadow-emerald-200 text-sm flex items-center justify-center gap-1.5"
              >
                {isConfirming ? 'SALVANDO...' : 'CONFIRMAR RETIRADA'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
