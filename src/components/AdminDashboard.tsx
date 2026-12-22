import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Building2, 
  Users, 
  ShieldCheck, 
  Package, 
  TrendingUp, 
  Calendar, 
  Plus, 
  Search, 
  CheckCircle2, 
  Clock, 
  X, 
  Settings, 
  Trash2, 
  Edit3, 
  ToggleLeft, 
  ToggleRight,
  Database,
  BarChart3,
  FileText,
  Upload,
  Image as ImageIcon,
  Sparkles,
  Palette,
  Check,
  Globe,
  Copy,
  KeyRound,
  Link2,
  Folder,
  FolderOpen,
  ChevronDown,
  ChevronRight,
  UserPlus,
  Phone,
  MessageCircle,
  AlertTriangle
} from 'lucide-react';
import { User, Condominio, Bloco, Apartamento, Entrega } from '../types';
import { 
  getCondominio, 
  updateCondominio, 
  getBlocos, 
  addBloco, 
  deleteBloco, 
  getApartamentos, 
  addApartamento, 
  deleteApartamento, 
  getUsuarios, 
  addUsuario, 
  updateUsuario, 
  toggleUsuarioStatus, 
  getEntregas,
  buscarEntregasRetiradasPorApartamento,
  isSupabaseConfigured
} from '../services/firebase';
import {
  isEntregaParadaMaisDeUmDia,
  getTempoParadaLabel,
} from '../services/overdueReminderService';
import { BackupDiarioPanel } from './BackupDiarioPanel';

const LOGO_PRESETS = [
  {
    name: 'Edifício Contemporâneo',
    url: 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=400&auto=format&fit=crop&q=80',
    desc: 'Linhas arquitetônicas modernas',
  },
  {
    name: 'Residencial Jardins',
    url: 'https://images.unsplash.com/photo-1560518883-ce09059eeffa?w=400&auto=format&fit=crop&q=80',
    desc: 'Fachada elegante arborizada',
  },
  {
    name: 'Torre Executiva',
    url: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?w=400&auto=format&fit=crop&q=80',
    desc: 'Vidro e aço contemporâneo',
  },
  {
    name: 'Condomínio Grand Ville',
    url: 'https://images.unsplash.com/photo-1512917774080-9991f1c4c750?w=400&auto=format&fit=crop&q=80',
    desc: 'Residência clube de alto padrão',
  },
];

