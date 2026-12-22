import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Plus, 
  Search, 
  Package, 
  CheckCircle2, 
  Clock, 
  Building2, 
  User as UserIcon, 
  Camera, 
  X, 
  Filter, 
  ArrowLeft,
  ChevronRight,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  Truck,
  Sparkles,
  ScanBarcode,
  PenLine,
  FileCheck2,
  MessageCircle,
  ExternalLink,
  Copy,
  Check
} from 'lucide-react';
import { User, Condominio, Bloco, Apartamento, Entrega } from '../types';
import { 
  getEntregas, 
  registrarNovaEntrega, 
  confirmarRetirada, 
  getCondominio, 
  getBlocos, 
  getApartamentos, 
  getMoradores, 
  buscarApartamentoEMoradoresNoBanco,
  buscarMoradoresPorApartamentoIdNoBanco,
  NovaEntregaInput 
} from '../services/firebase';
import {
  MENSAGEM_PADRAO_RETIRADA,
  WhatsAppRecipientSummary,
  formatWhatsAppNumber,
  buildWhatsAppUrl,
  buildWhatsAppLembreteParada,
  triggerWhatsAppLink,
  prepareWhatsAppWindow,
  closePreparedWhatsAppWindow,
} from '../utils/whatsapp';
import {
  isEntregaParadaMaisDeUmDia,
  getDiasParada,
  getTempoParadaLabel,
} from '../services/overdueReminderService';
import { CameraCapture } from './CameraCapture';
import { BarcodeScannerModal } from './BarcodeScannerModal';
import { SignaturePad } from './SignaturePad';
import { MotoristaCadastroModal } from './MotoristaCadastroModal';

interface PortariaViewProps {
  currentUser: User;
  onOpenDeliveryDetail?: (delivery: Entrega) => void;
}

const EMPRESAS_ENTREGA = [
  { name: 'Mercado Livre', icon: '🟡', cor: 'bg-amber-100 text-amber-900 border-amber-300' },
  { name: 'Shopee', icon: '🟠', cor: 'bg-orange-100 text-orange-900 border-orange-300' },
  { name: 'Amazon', icon: '📦', cor: 'bg-slate-100 text-slate-900 border-slate-300' },
  { name: 'Correios', icon: '📬', cor: 'bg-yellow-100 text-yellow-900 border-yellow-300' },
  { name: 'iFood', icon: '🍔', cor: 'bg-red-100 text-red-900 border-red-300' },
  { name: 'Magazine Luiza', icon: '💙', cor: 'bg-blue-100 text-blue-900 border-blue-300' },
  { name: 'Shein', icon: '👗', cor: 'bg-pink-100 text-pink-900 border-pink-300' },
  { name: 'Temu', icon: '🟧', cor: 'bg-orange-50 text-orange-800 border-orange-200' },
  { name: 'Transportadora', icon: '🚚', cor: 'bg-purple-100 text-purple-900 border-purple-300' },
  { name: 'Delivery', icon: '🛵', cor: 'bg-emerald-100 text-emerald-900 border-emerald-300' },
  { name: 'Outra', icon: '🏷️', cor: 'bg-neutral-100 text-neutral-800 border-neutral-300' },
];

export const PortariaView: React.FC<PortariaViewProps> = ({ currentUser, onOpenDeliveryDetail }) => {
  // Dados principais
  const [condominio, setCondominio] = useState<Condominio | null>(null);
  const [blocos, setBlocos] = useState<Bloco[]>([]);
  const [apartamentos, setApartamentos] = useState<Apartamento[]>([]);
  const [moradores, setMoradores] = useState<User[]>([]);
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Filtros da lista
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'TODAS' | 'AGUARDANDO_RETIRADA' | 'PARADAS_1DIA' | 'RETIRADA'>('AGUARDANDO_RETIRADA');
  const [dateFilter, setDateFilter] = useState<'TODOS' | 'HOJE' | 'ONTEM' | '7DIAS'>('TODOS');
  const [cobrarFeedback, setCobrarFeedback] = useState<string>('');

  // Modal / Wizard de Nova Entrega
  const [isWizardOpen, setIsWizardOpen] = useState(false);
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1); // 1: Bloco/Apto, 2: Empresa, 3: Câmera, 4: Revisão
  const [selectedBlocoId, setSelectedBlocoId] = useState<string>('');
  const [selectedApartamento, setSelectedApartamento] = useState<Apartamento | null>(null);
  const [selectedEmpresa, setSelectedEmpresa] = useState<string>('');
  const [customEmpresa, setCustomEmpresa] = useState<string>('');
  const [fotoUrl, setFotoUrl] = useState<string>('');
  const [observacao, setObservacao] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [whatsappCopied, setWhatsappCopied] = useState(false);
  const [submitWhatsAppSummary, setSubmitWhatsAppSummary] = useState<{
    whatsappUrl?: string;
    whatsappPhone?: string;
    whatsappMessage?: string;
    whatsappAutoOpened?: boolean;
    whatsappRecipients: WhatsAppRecipientSummary[];
  } | null>(null);

  // Modal de confirmação de retirada com assinatura pela portaria
  const [entregaParaRetirada, setEntregaParaRetirada] = useState<Entrega | null>(null);
  const [assinaturaRetirada, setAssinaturaRetirada] = useState<string | null>(null);
  const [nomeRetirante, setNomeRetirante] = useState<string>('');
  const [isConfirmingRetirada, setIsConfirmingRetirada] = useState(false);
  const [retiradaError, setRetiradaError] = useState('');
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Modal para consultar assinatura já salva no banco de dados
  const [entregaAssinaturaConsulta, setEntregaAssinaturaConsulta] = useState<Entrega | null>(null);

  // Modal do leitor de código de barras
  const [isBarcodeScannerOpen, setIsBarcodeScannerOpen] = useState(false);

  // Modal de cadastro e consulta de motorista
  const [isMotoristaModalOpen, setIsMotoristaModalOpen] = useState(false);

  // Carregar dados
  const loadData = async () => {
    try {
      const [c, b, a, m, e] = await Promise.all([
        getCondominio(),
        getBlocos(),
        getApartamentos(),
        getMoradores(),
        getEntregas(),
      ]);
      setCondominio(c);
      setBlocos(b);
      setApartamentos(a);
      setMoradores(m);
      setEntregas(e);
      if (b.length > 0 && !selectedBlocoId) {
        setSelectedBlocoId(b[0].id);
      }
    } catch (err) {
      console.error('Erro ao carregar dados da portaria:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const handleStorageUpdate = () => loadData();
    window.addEventListener('storage-updated', handleStorageUpdate);
    return () => {
      window.removeEventListener('storage-updated', handleStorageUpdate);
      if (autoCloseTimerRef.current) {
        clearTimeout(autoCloseTimerRef.current);
      }
    };
  }, []);

  // Moradores vinculados ao apartamento selecionado
  const moradoresDoApto = useMemo(() => {
    if (!selectedApartamento) return [];
    return moradores.filter((m) => m.apartamentoId === selectedApartamento.id);
  }, [selectedApartamento, moradores]);

  const moradorPrincipal = useMemo(() => {
    if (moradoresDoApto.length === 0) return null;
    return moradoresDoApto.find((m) => m.isPrincipal) || moradoresDoApto[0];
  }, [moradoresDoApto]);

  // Apartamentos filtrados por bloco
  const apartamentosDisponiveis = useMemo(() => {
    if (!condominio?.possuiBlocos || !selectedBlocoId) return apartamentos;
    return apartamentos.filter((a) => a.blocoId === selectedBlocoId);
  }, [apartamentos, selectedBlocoId, condominio]);

  // Filtragem da lista de entregas da portaria
  const entregasFiltradas = useMemo(() => {
    return entregas.filter((item) => {
      // Filtro de status
      if (statusFilter === 'PARADAS_1DIA') {
        if (!isEntregaParadaMaisDeUmDia(item)) return false;
      } else if (statusFilter !== 'TODAS' && item.status !== statusFilter) {
        return false;
      }

      // Filtro de busca (apto ou morador)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesApto = item.apartamentoNumero.toLowerCase().includes(q);
        const matchesMorador = item.moradorPrincipalNome.toLowerCase().includes(q);
        const matchesEmpresa = item.empresaEntrega.toLowerCase().includes(q);
        if (!matchesApto && !matchesMorador && !matchesEmpresa) return false;
      }

      // Filtro de data
      const now = new Date();
      const itemDate = new Date(item.timestampChegada);
      const diffDays = Math.floor((now.getTime() - itemDate.getTime()) / (1000 * 60 * 60 * 24));

      if (dateFilter === 'HOJE') {
        const hojeStr = now.toLocaleDateString('pt-BR');
        if (item.dataChegada !== hojeStr) return false;
      } else if (dateFilter === 'ONTEM') {
        const ontem = new Date(now);
        ontem.setDate(ontem.getDate() - 1);
        const ontemStr = ontem.toLocaleDateString('pt-BR');
        if (item.dataChegada !== ontemStr) return false;
      } else if (dateFilter === '7DIAS') {
        if (diffDays > 7) return false;
      }

      return true;
    });
  }, [entregas, statusFilter, searchQuery, dateFilter]);

  // Abrir wizard resetando campos e atualizando moradores do banco
  const handleOpenWizard = () => {
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
    setSelectedApartamento(null);
    setSelectedEmpresa('');
    setCustomEmpresa('');
    setFotoUrl('');
    setObservacao('');
    setWizardStep(1);
    setSubmitError('');
    setSubmitSuccess(false);
    setWhatsappCopied(false);
    setSubmitWhatsAppSummary(null);
    setIsWizardOpen(true);
    loadData();
  };

  // Confirmar entrega pelo porteiro
  const handleConfirmarEntrega = async () => {
    if (!selectedApartamento || isSubmitting) return;

    const empresaFinal = selectedEmpresa === 'Outra' ? (customEmpresa.trim() || 'Outra') : selectedEmpresa;
    if (!empresaFinal) return;

    const hasSyncWhatsApp = moradoresDoApto.some(
      (m) => m.status !== 'INATIVO' && Boolean(formatWhatsAppNumber(m.telefone))
    );
    const preWin = prepareWhatsAppWindow(hasSyncWhatsApp);

    setIsSubmitting(true);
    setSubmitError('');
    try {
      // Busca moradores mais recentes do banco pelo ID exato do apartamento (e fallback por número)
      let moradoresAtivos = moradoresDoApto.filter((m) => m.status !== 'INATIVO');
      try {
        const porId = await buscarMoradoresPorApartamentoIdNoBanco(selectedApartamento.id);
        if (porId.length > 0) {
          moradoresAtivos = porId;
        } else {
          const freshDb = await buscarApartamentoEMoradoresNoBanco(
            selectedApartamento.numero,
            selectedApartamento.blocoId
          );
          if (freshDb.moradores.length > 0) {
            moradoresAtivos = freshDb.moradores;
          }
        }
      } catch {
        // Mantém lista local já carregada
      }

      const principalTagged = moradoresAtivos.find((m) => m.isPrincipal);
      const notifyOnlyPrincipal = condominio?.notifyMode === 'PRINCIPAL' && Boolean(principalTagged);
      const moradoresParaNotificar =
        notifyOnlyPrincipal && principalTagged ? [principalTagged] : moradoresAtivos;

      const moradorComFone =
        moradoresParaNotificar.find((m) => m.isPrincipal && formatWhatsAppNumber(m.telefone)) ||
        moradoresParaNotificar.find((m) => Boolean(formatWhatsAppNumber(m.telefone))) ||
        moradoresAtivos.find((m) => Boolean(formatWhatsAppNumber(m.telefone))) ||
        null;

      const principalResolved = principalTagged || moradorComFone || moradoresAtivos[0] || moradorPrincipal;
      const moradorNomeFinal = principalResolved
        ? principalResolved.nome
        : `Morador do Apto ${selectedApartamento.numero}`;

      const payload: NovaEntregaInput = {
        apartamentoId: selectedApartamento.id,
        apartamentoNumero: selectedApartamento.numero,
        blocoId: selectedApartamento.blocoId,
        blocoNome: selectedApartamento.blocoNome,
        moradorPrincipalNome: moradorNomeFinal,
        moradorIds: moradoresParaNotificar.map((m) => m.id),
        moradorNomes: moradoresParaNotificar.map((m) => m.nome),
        tipoEntrega: empresaFinal,
        empresaEntrega: empresaFinal,
        fotoUrl: fotoUrl || 'https://images.unsplash.com/photo-1549465220-1a8b9238cd48?w=800&auto=format&fit=crop&q=80',
        observacao: observacao.trim() || undefined,
        registradoPor: currentUser,
      };

      const whatsappRecipients: WhatsAppRecipientSummary[] = moradoresParaNotificar
        .map((m) => {
          const digits = formatWhatsAppNumber(m.telefone);
          if (!digits) return null;
          return {
            nome: m.nome,
            telefone: m.telefone,
            message: MENSAGEM_PADRAO_RETIRADA,
            url: buildWhatsAppUrl(digits, MENSAGEM_PADRAO_RETIRADA),
          };
        })
        .filter((item): item is WhatsAppRecipientSummary => item !== null);

      if (whatsappRecipients.length === 0 && moradorComFone) {
        const digits = formatWhatsAppNumber(moradorComFone.telefone);
        if (digits) {
          whatsappRecipients.push({
            nome: moradorComFone.nome,
            telefone: moradorComFone.telefone,
            message: MENSAGEM_PADRAO_RETIRADA,
            url: buildWhatsAppUrl(digits, MENSAGEM_PADRAO_RETIRADA),
          });
        }
      }

      const primaryRecipient = whatsappRecipients[0];

      await registrarNovaEntrega(payload);

      let whatsappAutoOpened = false;
      if (primaryRecipient?.url) {
        whatsappAutoOpened = triggerWhatsAppLink(primaryRecipient.url, preWin);
      } else {
        closePreparedWhatsAppWindow(preWin);
      }

      setWhatsappCopied(false);
      setSubmitWhatsAppSummary({
        whatsappUrl: primaryRecipient?.url,
        whatsappPhone: primaryRecipient?.telefone,
        whatsappMessage: primaryRecipient?.message,
        whatsappAutoOpened,
        whatsappRecipients,
      });
      setSubmitSuccess(true);
      await loadData();

      if (whatsappRecipients.length === 0) {
        if (autoCloseTimerRef.current) {
          clearTimeout(autoCloseTimerRef.current);
        }
        autoCloseTimerRef.current = setTimeout(() => {
          setIsWizardOpen(false);
          setSubmitSuccess(false);
          autoCloseTimerRef.current = null;
        }, 1600);
      }
    } catch (err) {
      closePreparedWhatsAppWindow(preWin);
      console.error('Erro ao registrar entrega:', err);
      setSubmitError('Erro ao registrar entrega. Verifique os dados e tente novamente.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Abrir modal de retirada com assinatura do condômino
  const handleAbrirModalRetirada = (entrega: Entrega) => {
    setEntregaParaRetirada(entrega);
    setNomeRetirante(entrega.moradorPrincipalNome || '');
    setAssinaturaRetirada(null);
    setRetiradaError('');
  };

  // Confirmação de retirada no balcão com assinatura salva no banco
  const handleConfirmarRetiradaBalcao = async () => {
    if (!entregaParaRetirada || !assinaturaRetirada || isConfirmingRetirada) return;
    setIsConfirmingRetirada(true);
    setRetiradaError('');
    try {
      const retiranteFinal = nomeRetirante.trim()
        ? `${nomeRetirante.trim()} (Portaria: ${currentUser.nome})`
        : `${currentUser.nome} (Portaria)`;

      await confirmarRetirada(
        entregaParaRetirada.id,
        {
          id: currentUser.id,
          nome: retiranteFinal,
        },
        assinaturaRetirada
      );
      setEntregaParaRetirada(null);
      setAssinaturaRetirada(null);
      setNomeRetirante('');
      await loadData();
    } catch (err) {
      console.error('Erro ao marcar retirada:', err);
      setRetiradaError(
        err instanceof Error ? err.message : 'Não foi possível salvar a retirada. Tente novamente.'
      );
    } finally {
      setIsConfirmingRetirada(false);
    }
  };

  const totalAguardando = entregas.filter((e) => e.status === 'AGUARDANDO_RETIRADA').length;
  const totalParadas1Dia = entregas.filter((e) => isEntregaParadaMaisDeUmDia(e)).length;
  const hojeStr = new Date().toLocaleDateString('pt-BR');
  const totalHoje = entregas.filter((e) => e.dataChegada === hojeStr).length;

  const handleCobrarWhatsAppParada = async (entrega: Entrega) => {
    setCobrarFeedback('');
    const localCandidatos = moradores.filter(
      (m) =>
        m.status !== 'INATIVO' &&
        (m.apartamentoId === entrega.apartamentoId || entrega.moradorIds?.includes(m.id)) &&
        Boolean(formatWhatsAppNumber(m.telefone))
    );
    const preWin = prepareWhatsAppWindow(localCandidatos.length > 0);
    try {
      let candidatos = localCandidatos;
      if (candidatos.length === 0 && entrega.apartamentoId) {
        const doBanco = await buscarMoradoresPorApartamentoIdNoBanco(entrega.apartamentoId);
        candidatos = doBanco.filter(
          (m) => m.status !== 'INATIVO' && Boolean(formatWhatsAppNumber(m.telefone))
        );
      }
      const alvo = candidatos.find((m) => m.isPrincipal) || candidatos[0];
      const fone = formatWhatsAppNumber(alvo?.telefone);
      if (!fone) {
        closePreparedWhatsAppWindow(preWin);
        setCobrarFeedback(
          `Apto ${entrega.apartamentoNumero} (${entrega.moradorPrincipalNome}) não possui WhatsApp cadastrado.`
        );
        return;
      }
      const diasParados = getDiasParada(entrega);
      const msg = buildWhatsAppLembreteParada(entrega, diasParados);
      const url = buildWhatsAppUrl(fone, msg);
      const abriu = triggerWhatsAppLink(url, preWin);
      setCobrarFeedback(
        abriu
          ? `Lembrete de cobrança preparado no WhatsApp para ${alvo.nome} (Apto ${entrega.apartamentoNumero}).`
          : `Permita pop-ups no navegador para abrir o WhatsApp de ${alvo.nome}.`
      );
    } catch {
      closePreparedWhatsAppWindow(preWin);
      setCobrarFeedback('Não foi possível abrir o WhatsApp agora. Tente novamente.');
    }
  };

  return (
    <div className="min-h-screen bg-neutral-50 text-neutral-900 pb-20">
      {/* Topo / Header da Portaria */}
      <header className="bg-neutral-900 text-white pt-6 pb-5 px-4 shadow-md sticky top-0 z-30">
        <div className="max-w-4xl mx-auto">
          <div className="flex items-center justify-between">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold tracking-wider px-2 py-0.5 rounded bg-blue-600 text-white uppercase">
                  PORTARIA
                </span>
                <span className="text-xs text-neutral-400">Operador: {currentUser.nome}</span>
              </div>
              <h1 className="text-xl font-bold mt-1 text-white flex items-center gap-2">
                <Building2 className="w-5 h-5 text-blue-400" />
                {condominio?.nome || 'Condomínio Residencial'}
              </h1>
            </div>

            {/* Status rápido da portaria */}
            <div className="flex gap-2 text-right">
              <div className="bg-neutral-800/80 px-3 py-1.5 rounded-xl border border-neutral-700/60">
                <div className="text-xs text-neutral-400">Na Portaria</div>
                <div className="text-lg font-bold text-amber-400 leading-tight">{totalAguardando}</div>
              </div>
              <div className="bg-neutral-800/80 px-3 py-1.5 rounded-xl border border-neutral-700/60">
                <div className="text-xs text-neutral-400">Hoje</div>
                <div className="text-lg font-bold text-emerald-400 leading-tight">{totalHoje}</div>
              </div>
            </div>
          </div>

          {/* BOTÕES PRINCIPAIS: + NOVA ENTREGA, LER CÓDIGO DE BARRAS e CADASTRO MOTORISTA */}
          <div className="mt-4 flex flex-col sm:flex-row sm:flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleOpenWizard}
              className="flex-1 min-w-[200px] py-4 px-5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-base sm:text-lg rounded-2xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2.5 transition-transform active:scale-[0.98]"
            >
              <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center">
                <Plus className="w-4 h-4 stroke-[2.5]" />
              </div>
              + NOVA ENTREGA
            </button>

            <button
              type="button"
              onClick={() => setIsBarcodeScannerOpen(true)}
              className="py-4 px-5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-base rounded-2xl shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
            >
              <ScanBarcode className="w-5 h-5" />
              LER CÓDIGO DE BARRAS
            </button>

            <button
              type="button"
              onClick={() => setIsMotoristaModalOpen(true)}
              className="py-4 px-5 bg-amber-500 hover:bg-amber-600 text-neutral-950 font-extrabold text-base rounded-2xl shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
            >
              <Truck className="w-5 h-5" />
              CADASTRO MOTORISTA
            </button>
          </div>
        </div>
      </header>

      {/* Conteúdo Principal */}
      <main className="max-w-4xl mx-auto px-4 pt-5">
        {/* Barra de Busca e Filtros */}
        <div className="bg-white rounded-2xl p-4 shadow-sm border border-neutral-200 mb-5">
          <div className="relative mb-3">
            <Search className="w-5 h-5 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar apartamento ou morador..."
              className="w-full pl-11 pr-4 py-3 bg-neutral-100 rounded-xl text-neutral-900 placeholder-neutral-500 focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden text-sm"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600 p-1"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {/* Filtros de Status */}
          <div className="flex flex-wrap gap-2 pt-1 border-t border-neutral-100">
            <button
              type="button"
              onClick={() => setStatusFilter('AGUARDANDO_RETIRADA')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === 'AGUARDANDO_RETIRADA'
                  ? 'bg-amber-500 text-white shadow-xs'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              }`}
            >
              🟠 Aguardando retirada ({totalAguardando})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('PARADAS_1DIA')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 ${
                statusFilter === 'PARADAS_1DIA'
                  ? 'bg-rose-600 text-white shadow-xs'
                  : totalParadas1Dia > 0
                  ? 'bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5" />
              Paradas +1 dia ({totalParadas1Dia})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('TODAS')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === 'TODAS'
                  ? 'bg-neutral-800 text-white'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              }`}
            >
              Todas ({entregas.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('RETIRADA')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                statusFilter === 'RETIRADA'
                  ? 'bg-emerald-600 text-white shadow-xs'
                  : 'bg-neutral-100 text-neutral-600 hover:bg-neutral-200'
              }`}
            >
              🟢 Retiradas
            </button>

            {/* Filtros de Data */}
            <div className="ml-auto flex items-center gap-1">
              <span className="text-xs text-neutral-400 mr-1 flex items-center gap-0.5">
                <Clock className="w-3 h-3" /> Período:
              </span>
              {(['TODOS', 'HOJE', 'ONTEM', '7DIAS'] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDateFilter(d)}
                  className={`px-2 py-1 rounded text-xs font-medium ${
                    dateFilter === d
                      ? 'bg-blue-100 text-blue-800 font-bold'
                      : 'text-neutral-500 hover:text-neutral-800'
                  }`}
                >
                  {d === 'TODOS' ? 'Todos' : d === 'HOJE' ? 'Hoje' : d === 'ONTEM' ? 'Ontem' : '7 Dias'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {totalParadas1Dia > 0 && (
          <div className="bg-rose-50 border border-rose-200 rounded-2xl p-3.5 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            <div className="flex items-start sm:items-center gap-2.5 text-xs text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>
                  {totalParadas1Dia === 1
                    ? '1 encomenda parada há mais de 1 dia'
                    : `${totalParadas1Dia} encomendas paradas há mais de 1 dia`}
                </strong>{' '}
                sem retirada assinada. Os lembretes continuam ativos para o morador até a assinatura no app.
              </span>
            </div>
            {statusFilter !== 'PARADAS_1DIA' && (
              <button
                type="button"
                onClick={() => setStatusFilter('PARADAS_1DIA')}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shrink-0 self-start sm:self-auto"
              >
                Ver paradas
              </button>
            )}
          </div>
        )}

        {cobrarFeedback && (
          <div className="bg-blue-50 border border-blue-200 text-blue-900 rounded-2xl px-4 py-2.5 mb-4 text-xs font-semibold flex items-center justify-between gap-2">
            <span>{cobrarFeedback}</span>
            <button
              type="button"
              onClick={() => setCobrarFeedback('')}
              className="text-blue-600 hover:text-blue-900 p-0.5"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Lista de Entregas */}
        <div className="space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="text-sm font-bold tracking-wide text-neutral-700 uppercase flex items-center gap-1.5">
              <Package className="w-4 h-4 text-blue-600" />
              {statusFilter === 'AGUARDANDO_RETIRADA'
                ? 'Entregas Aguardando Retirada'
                : statusFilter === 'PARADAS_1DIA'
                ? 'Encomendas Paradas (+1 Dia)'
                : statusFilter === 'RETIRADA'
                ? 'Histórico de Entregas Retiradas'
                : 'Todas as Entregas'}
            </h2>
            <span className="text-xs text-neutral-500 font-medium">
              {entregasFiltradas.length} encontrada{entregasFiltradas.length !== 1 ? 's' : ''}
            </span>
          </div>

          {entregasFiltradas.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 text-center border border-dashed border-neutral-300">
              <div className="w-12 h-12 rounded-full bg-neutral-100 mx-auto flex items-center justify-center text-neutral-400 mb-3">
                <Package className="w-6 h-6" />
              </div>
              <h3 className="font-semibold text-neutral-700">Nenhuma entrega encontrada</h3>
              <p className="text-xs text-neutral-500 mt-1 max-w-sm mx-auto">
                Não há encomendas com os filtros selecionados. Clique em "+ NOVA ENTREGA" acima para registrar uma chegada.
              </p>
            </div>
          ) : (
            entregasFiltradas.map((entrega) => {
              const isAguardando = entrega.status === 'AGUARDANDO_RETIRADA';
              const isParada = isEntregaParadaMaisDeUmDia(entrega);
              const paradaLabel = getTempoParadaLabel(entrega);
              return (
                <div
                  key={entrega.id}
                  className={`bg-white rounded-2xl p-4 shadow-sm transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    isParada
                      ? 'border-2 border-rose-300 ring-1 ring-rose-100'
                      : 'border border-neutral-200 hover:border-neutral-300'
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    {/* Foto da Encomenda Miniatura */}
                    <div 
                      onClick={() => onOpenDeliveryDetail?.(entrega)}
                      className="w-16 h-16 rounded-xl bg-neutral-100 overflow-hidden shrink-0 border border-neutral-200 cursor-pointer relative group"
                    >
                      <img
                        src={entrega.fotoUrl}
                        alt="Foto da encomenda"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      />
                    </div>

                    {/* Informações */}
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-neutral-900">
                          📦 {entrega.empresaEntrega}
                        </span>
                        {entrega.blocoNome && (
                          <span className="text-xs px-2 py-0.5 rounded bg-neutral-100 text-neutral-700 font-medium">
                            {entrega.blocoNome}
                          </span>
                        )}
                        <span className="text-xs px-2 py-0.5 rounded bg-blue-50 text-blue-700 font-bold border border-blue-200">
                          Apto {entrega.apartamentoNumero}
                        </span>
                        {isParada && (
                          <span className="text-[11px] px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold border border-rose-200 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {paradaLabel}
                          </span>
                        )}
                      </div>

                      <div className="text-sm text-neutral-700 font-medium mt-1">
                        {entrega.moradorPrincipalNome}
                      </div>

                      <div className="flex items-center gap-3 text-xs text-neutral-500 mt-1.5 flex-wrap">
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-neutral-400" />
                          Chegou {entrega.dataChegada} às {entrega.horaChegada}
                        </span>
                        <span>•</span>
                        <span>Reg. por {entrega.registradoPorNome}</span>
                        {entrega.codigoBarras && (
                          <>
                            <span>•</span>
                            <span className="font-mono text-[11px] bg-neutral-100 text-neutral-700 px-1.5 py-0.5 rounded border border-neutral-200 inline-flex items-center gap-1">
                              <ScanBarcode className="w-3 h-3 text-emerald-600" />
                              {entrega.codigoBarras}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Lado Direito: Status e Ações */}
                  <div className="flex items-center justify-between sm:justify-end gap-2.5 flex-wrap pt-2 sm:pt-0 border-t sm:border-t-0 border-neutral-100">
                    <span
                      className={`text-xs px-3 py-1 rounded-full font-semibold flex items-center gap-1.5 ${
                        isAguardando
                          ? 'bg-amber-100 text-amber-800'
                          : entrega.status === 'RETIRADA'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isAguardando
                            ? 'bg-amber-500 animate-pulse'
                            : entrega.status === 'RETIRADA'
                            ? 'bg-emerald-500'
                            : 'bg-rose-500'
                        }`}
                      />
                      {isAguardando
                        ? 'Aguardando retirada'
                        : entrega.status === 'RETIRADA'
                        ? 'Retirada'
                        : 'Cancelada'}
                    </span>

                    {isParada && (
                      <button
                        type="button"
                        onClick={() => handleCobrarWhatsAppParada(entrega)}
                        className="py-2 px-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all"
                        title="Cobrar retirada via WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Cobrar WhatsApp
                      </button>
                    )}

                    {/* Botão de Retirada se ainda estiver aguardando */}
                    {isAguardando && (
                      <button
                        type="button"
                        onClick={() => handleAbrirModalRetirada(entrega)}
                        className="py-2 px-3.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 shadow-sm transition-all"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Marcar Retirada
                      </button>
                    )}

                    {/* Botão para consultar assinatura salva em entregas já retiradas */}
                    {entrega.status === 'RETIRADA' && entrega.assinaturaUrl && (
                      <button
                        type="button"
                        onClick={() => setEntregaAssinaturaConsulta(entrega)}
                        className="py-2 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-all"
                      >
                        <FileCheck2 className="w-3.5 h-3.5" />
                        Ver Assinatura
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </main>

      {/* ====================================================================== */}
      {/* WIZARD: REGISTRO DE NOVA ENTREGA (SUPER ÁGIL E INTUITIVO) */}
      {/* ====================================================================== */}
      {isWizardOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-200">
            {/* Header do Wizard */}
            <div className="bg-neutral-900 text-white p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {wizardStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setWizardStep((prev) => (prev - 1) as 1 | 2 | 3 | 4)}
                    className="p-1 rounded-lg text-neutral-400 hover:text-white hover:bg-neutral-800"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                )}
                <div>
                  <h3 className="font-bold text-base flex items-center gap-2">
                    <Package className="w-5 h-5 text-blue-400" />
                    Nova Entrega
                  </h3>
                  <p className="text-xs text-neutral-400">
                    Passo {wizardStep} de 4:{' '}
                    {wizardStep === 1
                      ? 'Apartamento'
                      : wizardStep === 2
                      ? 'Empresa'
                      : wizardStep === 3
                      ? 'Fotografar'
                      : 'Revisão e Confirmação'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setIsWizardOpen(false)}
                className="p-1 text-neutral-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Barra de progresso dos passos */}
            <div className="h-1 bg-neutral-100 flex">
              <div
                className="bg-blue-600 h-full transition-all duration-300"
                style={{ width: `${(wizardStep / 4) * 100}%` }}
              />
            </div>

            {/* Conteúdo com Scroll */}
            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              {submitSuccess ? (
                <div className="py-5 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center animate-bounce">
                    <CheckCircle2 className="w-10 h-10" />
                  </div>
                  <div>
                    <h4 className="text-xl font-bold text-neutral-800">Entrega Registrada com Sucesso!</h4>
                    <p className="text-sm text-neutral-600 max-w-xs mx-auto mt-1">
                      Notificação push enviada automaticamente para o morador do Apartamento{' '}
                      <strong>{selectedApartamento?.numero}</strong>.
                    </p>
                  </div>

                  {submitWhatsAppSummary?.whatsappUrl && submitWhatsAppSummary?.whatsappMessage ? (
                    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 text-left space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-extrabold text-emerald-900 flex items-center gap-1.5">
                          <MessageCircle className="w-4 h-4 text-emerald-600" />
                          Aviso WhatsApp ({submitWhatsAppSummary.whatsappPhone})
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            submitWhatsAppSummary.whatsappAutoOpened
                              ? 'bg-emerald-200 text-emerald-900'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {submitWhatsAppSummary.whatsappAutoOpened
                            ? 'WhatsApp aberto automaticamente'
                            : 'Toque abaixo para abrir o WhatsApp'}
                        </span>
                      </div>
                      <p className="text-[11px] text-emerald-900 bg-white rounded-xl p-2.5 border border-emerald-100 leading-relaxed">
                        {submitWhatsAppSummary.whatsappMessage}
                      </p>
                      <div className="flex gap-2">
                        <a
                          href={submitWhatsAppSummary.whatsappUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Enviar / Abrir no WhatsApp
                        </a>
                        <button
                          type="button"
                          onClick={() => {
                            navigator.clipboard?.writeText(submitWhatsAppSummary.whatsappMessage || '');
                            setWhatsappCopied(true);
                            setTimeout(() => setWhatsappCopied(false), 2500);
                          }}
                          className="py-2.5 px-3 bg-white hover:bg-neutral-50 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center gap-1"
                        >
                          {whatsappCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                              Copiado
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" />
                              Copiar
                            </>
                          )}
                        </button>
                      </div>
                      {submitWhatsAppSummary.whatsappRecipients.length > 1 && (
                        <div className="pt-2 border-t border-emerald-200/70 space-y-1.5">
                          <span className="text-[11px] font-bold text-emerald-900 block">
                            Outros moradores vinculados ao apartamento:
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {submitWhatsAppSummary.whatsappRecipients.slice(1).map((rec) => (
                              <a
                                key={`${rec.nome}-${rec.telefone}`}
                                href={rec.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="py-1.5 px-2.5 bg-white hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-lg text-[11px] font-bold inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3 h-3" />
                                {rec.nome}
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 max-w-xs mx-auto">
                      Nenhum WhatsApp cadastrado para este apartamento.
                    </p>
                  )}

                  {submitWhatsAppSummary && submitWhatsAppSummary.whatsappRecipients.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsWizardOpen(false);
                        setSubmitSuccess(false);
                        setSubmitWhatsAppSummary(null);
                      }}
                      className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-sm font-bold"
                    >
                      Concluir e Fechar
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* ==================================================== */}
                  {/* PASSO 1: SELECIONAR BLOCO E APARTAMENTO */}
                  {/* ==================================================== */}
                  {wizardStep === 1 && (
                    <div className="space-y-4">
                      {/* Seleção de Bloco se houver */}
                      {condominio?.possuiBlocos && blocos.length > 0 && (
                        <div>
                          <label className="block text-xs font-bold text-neutral-700 uppercase mb-2">
                            1. Selecionar Bloco
                          </label>
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                            {blocos.map((bloco) => (
                              <button
                                key={bloco.id}
                                type="button"
                                onClick={() => {
                                  setSelectedBlocoId(bloco.id);
                                  setSelectedApartamento(null);
                                }}
                                className={`py-3 px-3 rounded-xl border text-sm font-bold flex items-center justify-center gap-2 transition-all ${
                                  selectedBlocoId === bloco.id
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                                    : 'bg-white text-neutral-700 border-neutral-200 hover:border-neutral-300'
                                }`}
                              >
                                <Building2 className="w-4 h-4" />
                                {bloco.nome}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Seleção de Apartamento */}
                      <div>
                        <label className="block text-xs font-bold text-neutral-700 uppercase mb-2">
                          2. Selecionar Apartamento
                        </label>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1">
                          {apartamentosDisponiveis.map((apto) => {
                            const isSelected = selectedApartamento?.id === apto.id;
                            return (
                              <button
                                key={apto.id}
                                type="button"
                                onClick={() => setSelectedApartamento(apto)}
                                className={`py-3 px-2 rounded-xl border font-bold text-base transition-all flex flex-col items-center justify-center ${
                                  isSelected
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-md scale-102'
                                    : 'bg-white text-neutral-800 border-neutral-200 hover:border-blue-300 hover:bg-blue-50/50'
                                }`}
                              >
                                <span>Apto</span>
                                <span className="text-xl leading-tight">{apto.numero}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Morador identificado automaticamente */}
                      {selectedApartamento && (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4 animate-in fade-in duration-200">
                          <div className="text-xs font-semibold text-emerald-800 uppercase flex items-center gap-1.5 mb-1">
                            <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                            Morador Identificado
                          </div>
                          <div className="text-base font-bold text-emerald-950">
                            {moradorPrincipal ? moradorPrincipal.nome : 'Morador não cadastrado nominalmente'}
                          </div>
                          {moradorPrincipal?.telefone && (
                            <div className="text-xs font-semibold text-emerald-800 mt-1 flex items-center gap-1">
                              <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                              WhatsApp: {moradorPrincipal.telefone}
                            </div>
                          )}
                          {moradoresDoApto.length > 1 && (
                            <div className="text-xs text-emerald-700 mt-1">
                              +{moradoresDoApto.length - 1} morador(es) vinculado(s)
                            </div>
                          )}
                          <div className="text-xs text-emerald-600 mt-1">
                            {selectedApartamento.blocoNome || 'Sem bloco'} • Apartamento {selectedApartamento.numero}
                          </div>
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!selectedApartamento}
                        onClick={() => setWizardStep(2)}
                        className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:pointer-events-none text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm"
                      >
                        Avançar para Empresa de Entrega
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* ==================================================== */}
                  {/* PASSO 2: SELECIONAR EMPRESA / TIPO DE ENTREGA */}
                  {/* ==================================================== */}
                  {wizardStep === 2 && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-bold text-neutral-700 uppercase">
                          3. Selecionar Empresa de Entrega
                        </label>
                        <span className="text-xs text-neutral-500">
                          Apto {selectedApartamento?.numero} • {moradorPrincipal?.nome}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                        {EMPRESAS_ENTREGA.map((empresa) => {
                          const isSelected = selectedEmpresa === empresa.name;
                          return (
                            <button
                              key={empresa.name}
                              type="button"
                              onClick={() => setSelectedEmpresa(empresa.name)}
                              className={`p-3 rounded-xl border text-left flex items-center gap-2.5 transition-all ${
                                isSelected
                                  ? 'border-blue-600 bg-blue-50/80 ring-2 ring-blue-600 text-blue-900 font-bold'
                                  : 'border-neutral-200 bg-white hover:border-neutral-300 text-neutral-800'
                              }`}
                            >
                              <span className="text-xl">{empresa.icon}</span>
                              <span className="text-xs font-semibold leading-tight">{empresa.name}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Campo manual se for Outra */}
                      {selectedEmpresa === 'Outra' && (
                        <div className="animate-in fade-in duration-200">
                          <label className="block text-xs font-medium text-neutral-700 mb-1">
                            Informe o nome da empresa ou entregador:
                          </label>
                          <input
                            type="text"
                            value={customEmpresa}
                            onChange={(e) => setCustomEmpresa(e.target.value)}
                            placeholder="Ex: Total Express, Fedex, Farmácia..."
                            className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                          />
                        </div>
                      )}

                      <button
                        type="button"
                        disabled={!selectedEmpresa || (selectedEmpresa === 'Outra' && !customEmpresa.trim())}
                        onClick={() => setWizardStep(3)}
                        className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:pointer-events-none text-white font-bold rounded-xl flex items-center justify-center gap-2 shadow-sm"
                      >
                        Avançar para Foto da Encomenda
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {/* ==================================================== */}
                  {/* PASSO 3: FOTOGRAFAR ENCOMENDA */}
                  {/* ==================================================== */}
                  {wizardStep === 3 && (
                    <div className="space-y-4">
                      <CameraCapture
                        initialPhotoUrl={fotoUrl}
                        onPhotoCaptured={(captured) => {
                          setFotoUrl(captured);
                          setWizardStep(4);
                        }}
                      />
                    </div>
                  )}

                  {/* ==================================================== */}
                  {/* PASSO 4: REVISÃO ANTES DE CONFIRMAR */}
                  {/* ==================================================== */}
                  {wizardStep === 4 && (
                    <div className="space-y-4">
                      <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-4 space-y-3">
                        <h4 className="text-xs font-bold text-neutral-500 uppercase tracking-wider">
                          Revisão da Entrega
                        </h4>

                        <div className="flex gap-3">
                          {/* Miniatura da Foto */}
                          <div className="w-24 h-24 rounded-xl overflow-hidden bg-neutral-900 shrink-0 border border-neutral-300 relative">
                            <img
                              src={fotoUrl}
                              alt="Foto da entrega"
                              className="w-full h-full object-cover"
                            />
                            <button
                              type="button"
                              onClick={() => setWizardStep(3)}
                              className="absolute bottom-1 right-1 bg-black/70 text-white p-1 rounded-md text-[10px] flex items-center gap-0.5"
                            >
                              <Camera className="w-3 h-3" /> Trocar
                            </button>
                          </div>

                          {/* Dados textuais */}
                          <div className="flex-1 space-y-1 text-sm">
                            <div>
                              <span className="text-xs text-neutral-500 block">Apartamento:</span>
                              <strong className="text-neutral-900 font-bold">
                                {selectedApartamento?.blocoNome ? `${selectedApartamento.blocoNome} - ` : ''}
                                Apto {selectedApartamento?.numero}
                              </strong>
                            </div>

                            <div>
                              <span className="text-xs text-neutral-500 block">Morador:</span>
                              <strong className="text-neutral-800">
                                {moradorPrincipal?.nome || 'Morador identificado'}
                              </strong>
                            </div>

                            <div>
                              <span className="text-xs text-neutral-500 block">Entrega:</span>
                              <strong className="text-blue-700">
                                {selectedEmpresa === 'Outra' ? customEmpresa : selectedEmpresa}
                              </strong>
                            </div>
                          </div>
                        </div>

                        {/* Campo opcional de observação */}
                        <div className="pt-2 border-t border-neutral-200">
                          <label className="block text-xs font-medium text-neutral-600 mb-1">
                            Observação (opcional):
                          </label>
                          <input
                            type="text"
                            value={observacao}
                            onChange={(e) => setObservacao(e.target.value)}
                            placeholder="Ex: Pacote frágil, deixado pelo entregador João"
                            className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                          />
                        </div>
                      </div>

                      {/* Notificação informativa */}
                      <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-xs text-blue-900 flex items-start gap-2">
                        <Sparkles className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                        <span>
                          Ao confirmar, o morador receberá automaticamente uma <strong>notificação push</strong> no aplicativo e o aviso no <strong>WhatsApp</strong> cadastrado pelo síndico.
                        </span>
                      </div>

                      {submitError && (
                        <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 text-xs font-semibold text-rose-700 flex items-center gap-2">
                          <AlertCircle className="w-4 h-4 shrink-0" />
                          <span>{submitError}</span>
                        </div>
                      )}

                      {/* BOTÃO GRANDE: CONFIRMAR ENTREGA */}
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleConfirmarEntrega}
                        className="w-full py-4 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white font-bold text-lg rounded-2xl shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition-transform active:scale-[0.98]"
                      >
                        {isSubmitting ? (
                          <>
                            <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            CONFIRMANDO & NOTIFICANDO...
                          </>
                        ) : (
                          <>
                            <CheckCircle2 className="w-6 h-6" />
                            CONFIRMAR ENTREGA
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL DE COMPROVAÇÃO DE RETIRADA COM ASSINATURA NA TELA DO CONDÔMINO */}
      {/* ====================================================================== */}
      {entregaParaRetirada && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 max-h-[94vh] overflow-y-auto animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shrink-0">
                  <PenLine className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">Comprovante de Retirada</h3>
                  <p className="text-xs text-neutral-500">
                    {entregaParaRetirada.empresaEntrega} • Apto {entregaParaRetirada.apartamentoNumero}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEntregaParaRetirada(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Nome de quem está retirando */}
            <div>
              <label className="block text-xs font-bold text-neutral-700 uppercase mb-1">
                Nome de quem está retirando
              </label>
              <input
                type="text"
                value={nomeRetirante}
                onChange={(e) => setNomeRetirante(e.target.value)}
                placeholder="Nome completo do condômino"
                className="w-full px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-medium focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
              />
            </div>

            {/* Campo de assinatura na tela */}
            <SignaturePad onSignatureChange={setAssinaturaRetirada} />

            {!assinaturaRetirada && (
              <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                Peça ao condômino para assinar no quadro acima para confirmar a retirada e encerrar automaticamente os avisos pendentes.
              </p>
            )}

            {retiradaError && (
              <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{retiradaError}</span>
              </div>
            )}

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEntregaParaRetirada(null)}
                className="flex-1 py-3.5 border border-neutral-300 rounded-xl text-neutral-700 font-semibold hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!assinaturaRetirada || isConfirmingRetirada}
                onClick={handleConfirmarRetiradaBalcao}
                className="flex-1 py-3.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:pointer-events-none text-white rounded-xl font-bold shadow-md shadow-emerald-200 flex items-center justify-center gap-2 transition-all"
              >
                {isConfirmingRetirada ? (
                  <>
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    Salvando...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-4 h-4" />
                    Retirado
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ====================================================================== */}
      {/* MODAL DE CONSULTA DA ASSINATURA SALVA NO BANCO DE DADOS */}
      {/* ====================================================================== */}
      {entregaAssinaturaConsulta && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                  <FileCheck2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-neutral-900">Assinatura de Retirada</h3>
                  <p className="text-xs text-neutral-500">Comprovante salvo no banco de dados</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEntregaAssinaturaConsulta(null)}
                className="p-1.5 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-neutral-50 border border-neutral-200 rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-neutral-500">Apartamento:</span>
                <strong className="text-neutral-900">
                  {entregaAssinaturaConsulta.blocoNome ? `${entregaAssinaturaConsulta.blocoNome} - ` : ''}
                  Apto {entregaAssinaturaConsulta.apartamentoNumero}
                </strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Encomenda:</span>
                <strong className="text-neutral-900">{entregaAssinaturaConsulta.empresaEntrega}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Retirado por:</span>
                <strong className="text-neutral-900 text-right">{entregaAssinaturaConsulta.retiradoPorNome}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">Data e Hora da Retirada:</span>
                <strong className="text-emerald-700">
                  {entregaAssinaturaConsulta.dataRetirada} às {entregaAssinaturaConsulta.horaRetirada}
                </strong>
              </div>
              {entregaAssinaturaConsulta.codigoBarras && (
                <div className="flex justify-between">
                  <span className="text-neutral-500">Código de Barras:</span>
                  <span className="font-mono font-semibold text-neutral-800">
                    {entregaAssinaturaConsulta.codigoBarras}
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase text-neutral-500 block">
                Assinatura Digital Coletada:
              </span>
              <div className="rounded-2xl border border-neutral-200 bg-white p-2 overflow-hidden shadow-inner">
                <img
                  src={entregaAssinaturaConsulta.assinaturaUrl}
                  alt="Assinatura de comprovação de retirada"
                  className="w-full h-44 object-contain bg-white"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setEntregaAssinaturaConsulta(null)}
              className="w-full py-3 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold"
            >
              Fechar Consulta
            </button>
          </div>
        </div>
      )}
      {/* ====================================================================== */}
      {/* MODAL: LEITOR DE CÓDIGO DE BARRAS DA PORTARIA */}
      {/* ====================================================================== */}
      <BarcodeScannerModal
        isOpen={isBarcodeScannerOpen}
        onClose={() => setIsBarcodeScannerOpen(false)}
        currentUser={currentUser}
        condominio={condominio}
        blocos={blocos}
        apartamentos={apartamentos}
        moradores={moradores}
        onDeliverySaved={loadData}
      />

      {/* ====================================================================== */}
      {/* MODAL: CADASTRO E CONSULTA DE MOTORISTAS DA PORTARIA */}
      {/* ====================================================================== */}
      <MotoristaCadastroModal
        isOpen={isMotoristaModalOpen}
        onClose={() => setIsMotoristaModalOpen(false)}
        currentUser={currentUser}
      />
    </div>
  );
};