// Otimizador de imagem para logotipo (gera thumbnail leve e nítido ~15KB)
function compressImage(file: File, maxDim = 260, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > maxDim) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          }
        } else {
          if (height > maxDim) {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        canvas.width = Math.max(width, 1);
        canvas.height = Math.max(height, 1);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(e.target?.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = () => resolve(e.target?.result as string);
      img.src = e.target?.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

interface AdminDashboardProps {
  currentUser: User;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ currentUser }) => {
  const [activeTab, setActiveTab] = useState<'DASHBOARD' | 'BLOCOS_APTOS' | 'MORADORES' | 'PORTEIROS' | 'HISTORICO' | 'CONFIG'>('DASHBOARD');
  
  const [condominio, setCondominio] = useState<Condominio | null>(null);
  const [blocos, setBlocos] = useState<Bloco[]>([]);
  const [apartamentos, setApartamentos] = useState<Apartamento[]>([]);
  const [usuarios, setUsuarios] = useState<User[]>([]);
  const [entregas, setEntregas] = useState<Entrega[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Estados de Personalização da Identidade do Condomínio (Nome e Logotipo para Login)
  const [condoNome, setCondoNome] = useState('');
  const [condoEndereco, setCondoEndereco] = useState('');
  const [condoLogoUrl, setCondoLogoUrl] = useState('');
  const [isSavingCondo, setIsSavingCondo] = useState(false);
  const [saveCondoFeedback, setSaveCondoFeedback] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Modais de Criação
  const [isBlocoModalOpen, setIsBlocoModalOpen] = useState(false);
  const [novoBlocoNome, setNovoBlocoNome] = useState('');

  const [isAptoModalOpen, setIsAptoModalOpen] = useState(false);
  const [novoAptoNumero, setNovoAptoNumero] = useState('');
  const [novoAptoBlocoId, setNovoAptoBlocoId] = useState('');
  const [novoAptoAndar, setNovoAptoAndar] = useState('');
  const [novoAptoMoradorNome, setNovoAptoMoradorNome] = useState('');
  const [novoAptoMoradorTelefone, setNovoAptoMoradorTelefone] = useState('');
  const [aptoModalError, setAptoModalError] = useState('');
  const [isSavingApto, setIsSavingApto] = useState(false);
  const [expandedBlocos, setExpandedBlocos] = useState<Record<string, boolean>>({});

  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [userModalRole, setUserModalRole] = useState<'MORADOR' | 'PORTEIRO'>('MORADOR');
  const [userModalLockedApto, setUserModalLockedApto] = useState<Apartamento | null>(null);
  const [userNome, setUserNome] = useState('');
  const [userEmail, setUserEmail] = useState('');
  const [userTelefone, setUserTelefone] = useState('');
  const [userSenha, setUserSenha] = useState('');
  const [userModalError, setUserModalError] = useState('');
  const [isSavingUser, setIsSavingUser] = useState(false);
  const [userAptoId, setUserAptoId] = useState('');
  const [userIsPrincipal, setUserIsPrincipal] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [porteiroDesligarAlvo, setPorteiroDesligarAlvo] = useState<User | null>(null);
  const [motivoDesligamento, setMotivoDesligamento] = useState('Desligamento / Encerramento de acesso');
  const [isAlterandoStatus, setIsAlterandoStatus] = useState(false);
  const [actionError, setActionError] = useState('');

  // Filtros de busca
  const [filtroTexto, setFiltroTexto] = useState('');
  const [filtroStatusEntrega, setFiltroStatusEntrega] = useState<string>('TODAS');

  // Modal de busca de entregas retiradas no banco de dados por número do apartamento
  const [isBuscaRetiradasOpen, setIsBuscaRetiradasOpen] = useState(false);
  const [buscaRetiradasApto, setBuscaRetiradasApto] = useState('');
  const [resultadosBuscaRetiradas, setResultadosBuscaRetiradas] = useState<Entrega[]>([]);
  const [isBuscandoRetiradas, setIsBuscandoRetiradas] = useState(false);
  const [buscaRetiradasRealizada, setBuscaRetiradasRealizada] = useState(false);

  const handleBuscarRetiradasPorApto = async (e?: React.FormEvent, numeroOverride?: string) => {
    if (e) e.preventDefault();
    const num = (numeroOverride !== undefined ? numeroOverride : buscaRetiradasApto).trim();
    if (!num) return;
    if (numeroOverride !== undefined) setBuscaRetiradasApto(num);

    setIsBuscandoRetiradas(true);
    setBuscaRetiradasRealizada(false);
    try {
      const encontrados = await buscarEntregasRetiradasPorApartamento(num);
      setResultadosBuscaRetiradas(encontrados);
      setBuscaRetiradasRealizada(true);
    } catch (err) {
      console.error('Erro ao buscar entregas retiradas por apartamento:', err);
      setResultadosBuscaRetiradas([]);
      setBuscaRetiradasRealizada(true);
    } finally {
      setIsBuscandoRetiradas(false);
    }
  };

  const loadAll = async () => {
    try {
      const [c, b, a, u, e] = await Promise.all([
        getCondominio(),
        getBlocos(),
        getApartamentos(),
        getUsuarios(),
        getEntregas(),
      ]);
      setCondominio(c);
      setBlocos(b);
      setApartamentos(a);
      setUsuarios(u);
      setEntregas(e);
      if (b.length > 0) {
        setNovoAptoBlocoId((prev) => (prev && b.some((bl) => bl.id === prev) ? prev : b[0].id));
        setExpandedBlocos((prev) => {
          const next = { ...prev };
          b.forEach((bl, idx) => {
            if (next[bl.id] === undefined) {
              next[bl.id] = b.length <= 4 || idx === 0;
            }
          });
          return next;
        });
      }
      if (a.length > 0) {
        setUserAptoId((prev) => (prev && a.some((ap) => ap.id === prev) ? prev : a[0].id));
      }
    } catch (err) {
      console.error('Erro ao carregar dados administrativos:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    const handleUpdate = () => loadAll();
    window.addEventListener('storage-updated', handleUpdate);
    return () => window.removeEventListener('storage-updated', handleUpdate);
  }, []);

  // Estatísticas calculadas
  const stats = useMemo(() => {
    const now = new Date();
    const hojeStr = now.toLocaleDateString('pt-BR');
    const seteDiasAtras = now.getTime() - 7 * 24 * 60 * 60 * 1000;
    const trintaDiasAtras = now.getTime() - 30 * 24 * 60 * 60 * 1000;

    const totalHoje = entregas.filter((e) => e.dataChegada === hojeStr).length;
    const aguardando = entregas.filter((e) => e.status === 'AGUARDANDO_RETIRADA').length;
    const paradasMais1Dia = entregas.filter((e) => isEntregaParadaMaisDeUmDia(e)).length;
    const retiradas = entregas.filter((e) => e.status === 'RETIRADA').length;
    const ultimos7Dias = entregas.filter((e) => e.timestampChegada >= seteDiasAtras).length;
    const ultimos30Dias = entregas.filter((e) => e.timestampChegada >= trintaDiasAtras).length;

    // Distribuição por empresa
    const empresasCount: Record<string, number> = {};
    entregas.forEach((e) => {
      empresasCount[e.empresaEntrega] = (empresasCount[e.empresaEntrega] || 0) + 1;
    });

    return {
      totalHoje,
      aguardando,
      paradasMais1Dia,
      retiradas,
      ultimos7Dias,
      ultimos30Dias,
      empresasCount,
    };
  }, [entregas]);

  // Moradores e Porteiros
  const moradores = useMemo(() => usuarios.filter((u) => u.role === 'MORADOR'), [usuarios]);
  const porteiros = useMemo(() => usuarios.filter((u) => u.role === 'PORTEIRO'), [usuarios]);

  // Ações
  const toggleBlocoFolder = (blocoId: string) => {
    setExpandedBlocos((prev) => ({ ...prev, [blocoId]: !prev[blocoId] }));
  };

  const handleOpenAptoModal = (blocoId?: string) => {
    if (blocoId) {
      setNovoAptoBlocoId(blocoId);
    } else if (blocos.length > 0 && !blocos.some((bl) => bl.id === novoAptoBlocoId)) {
      setNovoAptoBlocoId(blocos[0].id);
    }
    setNovoAptoNumero('');
    setNovoAptoAndar('');
    setNovoAptoMoradorNome('');
    setNovoAptoMoradorTelefone('');
    setAptoModalError('');
    setIsAptoModalOpen(true);
  };

  const handleOpenMoradorParaApto = (apto: Apartamento) => {
    const temMorador = usuarios.some((u) => u.role === 'MORADOR' && u.apartamentoId === apto.id);
    setUserModalRole('MORADOR');
    setUserModalLockedApto(apto);
    setUserAptoId(apto.id);
    setUserNome('');
    setUserTelefone('');
    setUserEmail('');
    setUserSenha('');
    setUserModalError('');
    setUserIsPrincipal(!temMorador);
    setIsUserModalOpen(true);
  };

  const handleAddBloco = async () => {
    if (!novoBlocoNome.trim()) return;
    const created = await addBloco(novoBlocoNome);
    setExpandedBlocos((prev) => ({ ...prev, [created.id]: true }));
    setNovoBlocoNome('');
    setIsBlocoModalOpen(false);
    await loadAll();
  };

  const handleAddApartamento = async () => {
    if (!novoAptoNumero.trim() || isSavingApto) return;
    setAptoModalError('');

    const querMorador = Boolean(novoAptoMoradorNome.trim() || novoAptoMoradorTelefone.trim());
    if (querMorador) {
      if (!novoAptoMoradorNome.trim()) {
        setAptoModalError('Informe o nome do morador para cadastrá-lo neste apartamento.');
        return;
      }
      if (!novoAptoMoradorTelefone.trim()) {
        setAptoModalError('Informe o WhatsApp / telefone do morador para envio das mensagens.');
        return;
      }
    }

    setIsSavingApto(true);
    try {
      const b = blocos.find((bl) => bl.id === novoAptoBlocoId);
      const createdApto = await addApartamento({
        numero: novoAptoNumero.trim(),
        blocoId: novoAptoBlocoId || undefined,
        blocoNome: b ? b.nome : undefined,
        andar: novoAptoAndar.trim() || undefined,
      });

      if (querMorador) {
        const cleanNum = createdApto.numero.replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'apto';
        await addUsuario({
          nome: novoAptoMoradorNome.trim(),
          email: `morador.${cleanNum}.${Date.now()}@sem-email.local`,
          telefone: novoAptoMoradorTelefone.trim(),
          role: 'MORADOR',
          apartamentoId: createdApto.id,
          blocoId: createdApto.blocoId,
          isPrincipal: true,
          status: 'ATIVO',
        });
      }

      if (novoAptoBlocoId) {
        setExpandedBlocos((prev) => ({ ...prev, [novoAptoBlocoId]: true }));
      }
      setNovoAptoNumero('');
      setNovoAptoAndar('');
      setNovoAptoMoradorNome('');
      setNovoAptoMoradorTelefone('');
      setAptoModalError('');
      setIsAptoModalOpen(false);
      await loadAll();
    } catch (err: unknown) {
      setAptoModalError(err instanceof Error ? err.message : 'Erro ao salvar apartamento.');
    } finally {
      setIsSavingApto(false);
    }
  };

  const handleAddUsuario = async () => {
    if (isSavingUser) return;
    setUserModalError('');

    if (!userNome.trim()) {
      setUserModalError('Informe o nome completo.');
      return;
    }

    if (userModalRole === 'MORADOR' && !userTelefone.trim()) {
      setUserModalError('Informe o WhatsApp / telefone para enviar a mensagem de retirada.');
      return;
    }

    if (userModalRole === 'PORTEIRO' && !userEmail.trim()) {
      setUserModalError('Informe o e-mail de acesso do porteiro.');
      return;
    }

    if (userSenha.trim().length > 0 && userSenha.trim().length < 6) {
      setUserModalError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }

    setIsSavingUser(true);
    try {
      const targetAptoId = userModalLockedApto?.id || userAptoId || apartamentos[0]?.id || '';
      const apto = userModalLockedApto || apartamentos.find((a) => a.id === targetAptoId);
      const cleanAptoNum = (apto?.numero || 'apto').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
      const emailFinal =
        userEmail.trim() ||
        `morador.${cleanAptoNum}.${Date.now()}_${Math.floor(Math.random() * 1000)}@sem-email.local`;

      await addUsuario({
        nome: userNome.trim(),
        email: emailFinal,
        telefone: userTelefone.trim() || '(11) 99999-0000',
        role: userModalRole,
        apartamentoId: userModalRole === 'MORADOR' ? targetAptoId || undefined : undefined,
        blocoId: userModalRole === 'MORADOR' ? apto?.blocoId : undefined,
        isPrincipal: userModalRole === 'MORADOR' ? userIsPrincipal : undefined,
        status: 'ATIVO',
        ...(userSenha.trim() && userEmail.trim() ? { senha: userSenha.trim() } : {}),
      });
      setUserNome('');
      setUserEmail('');
      setUserTelefone('');
      setUserSenha('');
      setUserModalError('');
      setUserModalLockedApto(null);
      setUserIsPrincipal(false);
      setIsUserModalOpen(false);
      await loadAll();
    } catch (err: unknown) {
      setUserModalError(err instanceof Error ? err.message : 'Erro ao cadastrar usuário.');
    } finally {
      setIsSavingUser(false);
    }
  };

  const handleCopyInviteLink = () => {
    const code = condominio?.codigoAcesso || condominio?.id || '';
    const inviteUrl = `${window.location.origin}/?condo=${encodeURIComponent(code)}`;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(inviteUrl).catch(() => {});
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 3000);
  };

  const handleToggleStatus = async (id: string, motivo?: string) => {
    setActionError('');
    try {
      await toggleUsuarioStatus(id, motivo);
      await loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Não foi possível alterar o status do usuário.'
      );
    }
  };

  const handleConfirmarDesligamento = async () => {
    if (!porteiroDesligarAlvo) return;
    setActionError('');
    setIsAlterandoStatus(true);
    try {
      await toggleUsuarioStatus(porteiroDesligarAlvo.id, motivoDesligamento);
      setPorteiroDesligarAlvo(null);
      await loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Não foi possível desligar o porteiro. Tente novamente.'
      );
    } finally {
      setIsAlterandoStatus(false);
    }
  };

  const handleUpdateNotifyMode = async (mode: 'TODOS' | 'PRINCIPAL') => {
    if (!condominio) return;
    setActionError('');
    try {
      await updateCondominio({ notifyMode: mode });
      await loadAll();
    } catch (err: unknown) {
      setActionError(
        err instanceof Error ? err.message : 'Não foi possível atualizar o modo de notificação.'
      );
    }
  };

  // Sincronizar campos de edição com o condomínio carregado
  useEffect(() => {
    if (condominio) {
      setCondoNome(condominio.nome || '');
      setCondoEndereco(condominio.endereco || '');
      setCondoLogoUrl(condominio.logoUrl || '');
    }
  }, [condominio]);

  // Salvar Nome e Logotipo do Condomínio
  const handleSaveCondoIdentity = async (e?: React.FormEvent | React.MouseEvent) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setIsSavingCondo(true);
    setSaveCondoFeedback('');
    try {
      const nomeFinal = condoNome.trim() || 'Condomínio Residencial';
      const enderecoFinal = condoEndereco.trim();
      const logoFinal = condoLogoUrl.trim();

      const updated = await updateCondominio({
        nome: nomeFinal,
        endereco: enderecoFinal,
        logoUrl: logoFinal,
      });

      // Atualiza o estado local do componente imediatamente
      setCondominio(updated);
      setCondoNome(updated.nome);
      setCondoEndereco(updated.endereco || '');
      setCondoLogoUrl(updated.logoUrl || '');

      setSaveCondoFeedback('Nome e logotipo salvos com sucesso! A tela de login e a portaria foram atualizadas.');
      setTimeout(() => setSaveCondoFeedback(''), 6000);
      await loadAll();
    } catch (err) {
      console.error('Erro ao salvar identidade do condomínio:', err);
      setSaveCondoFeedback('Não foi possível salvar. Tente novamente.');
    } finally {
      setIsSavingCondo(false);
    }
  };

  // Carregar arquivo de logotipo local
  const handleUploadLogoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImage(file, 260, 0.78);
      setCondoLogoUrl(compressed);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (err) {
      console.error('Erro ao processar imagem:', err);
    }
  };

  // Remover logotipo
  const handleRemoveLogo = () => {
    setCondoLogoUrl('');
  };

  return (
    <div className="min-h-screen bg-neutral-100 text-neutral-900 pb-20">
      {/* Header do Painel do Síndico */}
      <header className="bg-neutral-900 text-white pt-6 pb-5 px-4 shadow-md sticky top-0 z-30">
        <div className="max-w-6xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold px-2 py-0.5 rounded bg-purple-600 text-white uppercase">
                  PAINEL ADMINISTRATIVO
                </span>
                <span className="text-xs text-neutral-400">Síndico: {currentUser.nome}</span>
              </div>
              <h1 className="text-xl font-bold mt-1 text-white flex items-center gap-2.5">
                {condominio?.logoUrl ? (
                  <img
                    src={condominio.logoUrl}
                    alt={condominio.nome || 'Logo'}
                    className="w-8 h-8 rounded-lg object-cover border border-neutral-700 bg-white shadow-xs"
                  />
                ) : (
                  <Building2 className="w-6 h-6 text-purple-400" />
                )}
                <span>{condominio?.nome || 'Gestão de Condomínio'}</span>
              </h1>
            </div>

            {/* Botão de Busca de Entregas Retiradas */}
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => {
                  setIsBuscaRetiradasOpen(true);
                  setBuscaRetiradasApto('');
                  setResultadosBuscaRetiradas([]);
                  setBuscaRetiradasRealizada(false);
                }}
                className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl font-bold flex items-center gap-1.5 shadow-sm transition-colors cursor-pointer"
              >
                <Search className="w-3.5 h-3.5" />
                Buscar Entregas Retiradas
              </button>
            </div>
          </div>

          {/* Navegação de Abas do Admin */}
          <div className="flex gap-1 mt-5 overflow-x-auto pb-1 scrollbar-none">
            {[
              { id: 'DASHBOARD', label: 'Visão Geral & Gráficos', icon: BarChart3 },
              { id: 'BLOCOS_APTOS', label: 'Blocos & Aptos', icon: Building2 },
              { id: 'MORADORES', label: 'Moradores', icon: Users },
              { id: 'PORTEIROS', label: 'Porteiros', icon: ShieldCheck },
              { id: 'HISTORICO', label: 'Histórico Completo', icon: FileText },
              { id: 'CONFIG', label: 'Identidade & Configurações', icon: Settings },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as typeof activeTab)}
                  className={`px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition-all ${
                    isActive
                      ? 'bg-white text-neutral-900 shadow-md'
                      : 'text-neutral-300 hover:text-white hover:bg-neutral-800'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Conteúdo */}
      <main className="max-w-6xl mx-auto px-4 pt-6">
        {actionError && (
          <div className="mb-4 p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800 flex items-center justify-between gap-3">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError('')}
              className="p-1 text-rose-600 hover:bg-rose-100 rounded-lg cursor-pointer shrink-0"
              title="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        {/* ==================================================== */}
        {/* ABA: DASHBOARD GERAL */}
        {/* ==================================================== */}
        {activeTab === 'DASHBOARD' && (
          <div className="space-y-6">
            {/* Banner de Identidade Visual na Tela de Login */}
            <div className="bg-linear-to-r from-purple-950 via-purple-900 to-indigo-950 text-white rounded-3xl p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-purple-800/60">
              <div className="flex items-center gap-3.5">
                {condominio?.logoUrl ? (
                  <img
                    src={condominio.logoUrl}
                    alt={condominio.nome}
                    className="w-13 h-13 rounded-2xl object-cover border border-purple-400/50 bg-white shrink-0 shadow-md"
                  />
                ) : (
                  <div className="w-13 h-13 rounded-2xl bg-purple-800/80 border border-purple-400/30 flex items-center justify-center shrink-0">
                    <Building2 className="w-6 h-6 text-purple-200" />
                  </div>
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-bold bg-purple-400/20 text-purple-200 px-2.5 py-0.5 rounded-full border border-purple-400/30 uppercase tracking-wider">
                      Identidade Visual no Login
                    </span>
                  </div>
                  <h3 className="font-bold text-base text-white mt-1">
                    {condominio?.nome || 'Personalizar Nome & Logotipo'}
                  </h3>
                  <p className="text-xs text-purple-200">
                    Personalize o nome e o logotipo para que os moradores e porteiros vejam a marca do seu condomínio na tela de acesso.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('CONFIG')}
                className="px-4 py-2.5 bg-white text-purple-950 rounded-xl text-xs font-bold hover:bg-purple-50 transition-all shrink-0 flex items-center gap-2 shadow-sm cursor-pointer self-start sm:self-auto"
              >
                <Palette className="w-4 h-4 text-purple-700" />
                Configurar Nome & Logotipo
              </button>
            </div>

            {/* Cartão de Código & Link Exclusivo do Condomínio (Multi-Condomínio) */}
            {condominio?.codigoAcesso && (
              <div className="bg-white rounded-3xl p-4 sm:p-5 border border-neutral-200 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-blue-50 text-blue-700 flex items-center justify-center shrink-0 border border-blue-200">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-neutral-900">
                        Código de Acesso do Condomínio:
                      </span>
                      <span className="px-2.5 py-0.5 rounded-lg bg-blue-600 text-white font-mono text-xs font-black tracking-wider">
                        {condominio.codigoAcesso}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      Compartilhe este código ou o link direto para seus moradores e porteiros entrarem vinculados exclusivamente a este condomínio.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="px-4 py-2.5 bg-neutral-900 hover:bg-neutral-800 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedInvite ? 'Link Copiado!' : 'Copiar Link de Convite'}
                </button>
              </div>
            )}

            {/* Grid de Métricas Principais (Item 15) */}
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
              <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-xs">
                <span className="text-xs text-neutral-500 font-semibold uppercase block">Hoje</span>
                <span className="text-2xl font-black text-blue-600 mt-1 block">{stats.totalHoje}</span>
                <span className="text-[11px] text-neutral-400">encomendas chegadas</span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-xs">
                <span className="text-xs text-neutral-500 font-semibold uppercase block">Na Portaria</span>
                <span className="text-2xl font-black text-amber-500 mt-1 block">{stats.aguardando}</span>
                <span className="text-[11px] text-amber-600 font-medium">
                  {stats.paradasMais1Dia > 0
                    ? `${stats.paradasMais1Dia} parada(s) há +1 dia`
                    : 'aguardando retirada'}
                </span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-xs">
                <span className="text-xs text-neutral-500 font-semibold uppercase block">Retiradas</span>
                <span className="text-2xl font-black text-emerald-600 mt-1 block">{stats.retiradas}</span>
                <span className="text-[11px] text-neutral-400">entregues ao morador</span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-xs">
                <span className="text-xs text-neutral-500 font-semibold uppercase block">Últimos 7 Dias</span>
                <span className="text-2xl font-black text-purple-600 mt-1 block">{stats.ultimos7Dias}</span>
                <span className="text-[11px] text-neutral-400">volume semanal</span>
              </div>

              <div className="bg-white p-4 rounded-2xl border border-neutral-200 shadow-xs col-span-2 md:col-span-1">
                <span className="text-xs text-neutral-500 font-semibold uppercase block">Últimos 30 Dias</span>
                <span className="text-2xl font-black text-neutral-800 mt-1 block">{stats.ultimos30Dias}</span>
                <span className="text-[11px] text-neutral-400">volume mensal</span>
              </div>
            </div>

            {stats.paradasMais1Dia > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 text-xs text-rose-900">
                  <div className="w-9 h-9 rounded-xl bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <strong className="text-sm text-rose-950 block">
                      {stats.paradasMais1Dia === 1
                        ? '1 encomenda parada na portaria há mais de 1 dia'
                        : `${stats.paradasMais1Dia} encomendas paradas na portaria há mais de 1 dia`}
                    </strong>
                    <span className="text-rose-800">
                      Os avisos diários continuam sendo enviados até a assinatura de retirada no aplicativo.
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFiltroStatusEntrega('PARADAS_1DIA');
                    setActiveTab('HISTORICO');
                  }}
                  className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold shrink-0 self-start sm:self-auto"
                >
                  Ver Encomendas Paradas
                </button>
              </div>
            )}

            {/* Gráficos e Distribuição */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Entregas por Empresa */}
              <div className="bg-white p-5 rounded-3xl border border-neutral-200 shadow-xs">
                <h3 className="font-bold text-sm text-neutral-800 uppercase tracking-wide mb-4 flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-blue-600" />
                  Distribuição por Empresa de Entrega
                </h3>
                <div className="space-y-3">
                  {Object.entries(stats.empresasCount).length === 0 ? (
                    <p className="text-xs text-neutral-400">Nenhuma entrega registrada ainda.</p>
                  ) : (
                    Object.entries(stats.empresasCount).map(([empresa, count]) => {
                      const countNum = Number(count);
                      const pct = Math.round((countNum / Math.max(entregas.length, 1)) * 100);
                      return (
                        <div key={empresa} className="space-y-1">
                          <div className="flex justify-between text-xs font-semibold">
                            <span>{empresa}</span>
                            <span className="text-neutral-500">{countNum} ({pct}%)</span>
                          </div>
                          <div className="w-full bg-neutral-100 h-2 rounded-full overflow-hidden">
                            <div
                              className="bg-blue-600 h-full rounded-full transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Status do Condomínio */}
              <div className="bg-white p-5 rounded-3xl border border-neutral-200 shadow-xs space-y-4">
                <h3 className="font-bold text-sm text-neutral-800 uppercase tracking-wide flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-purple-600" />
                  Resumo Estrutural do Condomínio
                </h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-neutral-50 rounded-2xl border border-neutral-100">
                    <span className="text-xs text-neutral-500">Blocos / Torres</span>
                    <span className="text-xl font-bold text-neutral-900 block mt-0.5">{blocos.length}</span>
                  </div>
                  <div className="p-3 bg-neutral-50 rounded-2xl border border-neutral-100">
                    <span className="text-xs text-neutral-500">Apartamentos</span>
                    <span className="text-xl font-bold text-neutral-900 block mt-0.5">{apartamentos.length}</span>
                  </div>
                  <div className="p-3 bg-neutral-50 rounded-2xl border border-neutral-100">
                    <span className="text-xs text-neutral-500">Moradores Cadastrados</span>
                    <span className="text-xl font-bold text-neutral-900 block mt-0.5">{moradores.length}</span>
                  </div>
                  <div className="p-3 bg-neutral-50 rounded-2xl border border-neutral-100">
                    <span className="text-xs text-neutral-500">Porteiros Ativos</span>
                    <span className="text-xl font-bold text-neutral-900 block mt-0.5">
                      {porteiros.filter((p) => p.status === 'ATIVO').length}
                    </span>
                  </div>
                </div>

                <div className="p-3 bg-purple-50 rounded-2xl border border-purple-100 text-xs text-purple-900">
                  <strong>Política de Notificação:</strong>{' '}
                  {condominio?.notifyMode === 'TODOS'
                    ? 'Todos os moradores vinculados ao apartamento recebem push'
                    : 'Apenas o morador principal do apartamento recebe push'}
                </div>
              </div>
            </div>

            {/* Últimas entregas registradas */}
            <div className="bg-white p-5 rounded-3xl border border-neutral-200 shadow-xs">
              <h3 className="font-bold text-sm text-neutral-800 uppercase tracking-wide mb-3 flex items-center gap-2">
                <Package className="w-4 h-4 text-blue-600" />
                Últimas Encomendas Registradas
              </h3>
              <div className="divide-y divide-neutral-100">
                {entregas.slice(0, 5).map((e) => (
                  <div key={e.id} className="py-3 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-neutral-100 overflow-hidden shrink-0 border border-neutral-200">
                        <img src={e.fotoUrl} alt="" className="w-full h-full object-cover" />
                      </div>
                      <div>
                        <div className="text-xs font-bold text-neutral-900">
                          {e.empresaEntrega} • Apto {e.apartamentoNumero}
                        </div>
                        <div className="text-xs text-neutral-500">
                          {e.moradorPrincipalNome} • Reg. por {e.registradoPorNome}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        e.status === 'AGUARDANDO_RETIRADA'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {e.status === 'AGUARDANDO_RETIRADA' ? '🟠 Aguardando' : '🟢 Retirada'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* ABA: BLOCOS E APARTAMENTOS (Subpastas por Bloco)     */}
        {/* ==================================================== */}
        {activeTab === 'BLOCOS_APTOS' && (() => {
          const blocosOrdenados = [...blocos].sort((a, b) =>
            a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true, sensitivity: 'base' })
          );

          return (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-neutral-900">
                    Estrutura de Blocos e Apartamentos
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Clique em um bloco para abrir a subpasta com os apartamentos dele.
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsBlocoModalOpen(true)}
                    className="py-2 px-3 bg-neutral-800 hover:bg-neutral-900 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Novo Bloco
                  </button>
                </div>
              </div>

              {blocosOrdenados.length === 0 ? (
                <div className="bg-white p-8 rounded-3xl border border-neutral-200 text-center space-y-3">
                  <Folder className="w-10 h-10 text-neutral-300 mx-auto" />
                  <p className="text-sm font-semibold text-neutral-700">
                    Nenhum bloco cadastrado ainda.
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsBlocoModalOpen(true)}
                    className="py-2 px-4 bg-neutral-900 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" />
                    Cadastrar Primeiro Bloco
                  </button>
                </div>
              ) : (
                <div className="space-y-3">
                  {blocosOrdenados.map((b) => {
                    const isOpen = Boolean(expandedBlocos[b.id]);
                    const aptosDoBloco = apartamentos
                      .filter((a) => a.blocoId === b.id)
                      .sort((x, y) =>
                        x.numero.localeCompare(y.numero, 'pt-BR', { numeric: true, sensitivity: 'base' })
                      );

                    return (
                      <div
                        key={b.id}
                        className="bg-white rounded-3xl border border-neutral-200 shadow-xs overflow-hidden transition-all"
                      >
                        {/* Cabeçalho da Pasta do Bloco */}
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => toggleBlocoFolder(b.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              toggleBlocoFolder(b.id);
                            }
                          }}
                          className="p-4 sm:px-5 flex flex-wrap items-center justify-between gap-3 cursor-pointer hover:bg-neutral-50/80 transition-colors select-none"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <div
                              className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 border ${
                                isOpen
                                  ? 'bg-blue-50 text-blue-600 border-blue-200'
                                  : 'bg-neutral-100 text-neutral-500 border-neutral-200'
                              }`}
                            >
                              {isOpen ? <FolderOpen className="w-5 h-5" /> : <Folder className="w-5 h-5" />}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-sm sm:text-base text-neutral-900 truncate">
                                  {b.nome}
                                </span>
                                <span className="text-[11px] font-bold px-2 py-0.5 rounded-lg bg-neutral-100 text-neutral-600 border border-neutral-200">
                                  {aptosDoBloco.length}{' '}
                                  {aptosDoBloco.length === 1 ? 'apartamento' : 'apartamentos'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div
                            className="flex items-center gap-2 shrink-0"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <button
                              type="button"
                              onClick={() => handleOpenAptoModal(b.id)}
                              className="py-1.5 px-3 bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors"
                              title={`Adicionar apartamento em ${b.nome}`}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              Novo Apto
                            </button>

                            <button
                              type="button"
                              onClick={() => deleteBloco(b.id).then(loadAll)}
                              className="text-neutral-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title="Excluir bloco"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => toggleBlocoFolder(b.id)}
                              className="text-neutral-400 hover:text-neutral-700 p-1 rounded-lg cursor-pointer"
                              aria-label={isOpen ? 'Recolher subpasta' : 'Abrir subpasta'}
                            >
                              {isOpen ? (
                                <ChevronDown className="w-5 h-5" />
                              ) : (
                                <ChevronRight className="w-5 h-5" />
                              )}
                            </button>
                          </div>
                        </div>

                        {/* Subpasta interna de Apartamentos deste Bloco */}
                        {isOpen && (
                          <div className="bg-neutral-50/90 border-t border-neutral-200/80 p-4 sm:p-5 space-y-3">
                            {aptosDoBloco.length === 0 ? (
                              <div className="p-5 rounded-2xl border border-dashed border-neutral-300 bg-white text-center space-y-2">
                                <p className="text-xs text-neutral-500">
                                  Nenhum apartamento cadastrado dentro de <strong>{b.nome}</strong> ainda.
                                </p>
                                <button
                                  type="button"
                                  onClick={() => handleOpenAptoModal(b.id)}
                                  className="py-1.5 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Plus className="w-3.5 h-3.5" />
                                  Adicionar Apto em {b.nome}
                                </button>
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                                {aptosDoBloco.map((apto) => {
                                  const moradoresApto = moradores.filter((m) => m.apartamentoId === apto.id);
                                  return (
                                    <div
                                      key={apto.id}
                                      className="p-3.5 rounded-2xl border border-neutral-200 bg-white flex flex-col justify-between shadow-2xs"
                                    >
                                      <div>
                                        <div className="flex items-center justify-between gap-2">
                                          <div className="text-[11px] text-blue-600 font-bold">
                                            {b.nome}
                                            {apto.andar ? ` • ${apto.andar}` : ''}
                                          </div>
                                          <span
                                            className={`text-[10px] font-bold px-2 py-0.5 rounded-lg ${
                                              moradoresApto.length > 0
                                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                                : 'bg-neutral-100 text-neutral-500 border border-neutral-200'
                                            }`}
                                          >
                                            {moradoresApto.length === 0
                                              ? 'Sem morador'
                                              : `${moradoresApto.length} morador(es)`}
                                          </span>
                                        </div>

                                        <div className="text-lg font-black text-neutral-900 mt-0.5">
                                          Apto {apto.numero}
                                        </div>

                                        {moradoresApto.length > 0 ? (
                                          <div className="mt-2 space-y-1">
                                            {moradoresApto.slice(0, 2).map((m) => (
                                              <div
                                                key={m.id}
                                                className="text-[11px] text-neutral-700 bg-neutral-50 border border-neutral-100 rounded-lg px-2 py-1 flex items-center justify-between gap-1.5"
                                              >
                                                <span className="font-semibold truncate">{m.nome}</span>
                                                {m.telefone && (
                                                  <span className="text-[10px] font-mono text-emerald-700 shrink-0 flex items-center gap-0.5">
                                                    <MessageCircle className="w-3 h-3" />
                                                    {m.telefone}
                                                  </span>
                                                )}
                                              </div>
                                            ))}
                                            {moradoresApto.length > 2 && (
                                              <div className="text-[10px] text-neutral-500 pl-1">
                                                +{moradoresApto.length - 2} outro(s) morador(es)
                                              </div>
                                            )}
                                          </div>
                                        ) : (
                                          <div className="text-[11px] text-neutral-400 mt-1.5">
                                            Cadastre um morador com WhatsApp para enviar avisos de retirada.
                                          </div>
                                        )}
                                      </div>

                                      <div className="pt-2.5 mt-2.5 border-t border-neutral-100 flex items-center justify-between gap-2">
                                        <button
                                          type="button"
                                          onClick={() => handleOpenMoradorParaApto(apto)}
                                          className="py-1.5 px-2.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-xl text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors"
                                          title={`Cadastrar morador no Apto ${apto.numero}`}
                                        >
                                          <UserPlus className="w-3.5 h-3.5" />
                                          + Morador
                                        </button>

                                        <button
                                          type="button"
                                          onClick={() => deleteApartamento(apto.id).then(loadAll)}
                                          className="text-neutral-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 text-xs cursor-pointer transition-colors"
                                          title="Excluir apartamento"
                                        >
                                          <Trash2 className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })()}

        {/* ==================================================== */}
        {/* ABA: MORADORES (Item 8 da especificação) */}
        {/* ==================================================== */}
        {activeTab === 'MORADORES' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-neutral-900">
                Gestão de Moradores ({moradores.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setUserModalRole('MORADOR');
                  setUserModalLockedApto(null);
                  setUserNome('');
                  setUserTelefone('');
                  setUserEmail('');
                  setUserSenha('');
                  setUserIsPrincipal(false);
                  setUserModalError('');
                  setIsUserModalOpen(true);
                }}
                className="py-2 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Cadastrar Morador
              </button>
            </div>

            <div className="bg-white rounded-3xl border border-neutral-200 shadow-xs overflow-hidden">
              <div className="divide-y divide-neutral-200">
                {moradores.map((m) => {
                  const apto = apartamentos.find((a) => a.id === m.apartamentoId);
                  return (
                    <div key={m.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-neutral-900 text-sm">{m.nome}</span>
                          {m.isPrincipal && (
                            <span className="text-[10px] bg-blue-100 text-blue-800 font-bold px-2 py-0.5 rounded-md">
                              Principal
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                              m.status === 'ATIVO'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-neutral-200 text-neutral-600'
                            }`}
                          >
                            {m.status}
                          </span>
                        </div>
                        <div className="text-xs text-neutral-600 mt-1 flex flex-wrap gap-3">
                          <span>📧 {m.email}</span>
                          <span>📞 {m.telefone}</span>
                          <span>🏢 {apto ? `${apto.blocoNome || ''} - Apto ${apto.numero}` : 'Sem Apto'}</span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(m.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 ${
                            m.status === 'ATIVO'
                              ? 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {m.status === 'ATIVO' ? 'Desativar' : 'Reativar'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* ABA: PORTEIROS (Item 16 da especificação) */}
        {/* ==================================================== */}
        {activeTab === 'PORTEIROS' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-neutral-900">
                Controle de Porteiros ({porteiros.length})
              </h2>
              <button
                type="button"
                onClick={() => {
                  setUserModalRole('PORTEIRO');
                  setUserModalLockedApto(null);
                  setUserNome('');
                  setUserTelefone('');
                  setUserEmail('');
                  setUserSenha('');
                  setUserIsPrincipal(false);
                  setUserModalError('');
                  setIsUserModalOpen(true);
                }}
                className="py-2 px-4 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                Cadastrar Porteiro
              </button>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-3.5 flex items-start gap-2.5 text-xs text-emerald-950">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold block">Proteção ativa contra acesso de ex-funcionários</strong>
                <span className="text-emerald-800">
                  Ao desligar um porteiro, todas as sessões abertas são encerradas automaticamente em segundos e novos cadastros externos só entram após sua liberação aqui.
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {porteiros.map((p) => {
                const entregasDoPorteiro = entregas.filter((e) => e.registradoPorId === p.id);
                const isAtivo = p.status === 'ATIVO';
                const isAguardando = !isAtivo && p.motivoDesligamento?.toLowerCase().includes('aprova');
                return (
                  <div key={p.id} className="bg-white p-5 rounded-3xl border border-neutral-200 shadow-xs space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h4 className="font-bold text-base text-neutral-900">{p.nome}</h4>
                        <div className="text-xs text-neutral-500">{p.email} • {p.telefone}</div>
                        {p.turno && (
                          <div className="text-[11px] text-neutral-500 mt-0.5">Turno: {p.turno}</div>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full shrink-0 ${
                          isAtivo
                            ? 'bg-emerald-100 text-emerald-800'
                            : isAguardando
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {isAtivo ? 'ATIVO' : isAguardando ? 'AGUARDANDO LIBERAÇÃO' : 'DESLIGADO / BLOQUEADO'}
                      </span>
                    </div>

                    {!isAtivo && (p.desligadoEm || p.motivoDesligamento) && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-[11px] text-rose-900">
                        {p.desligadoEm && <span className="block font-bold">Bloqueado em {p.desligadoEm}</span>}
                        {p.motivoDesligamento && <span>Motivo: {p.motivoDesligamento}</span>}
                      </div>
                    )}

                    <div className="p-3 bg-neutral-50 rounded-2xl border border-neutral-100 flex items-center justify-between text-xs">
                      <span className="text-neutral-600">Entregas registradas por este porteiro:</span>
                      <strong className="text-blue-600 text-sm">{entregasDoPorteiro.length}</strong>
                    </div>

                    <div className="flex gap-2 pt-2 border-t border-neutral-100">
                      {isAtivo ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPorteiroDesligarAlvo(p);
                            setMotivoDesligamento('Desligamento / Encerramento de acesso');
                          }}
                          className="flex-1 py-2 rounded-xl text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 cursor-pointer"
                        >
                          Desligar / Bloquear Acesso
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleStatus(p.id)}
                          className="flex-1 py-2 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                        >
                          {isAguardando ? 'Aprovar e Liberar Acesso' : 'Reativar Acesso'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* ABA: HISTÓRICO COMPLETO (Item 17) */}
        {/* ==================================================== */}
        {activeTab === 'HISTORICO' && (
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="text-base font-bold text-neutral-900">
                Histórico Geral de Entregas
              </h2>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={filtroTexto}
                  onChange={(e) => setFiltroTexto(e.target.value)}
                  placeholder="Buscar apto, morador, porteiro..."
                  className="px-3 py-2 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600"
                />
                <select
                  value={filtroStatusEntrega}
                  onChange={(e) => setFiltroStatusEntrega(e.target.value)}
                  className="px-3 py-2 bg-white border border-neutral-300 rounded-xl text-xs font-medium"
                >
                  <option value="TODAS">Todos os Status</option>
                  <option value="AGUARDANDO_RETIRADA">Aguardando Retirada</option>
                  <option value="PARADAS_1DIA">Paradas (+1 dia)</option>
                  <option value="RETIRADA">Retiradas</option>
                </select>
              </div>
            </div>

            <div className="bg-white rounded-3xl border border-neutral-200 shadow-xs overflow-hidden">
              <div className="divide-y divide-neutral-200">
                {entregas
                  .filter((e) => {
                    if (filtroStatusEntrega === 'PARADAS_1DIA') {
                      if (!isEntregaParadaMaisDeUmDia(e)) return false;
                    } else if (filtroStatusEntrega !== 'TODAS' && e.status !== filtroStatusEntrega) {
                      return false;
                    }
                    if (filtroTexto.trim()) {
                      const q = filtroTexto.toLowerCase();
                      return (
                        e.apartamentoNumero.toLowerCase().includes(q) ||
                        e.moradorPrincipalNome.toLowerCase().includes(q) ||
                        e.empresaEntrega.toLowerCase().includes(q) ||
                        e.registradoPorNome.toLowerCase().includes(q)
                      );
                    }
                    return true;
                  })
                  .map((e) => {
                    const isParada = isEntregaParadaMaisDeUmDia(e);
                    const paradaLabel = getTempoParadaLabel(e);
                    return (
                    <div key={e.id} className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${isParada ? 'bg-rose-50/40' : ''}`}>
                      <div className="flex items-start gap-3">
                        <div className="w-12 h-12 rounded-xl bg-neutral-100 overflow-hidden shrink-0 border border-neutral-200">
                          <img src={e.fotoUrl} alt="" className="w-full h-full object-cover" />
                        </div>
                        <div>
                          <div className="font-bold text-sm text-neutral-900">
                            {e.empresaEntrega} • Apto {e.apartamentoNumero} ({e.moradorPrincipalNome})
                          </div>
                          <div className="text-xs text-neutral-500 mt-0.5">
                            Chegada: {e.dataChegada} às {e.horaChegada} • Registrado por {e.registradoPorNome}
                          </div>
                          {e.status === 'RETIRADA' && (
                            <div className="text-xs text-emerald-700 mt-1 font-medium">
                              Retirada em {e.dataRetirada} às {e.horaRetirada} por {e.retiradoPorNome || 'Morador'}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
                        {isParada && (
                          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 inline-flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3" />
                            {paradaLabel}
                          </span>
                        )}
                        <span
                          className={`text-xs font-bold px-3 py-1 rounded-full whitespace-nowrap ${
                            e.status === 'AGUARDANDO_RETIRADA'
                              ? 'bg-amber-100 text-amber-900'
                              : 'bg-emerald-100 text-emerald-900'
                          }`}
                        >
                          {e.status === 'AGUARDANDO_RETIRADA' ? 'Aguardando' : 'Retirada'}
                        </span>
                      </div>
                    </div>
                  );
                  })}
              </div>
            </div>
          </div>
        )}

        {/* ==================================================== */}
        {/* ABA: CONFIGURAÇÕES & IDENTIDADE VISUAL */}
        {/* ==================================================== */}
        {activeTab === 'CONFIG' && (
          <div className="space-y-6 max-w-3xl">
            {/* Bloco 1: Identidade Visual (Nome e Logotipo para Login) */}
            <form onSubmit={handleSaveCondoIdentity} noValidate className="bg-white p-6 sm:p-7 rounded-3xl border border-neutral-200 shadow-xs space-y-6">
              <div className="flex items-start justify-between gap-4 border-b border-neutral-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="p-1.5 rounded-lg bg-purple-100 text-purple-700">
                      <Palette className="w-4 h-4" />
                    </span>
                    <h3 className="font-bold text-base text-neutral-950">
                      Identidade Visual do Condomínio
                    </h3>
                  </div>
                  <p className="text-xs text-neutral-500 mt-1">
                    Configure o <strong>Nome</strong> e o <strong>Logotipo</strong> que serão exibidos na tela inicial de login para todos os moradores, visitantes e portaria.
                  </p>
                </div>
                {saveCondoFeedback && (
                  <div className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold animate-in fade-in shrink-0 shadow-xs">
                    <Check className="w-4 h-4 text-emerald-600 stroke-[3]" />
                    <span>{saveCondoFeedback}</span>
                  </div>
                )}
              </div>

              {/* Campo: Nome do Condomínio */}
              <div>
                <label className="block text-xs font-bold text-neutral-700 uppercase mb-1.5">
                  Nome Oficial do Condomínio *
                </label>
                <input
                  type="text"
                  value={condoNome}
                  onChange={(e) => setCondoNome(e.target.value)}
                  placeholder="Ex: Condomínio Residencial Parque dos Príncipes"
                  className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-medium focus:bg-white focus:border-purple-600 focus:ring-2 focus:ring-purple-100 transition-all"
                  required
                />
                <span className="text-[11px] text-neutral-400 mt-1 block">
                  Este nome será o título principal em destaque na tela de acesso.
                </span>
              </div>

              {/* Campo: Logotipo do Condomínio */}
              <div className="space-y-3">
                <label className="block text-xs font-bold text-neutral-700 uppercase">
                  Logotipo ou Brasão do Condomínio
                </label>

                {/* Área de exibição e controle do logo atual */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 p-4 rounded-2xl bg-neutral-50 border border-neutral-200">
                  <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl bg-white border border-neutral-300 shadow-inner flex items-center justify-center overflow-hidden shrink-0">
                    {condoLogoUrl ? (
                      <img
                        src={condoLogoUrl}
                        alt="Pré-visualização do logotipo"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="flex flex-col items-center justify-center text-neutral-400 text-center p-2">
                        <Building2 className="w-8 h-8 text-neutral-300" />
                        <span className="text-[9px] font-bold mt-1 text-neutral-400 uppercase">Sem logo</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-2 flex-1 w-full">
                    <div className="flex flex-wrap gap-2">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handleUploadLogoFile}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="px-3.5 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        Carregar Imagem do Dispositivo
                      </button>

                      {condoLogoUrl && (
                        <button
                          type="button"
                          onClick={handleRemoveLogo}
                          className="px-3 py-2 border border-neutral-300 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 text-neutral-600 rounded-xl text-xs font-bold transition-all cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline mr-1" />
                          Remover Logo
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-neutral-500 leading-normal">
                      Formatos aceitos: PNG, JPG, WebP ou SVG. A imagem é otimizada automaticamente.
                    </p>
                  </div>
                </div>

                {/* Opção para informar link/URL direta */}
                <div className="pt-2">
                  <label className="block text-[11px] font-semibold text-neutral-600 mb-1">
                    Ou insira a URL direta da imagem / logotipo:
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-neutral-400 absolute left-3 top-3" />
                    <input
                      type="text"
                      value={condoLogoUrl}
                      onChange={(e) => setCondoLogoUrl(e.target.value)}
                      placeholder="https://exemplo.com/minha-imagem.png ou cole link da imagem"
                      className="w-full pl-9 pr-3 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:bg-white focus:border-purple-600 transition-all font-mono"
                    />
                  </div>
                </div>

                {/* Galeria de Modelos & Brasões Rápidos */}
                <div className="pt-3">
                  <span className="text-xs font-bold text-neutral-700 flex items-center gap-1.5 mb-2">
                    <Sparkles className="w-3.5 h-3.5 text-amber-500" />
                    Modelos Rápidos de Inspiração (Clique para selecionar):
                  </span>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {LOGO_PRESETS.map((preset) => (
                      <button
                        key={preset.name}
                        type="button"
                        onClick={() => setCondoLogoUrl(preset.url)}
                        className={`p-2 rounded-2xl border text-left flex flex-col items-center gap-1.5 transition-all cursor-pointer ${
                          condoLogoUrl === preset.url
                            ? 'border-purple-600 bg-purple-50 ring-2 ring-purple-200'
                            : 'border-neutral-200 bg-white hover:border-purple-300 hover:bg-neutral-50'
                        }`}
                      >
                        <img
                          src={preset.url}
                          alt={preset.name}
                          className="w-14 h-14 rounded-xl object-cover shadow-xs border border-neutral-200"
                        />
                        <span className="text-[11px] font-bold text-neutral-800 text-center leading-tight line-clamp-1">
                          {preset.name}
                        </span>
                        <span className="text-[9px] text-neutral-500 text-center line-clamp-1">
                          {preset.desc}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Campo: Endereço do Condomínio */}
              <div>
                <label className="block text-xs font-bold text-neutral-700 uppercase mb-1.5">
                  Endereço / Localização
                </label>
                <input
                  type="text"
                  value={condoEndereco}
                  onChange={(e) => setCondoEndereco(e.target.value)}
                  placeholder="Ex: Av. Paulista, 1000 - Bela Vista, São Paulo - SP"
                  className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-medium focus:bg-white focus:border-purple-600 focus:ring-2 focus:ring-purple-100 transition-all"
                />
              </div>

              {/* CARD DE SIMULAÇÃO DA TELA DE LOGIN */}
              <div className="rounded-2xl p-4 sm:p-5 bg-neutral-900 text-neutral-100 border border-neutral-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-purple-300 uppercase tracking-wider flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-purple-400" />
                    Simulação: Como os usuários verão na Tela de Login
                  </span>
                  <span className="text-[10px] bg-neutral-800 text-neutral-300 px-2 py-0.5 rounded-full border border-neutral-700">
                    Prévia ao vivo
                  </span>
                </div>

                <div className="bg-white text-neutral-900 rounded-2xl p-5 border border-neutral-200 shadow-md text-center max-w-md mx-auto">
                  {condoLogoUrl ? (
                    <div className="inline-flex items-center justify-center mb-2.5">
                      <img
                        src={condoLogoUrl}
                        alt="Logotipo"
                        className="w-16 h-16 rounded-xl object-cover shadow-md border border-neutral-200 bg-white"
                      />
                    </div>
                  ) : (
                    <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-blue-600 text-white shadow-md shadow-blue-500/25 mb-2.5">
                      <Building2 className="w-7 h-7" />
                    </div>
                  )}
                  <h4 className="text-lg font-black text-neutral-950 tracking-tight">
                    {condoNome || 'Nome do Condomínio'}
                  </h4>
                  <p className="text-[11px] font-semibold text-blue-600 uppercase tracking-wide mt-0.5">
                    {condoEndereco || 'Portaria Digital & Gestão de Encomendas'}
                  </p>
                </div>
              </div>

              {/* Botão de Salvar e Feedback Instantâneo */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-neutral-100">
                <div className="text-xs text-neutral-500">
                  {saveCondoFeedback ? (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-bold bg-emerald-50 px-3 py-1.5 rounded-xl border border-emerald-200">
                      <Check className="w-4 h-4 text-emerald-600 stroke-[2.5]" />
                      {saveCondoFeedback}
                    </span>
                  ) : (
                    <span className="text-neutral-400 text-[11px]">
                      As alterações entram em vigor imediatamente após salvar.
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleSaveCondoIdentity}
                  disabled={isSavingCondo}
                  id="btn-salvar-identidade-condominio"
                  className={`w-full sm:w-auto px-6 py-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-2 transition-all shadow-md cursor-pointer active:scale-95 ${
                    saveCondoFeedback
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-purple-600 hover:bg-purple-700 text-white disabled:opacity-50'
                  }`}
                >
                  {isSavingCondo ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      <span>Salvando...</span>
                    </>
                  ) : saveCondoFeedback ? (
                    <>
                      <Check className="w-4 h-4 stroke-[3]" />
                      <span>Salvo com Sucesso!</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Salvar Nome e Logotipo do Condomínio</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {/* Bloco 2: Regras Operacionais */}
            <div className="bg-white p-6 rounded-3xl border border-neutral-200 shadow-xs space-y-4">
              <h3 className="font-bold text-base text-neutral-900">Política de Notificações</h3>
              <p className="text-xs text-neutral-500">
                Defina como os moradores cadastrados serão notificados quando uma encomenda chegar na portaria.
              </p>

              <div className="space-y-2.5 pt-1">
                <label className="flex items-center gap-3 p-3.5 rounded-2xl border border-neutral-200 cursor-pointer hover:bg-neutral-50 transition-colors">
                  <input
                    type="radio"
                    name="notifyMode"
                    checked={condominio?.notifyMode === 'TODOS'}
                    onChange={() => handleUpdateNotifyMode('TODOS')}
                    className="w-4 h-4 text-purple-600 focus:ring-purple-500"
                  />
                  <div className="text-xs">
                    <strong className="block text-neutral-950 font-bold">Todos os moradores do apartamento recebem</strong>
                    <span className="text-neutral-500">Qualquer morador cadastrado no apto recebe o aviso push/WhatsApp no celular</span>
                  </div>
                </label>

                <label className="flex items-center gap-3 p-3.5 rounded-2xl border border-neutral-200 cursor-pointer hover:bg-neutral-50 transition-colors">
                  <input
                    type="radio"
                    name="notifyMode"
                    checked={condominio?.notifyMode === 'PRINCIPAL'}
                    onChange={() => handleUpdateNotifyMode('PRINCIPAL')}
                    className="w-4 h-4 text-purple-600 focus:ring-purple-500"
                  />
                  <div className="text-xs">
                    <strong className="block text-neutral-950 font-bold">Apenas o morador titular/principal recebe</strong>
                    <span className="text-neutral-500">Apenas o morador assinalado como titular recebe o aviso de chegada</span>
                  </div>
                </label>
              </div>
            </div>

            {/* Informações sobre Banco de Dados Multi-Condomínio */}
            <div className="bg-neutral-900 text-white p-6 rounded-3xl shadow-md space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-sm text-neutral-200 flex items-center gap-2">
                  <Database className="w-4 h-4 text-emerald-400" />
                  Acesso Multi-Condomínio & Banco de Dados
                </h4>
                {condominio?.codigoAcesso && (
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    {copiedInvite ? 'Link Copiado!' : `Convite: ?condo=${condominio.codigoAcesso}`}
                  </button>
                )}
              </div>
              <p className="text-xs text-neutral-400 leading-relaxed">
                Cada condomínio opera de forma isolada pelo seu identificador único (<code>{condominio?.id}</code>) com login autenticado por senha. Envie o código <strong>{condominio?.codigoAcesso || condominio?.id}</strong> para moradores e porteiros acessarem diretamente este condomínio.
              </p>
            </div>

            {/* Bloco 3: Rotina de Backup Diário do Banco de Dados */}
            <BackupDiarioPanel currentUser={currentUser} condominio={condominio} />
          </div>
        )}
      </main>

      {/* ==================================================== */}
      {/* MODAL: NOVO BLOCO */}
      {/* ==================================================== */}
      {isBlocoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-4">
            <h3 className="font-bold text-base text-neutral-900">Cadastrar Novo Bloco</h3>
            <input
              type="text"
              value={novoBlocoNome}
              onChange={(e) => setNovoBlocoNome(e.target.value)}
              placeholder="Ex: Bloco C, Torre Sul..."
              className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setIsBlocoModalOpen(false)}
                className="flex-1 py-2.5 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleAddBloco}
                className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700"
              >
                Salvar Bloco
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: NOVO APARTAMENTO */}
      {/* ==================================================== */}
      {isAptoModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
            <h3 className="font-bold text-base text-neutral-900">Cadastrar Apartamento</h3>

            {blocos.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1">Bloco:</label>
                <select
                  value={novoAptoBlocoId}
                  onChange={(e) => setNovoAptoBlocoId(e.target.value)}
                  className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
                >
                  {blocos.map((b) => (
                    <option key={b.id} value={b.id}>{b.nome}</option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1">Nº do Apartamento *:</label>
                <input
                  type="text"
                  value={novoAptoNumero}
                  onChange={(e) => setNovoAptoNumero(e.target.value)}
                  placeholder="Ex: 1703"
                  className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1">Andar (opcional):</label>
                <input
                  type="text"
                  value={novoAptoAndar}
                  onChange={(e) => setNovoAptoAndar(e.target.value)}
                  placeholder="Ex: 17º Andar"
                  className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
                />
              </div>
            </div>

            {/* Cadastro rápido opcional do morador já ao criar o apartamento */}
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-2xl p-3 space-y-2.5">
              <div className="text-[11px] font-bold text-emerald-900 flex items-center gap-1.5">
                <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                Morador para aviso de entrega (opcional agora)
              </div>
              <input
                type="text"
                value={novoAptoMoradorNome}
                onChange={(e) => setNovoAptoMoradorNome(e.target.value)}
                placeholder="Nome do morador (ex: João Silva)"
                className="w-full p-2.5 bg-white border border-emerald-200 rounded-xl text-xs"
              />
              <input
                type="text"
                value={novoAptoMoradorTelefone}
                onChange={(e) => setNovoAptoMoradorTelefone(e.target.value)}
                placeholder="WhatsApp com DDD (ex: 11999998888)"
                className="w-full p-2.5 bg-white border border-emerald-200 rounded-xl text-xs"
              />
            </div>

            {aptoModalError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700">
                {aptoModalError}
              </div>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsAptoModalOpen(false)}
                className="flex-1 py-2.5 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={!novoAptoNumero.trim() || isSavingApto}
                onClick={handleAddApartamento}
                className="flex-1 py-2.5 bg-blue-600 text-white rounded-xl text-xs font-bold hover:bg-blue-700 disabled:opacity-50"
              >
                {isSavingApto ? 'Salvando...' : 'Salvar Apto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: NOVO USUÁRIO (MORADOR OU PORTEIRO) */}
      {/* ==================================================== */}
      {isUserModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-5 shadow-2xl space-y-3.5 max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-bold text-base text-neutral-900">
                  Cadastrar {userModalRole === 'MORADOR' ? 'Morador' : 'Porteiro'}
                </h3>
                {userModalRole === 'MORADOR' && userModalLockedApto && (
                  <span className="inline-flex items-center gap-1 mt-1 text-[11px] font-bold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-0.5 rounded-lg">
                    <Building2 className="w-3 h-3" />
                    {userModalLockedApto.blocoNome ? `${userModalLockedApto.blocoNome} • ` : ''}
                    Apto {userModalLockedApto.numero}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => {
                  setIsUserModalOpen(false);
                  setUserModalLockedApto(null);
                  setUserModalError('');
                }}
                className="p-1 text-neutral-400 hover:text-neutral-700 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">Nome Completo *:</label>
              <input
                type="text"
                value={userNome}
                onChange={(e) => setUserNome(e.target.value)}
                placeholder="Ex: Ana Beatriz de Souza"
                className="w-full p-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1 flex items-center gap-1">
                <Phone className="w-3.5 h-3.5 text-emerald-600" />
                <span>
                  WhatsApp / Telefone {userModalRole === 'MORADOR' ? '*' : '(opcional)'}:
                </span>
              </label>
              <input
                type="text"
                value={userTelefone}
                onChange={(e) => setUserTelefone(e.target.value)}
                placeholder="(11) 98888-7777"
                className="w-full p-2.5 bg-emerald-50/40 border border-emerald-300 rounded-xl text-sm focus:bg-white"
              />
              {userModalRole === 'MORADOR' && (
                <p className="text-[11px] text-emerald-700 mt-1">
                  Número usado para enviar a mensagem automática de retirada de mercadoria.
                </p>
              )}
            </div>

            {userModalRole === 'MORADOR' && !userModalLockedApto && (
              <div>
                <label className="block text-xs font-semibold text-neutral-600 mb-1">Vincular ao Apartamento:</label>
                <select
                  value={userAptoId}
                  onChange={(e) => setUserAptoId(e.target.value)}
                  className="w-full p-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
                >
                  {apartamentos.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.blocoNome ? `${a.blocoNome} - ` : ''}Apto {a.numero}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                E-mail de Acesso {userModalRole === 'MORADOR' ? '(opcional — p/ login no app)' : '*'}:
              </label>
              <input
                type="email"
                value={userEmail}
                onChange={(e) => setUserEmail(e.target.value)}
                placeholder="Ex: ana@email.com"
                className="w-full p-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-neutral-600 mb-1">
                Senha Inicial {userModalRole === 'MORADOR' ? '(opcional — mín. 6 dígitos)' : '(mín. 6 dígitos)'}:
              </label>
              <input
                type="password"
                value={userSenha}
                onChange={(e) => setUserSenha(e.target.value)}
                placeholder="Crie uma senha se o usuário for logar no app"
                className="w-full p-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm"
              />
            </div>

            {userModalRole === 'MORADOR' && (
              <label className="flex items-center gap-2 text-xs font-medium text-neutral-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={userIsPrincipal}
                  onChange={(e) => setUserIsPrincipal(e.target.checked)}
                  className="rounded text-blue-600"
                />
                <span>Definir como morador principal do apartamento</span>
              </label>
            )}

            {userModalError && (
              <div className="p-2.5 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-700">
                {userModalError}
              </div>
            )}

            <div className="flex gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsUserModalOpen(false);
                  setUserModalLockedApto(null);
                  setUserModalError('');
                }}
                className="flex-1 py-2.5 border border-neutral-300 rounded-xl text-xs font-bold text-neutral-700"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isSavingUser}
                onClick={handleAddUsuario}
                className="flex-1 py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold hover:bg-emerald-700 disabled:opacity-50"
              >
                {isSavingUser
                  ? 'Salvando...'
                  : userModalRole === 'MORADOR'
                  ? 'Salvar Morador'
                  : 'Salvar Porteiro'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: BUSCAR ENTREGAS RETIRADAS NO BANCO DE DADOS POR APARTAMENTO */}
      {isBuscaRetiradasOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="bg-white rounded-t-3xl sm:rounded-3xl max-w-xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden animate-in slide-in-from-bottom sm:zoom-in-95 duration-150">
            <div className="bg-neutral-900 text-white p-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-emerald-600 flex items-center justify-center shrink-0">
                  <Search className="w-4 h-4 text-white" />
                </div>
                <div>
                  <h3 className="font-bold text-base leading-tight">Buscar Entregas Retiradas</h3>
                  <p className="text-xs text-neutral-400">
                    Consulta no banco de dados pelo número do apartamento
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBuscaRetiradasOpen(false)}
                className="p-1.5 text-neutral-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 overflow-y-auto flex-1 space-y-4">
              <form onSubmit={handleBuscarRetiradasPorApto} className="space-y-2.5">
                <label className="block text-xs font-bold text-neutral-700 uppercase">
                  Número do Apartamento
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={buscaRetiradasApto}
                    onChange={(e) => setBuscaRetiradasApto(e.target.value)}
                    placeholder="Ex: 101, 102, 201..."
                    autoFocus
                    className="flex-1 px-3.5 py-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm font-bold focus:bg-white focus:ring-2 focus:ring-emerald-600 focus:outline-hidden"
                    required
                  />
                  <button
                    type="submit"
                    disabled={isBuscandoRetiradas || !buscaRetiradasApto.trim()}
                    className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 cursor-pointer"
                  >
                    <Search className="w-4 h-4" />
                    {isBuscandoRetiradas ? 'Buscando...' : 'Buscar'}
                  </button>
                </div>

                {apartamentos.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {apartamentos.map((apto) => (
                      <button
                        key={apto.id}
                        type="button"
                        onClick={() => handleBuscarRetiradasPorApto(undefined, apto.numero)}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                          buscaRetiradasApto.trim().toLowerCase() === apto.numero.toLowerCase()
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-neutral-50 text-neutral-700 border-neutral-200 hover:border-emerald-400'
                        }`}
                      >
                        Apto {apto.numero}
                      </button>
                    ))}
                  </div>
                )}
              </form>

              {isBuscandoRetiradas && (
                <div className="py-8 text-center text-xs text-neutral-500 flex flex-col items-center gap-2">
                  <div className="w-6 h-6 border-2 border-emerald-600 border-t-transparent rounded-full animate-spin" />
                  <span>Consultando banco de dados...</span>
                </div>
              )}

              {!isBuscandoRetiradas && buscaRetiradasRealizada && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold text-neutral-700 border-b border-neutral-100 pb-2">
                    <span>
                      Entregas retiradas do Apto {buscaRetiradasApto.trim()}
                    </span>
                    <span className="bg-emerald-100 text-emerald-800 px-2.5 py-0.5 rounded-full">
                      {resultadosBuscaRetiradas.length} encontrada{resultadosBuscaRetiradas.length !== 1 ? 's' : ''}
                    </span>
                  </div>

                  {resultadosBuscaRetiradas.length === 0 ? (
                    <div className="bg-neutral-50 border border-dashed border-neutral-300 rounded-2xl p-6 text-center text-xs text-neutral-500">
                      Nenhuma entrega retirada encontrada no banco de dados para o apartamento{' '}
                      <strong>{buscaRetiradasApto.trim()}</strong>.
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {resultadosBuscaRetiradas.map((item) => (
                        <div
                          key={item.id}
                          className="bg-neutral-50 border border-neutral-200 rounded-2xl p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start gap-3">
                            <div className="w-14 h-14 rounded-xl bg-white border border-neutral-200 overflow-hidden shrink-0">
                              <img
                                src={item.fotoUrl}
                                alt={item.empresaEntrega}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                <span className="font-bold text-sm text-neutral-900">
                                  {item.empresaEntrega}
                                </span>
                                <span className="text-[11px] font-bold bg-emerald-100 text-emerald-800 px-2 py-0.5 rounded-full">
                                  Retirada
                                </span>
                              </div>
                              <div className="text-xs text-neutral-700 font-medium mt-0.5">
                                {item.blocoNome ? `${item.blocoNome} • ` : ''}
                                Apto {item.apartamentoNumero} — {item.moradorPrincipalNome}
                              </div>
                              <div className="text-[11px] text-neutral-500 mt-1">
                                Chegada: {item.dataChegada} às {item.horaChegada} • Porteiro: {item.registradoPorNome}
                              </div>
                              <div className="text-[11px] text-emerald-700 font-semibold mt-0.5">
                                Retirada em {item.dataRetirada || '-'} às {item.horaRetirada || '-'} por{' '}
                                {item.retiradoPorNome || 'Morador'}
                              </div>
                              {item.codigoBarras && (
                                <div className="text-[11px] font-mono text-neutral-600 mt-0.5">
                                  Cód. Barras: {item.codigoBarras}
                                </div>
                              )}
                            </div>
                          </div>

                          {item.assinaturaUrl && (
                            <div className="bg-white border border-neutral-200 rounded-xl p-2">
                              <span className="text-[10px] font-bold uppercase text-neutral-500 block mb-1">
                                Assinatura de Retirada Salva:
                              </span>
                              <img
                                src={item.assinaturaUrl}
                                alt="Assinatura de retirada"
                                className="w-full h-24 object-contain bg-white"
                              />
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: CONFIRMAR DESLIGAMENTO E BLOQUEIO DE PORTEIRO */}
      {/* ==================================================== */}
      {porteiroDesligarAlvo && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 shadow-2xl space-y-4">
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2 font-bold text-rose-700">
                <ShieldCheck className="w-5 h-5 text-rose-600" />
                <span>Desligar Funcionário &amp; Bloquear Acesso</span>
              </div>
              <button
                type="button"
                onClick={() => setPorteiroDesligarAlvo(null)}
                className="p-1 text-neutral-400 hover:text-neutral-600 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-xs text-neutral-700 space-y-2 leading-relaxed">
              <p>
                Você está bloqueando o acesso de <strong>{porteiroDesligarAlvo.nome}</strong> ({porteiroDesligarAlvo.email}).
              </p>
              <p className="bg-rose-50 border border-rose-200 text-rose-900 p-2.5 rounded-xl font-medium">
                Todas as sessões ativas desse funcionário no celular ou computador serão desconectadas imediatamente, e novos registros pela tela de login exigirão aprovação sua.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                Motivo do bloqueio (opcional)
              </label>
              <input
                type="text"
                value={motivoDesligamento}
                onChange={(e) => setMotivoDesligamento(e.target.value)}
                placeholder="Ex: Desligamento / Fim de contrato"
                className="w-full p-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs focus:bg-white focus:ring-2 focus:ring-rose-500 focus:outline-hidden"
              />
            </div>

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                disabled={isAlterandoStatus}
                onClick={() => setPorteiroDesligarAlvo(null)}
                className="flex-1 py-2.5 rounded-xl border border-neutral-300 text-xs font-bold text-neutral-700 hover:bg-neutral-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={isAlterandoStatus}
                onClick={handleConfirmarDesligamento}
                className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                {isAlterandoStatus ? 'Bloqueando...' : 'Confirmar Desligamento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
