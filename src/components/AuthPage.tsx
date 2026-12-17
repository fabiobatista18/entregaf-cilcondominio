import React, { useState, useEffect } from 'react';
import { 
  Building2, 
  Shield, 
  User as UserIcon, 
  Lock, 
  Mail, 
  ArrowRight, 
  CheckCircle2, 
  Phone, 
  Home, 
  KeyRound, 
  Briefcase, 
  Clock, 
  Layers, 
  BadgeCheck,
  Sparkles,
  Info,
  ChevronRight,
  Search,
  Crown,
  X,
  ShieldAlert
} from 'lucide-react';
import { User, UserRole, Bloco, Apartamento, Condominio, PlatformSettings, SuperAdminUser } from '../types';
import { 
  login, 
  registerUser, 
  resetPassword, 
  getBlocos, 
  getApartamentos,
  getCondominio,
  getCondominiosPublicos,
  buscarCondominioPorCodigo,
  getEstruturaCondominioPublica,
  setActiveCondominiumId,
  consumeSessionRevokedNotice
} from '../services/firebase';
import {
  checkSuperAdminSetupStatus,
  DEFAULT_PLATFORM_SETTINGS,
  fetchPublicPlatformSettings,
  loginSuperAdmin,
  setupLocalSandboxSuperAdmin,
} from '../services/superAdminService';
import { PWAInstallButton } from './PWAInstallButton';

interface AuthPageProps {
  onLoginSuccess: (user: User) => void;
  onSuperAdminLoginSuccess?: (superAdmin: SuperAdminUser) => void;
  initialMode?: 'LOGIN' | 'REGISTER';
  initialRole?: UserRole;
}

export const AuthPage: React.FC<AuthPageProps> = ({ 
  onLoginSuccess, 
  onSuperAdminLoginSuccess,
  initialMode = 'LOGIN',
  initialRole = 'MORADOR' 
}) => {
  const [mode, setMode] = useState<'LOGIN' | 'REGISTER'>(initialMode);
  const [selectedRole, setSelectedRole] = useState<UserRole>(initialRole);

  // Estados do formulário de Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  
  // Estados do formulário de Cadastro
  const [nome, setNome] = useState('');
  const [email, setEmail] = useState('');
  const [telefone, setTelefone] = useState('');
  const [senha, setSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');

  // Dados e Identidade do Condomínio (Multi-Condomínio)
  const [condominio, setCondominio] = useState<Condominio | null>(null);
  const [condominiosLista, setCondominiosLista] = useState<Condominio[]>([]);
  const [codigoCondoInput, setCodigoCondoInput] = useState('');
  const [codigoBuscaFeedback, setCodigoBuscaFeedback] = useState('');
  const [isBuscandoCondo, setIsBuscandoCondo] = useState(false);

  // Campos específicos do Morador
  const [blocos, setBlocos] = useState<Bloco[]>([]);
  const [apartamentos, setApartamentos] = useState<Apartamento[]>([]);
  const [blocoId, setBlocoId] = useState('');
  const [apartamentoId, setApartamentoId] = useState('');
  const [blocoManual, setBlocoManual] = useState('');
  const [aptoManual, setAptoManual] = useState('');
  const [modoUnidade, setModoUnidade] = useState<'MANUAL' | 'LISTA'>('MANUAL');
  const [isNovoBloco, setIsNovoBloco] = useState(false);
  const [novoBlocoNome, setNovoBlocoNome] = useState('');
  const [isNovoApto, setIsNovoApto] = useState(false);
  const [novoAptoNumero, setNovoAptoNumero] = useState('');
  const [isPrincipal, setIsPrincipal] = useState(true);

  // Campos específicos da Portaria
  const [turno, setTurno] = useState('06:00 às 14:00 (Manhã)');
  const [codigoCracha, setCodigoCracha] = useState('');

  // Campos específicos do Síndico (Novo Condomínio)
  const [condominioNome, setCondominioNome] = useState('');
  const [novoCodigoAcesso, setNovoCodigoAcesso] = useState('');
  const [cargo, setCargo] = useState('Síndico(a) Geral');

  // Controle de carregamento e feedback
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [forgotSent, setForgotSent] = useState(false);
  const [platformSettings, setPlatformSettings] = useState<PlatformSettings>(DEFAULT_PLATFORM_SETTINGS);

  // Acesso restrito do Super Admin
  const [showSuperAdminModal, setShowSuperAdminModal] = useState(false);
  const [saSetupStatus, setSaSetupStatus] = useState<{ configured: boolean; mode: 'SUPABASE' | 'LOCAL' } | null>(null);
  const [saUsuario, setSaUsuario] = useState('');
  const [saSenha, setSaSenha] = useState('');
  const [saNome, setSaNome] = useState('');
  const [saConfirmarSenha, setSaConfirmarSenha] = useState('');
  const [saLoading, setSaLoading] = useState(false);
  const [saError, setSaError] = useState('');

  const handleOpenSuperAdminModal = async () => {
    setSaError('');
    setSaSenha('');
    setSaConfirmarSenha('');
    setShowSuperAdminModal(true);
    try {
      const status = await checkSuperAdminSetupStatus();
      setSaSetupStatus(status);
    } catch {
      setSaSetupStatus({ configured: true, mode: 'SUPABASE' });
    }
  };

  const handleSuperAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaError('');
    setSaLoading(true);
    try {
      if (saSetupStatus?.mode === 'LOCAL' && !saSetupStatus.configured) {
        if (saSenha !== saConfirmarSenha) {
          throw new Error('As senhas digitadas não conferem.');
        }
        const profile = await setupLocalSandboxSuperAdmin({
          usuario: saUsuario,
          senha: saSenha,
          nome: saNome || 'Super Administrador',
        });
        setShowSuperAdminModal(false);
        onSuperAdminLoginSuccess?.(profile);
        return;
      }

      const profile = await loginSuperAdmin(saUsuario, saSenha);
      setShowSuperAdminModal(false);
      onSuperAdminLoginSuccess?.(profile);
    } catch (err) {
      setSaError(err instanceof Error ? err.message : 'Erro ao autenticar Super Admin.');
    } finally {
      setSaLoading(false);
    }
  };

  const selecionarCondominioAtivo = async (target: Condominio) => {
    setActiveCondominiumId(target.id);
    setCondominio(target);
    setCodigoCondoInput(target.codigoAcesso || '');
    setBlocoId('');
    setApartamentoId('');
    try {
      const est = await getEstruturaCondominioPublica(target.id);
      setBlocos(est.blocos);
      setApartamentos(est.apartamentos);
    } catch {
      const [blList, apList] = await Promise.all([getBlocos(), getApartamentos()]);
      setBlocos(blList);
      setApartamentos(apList);
    }
  };

  // Carregar condomínios, blocos, apartamentos e identidade do condomínio ativo
  useEffect(() => {
    async function loadEstrutura() {
      try {
        const params = new URLSearchParams(window.location.search);
        const condoCodeParam = params.get('condo');

        let condoAtual: Condominio | null = null;
        if (condoCodeParam) {
          condoAtual = await buscarCondominioPorCodigo(condoCodeParam);
        }

        const [listaCondos, fallbackCondo, pubCfg] = await Promise.all([
          getCondominiosPublicos(),
          condoAtual ? Promise.resolve(condoAtual) : getCondominio(),
          fetchPublicPlatformSettings(),
        ]);

        setPlatformSettings(pubCfg);
        setCondominiosLista(listaCondos);
        const escolhido = condoAtual || fallbackCondo;
        if (escolhido) {
          await selecionarCondominioAtivo(escolhido);
        } else {
          const [blList, apList] = await Promise.all([getBlocos(), getApartamentos()]);
          setBlocos(blList);
          setApartamentos(apList);
        }
      } catch (err) {
        console.warn('Erro ao carregar estrutura:', err);
      }
    }
    loadEstrutura();

    const revokedNotice = consumeSessionRevokedNotice();
    if (revokedNotice) {
      setMode('LOGIN');
      setErrorMsg(revokedNotice);
    }

    const handleCondoUpdate = (e: any) => {
      if (e?.detail) {
        setCondominio(e.detail);
        setCodigoCondoInput(e.detail.codigoAcesso || '');
      }
    };
    window.addEventListener('condominio-updated', handleCondoUpdate);
    return () => {
      window.removeEventListener('condominio-updated', handleCondoUpdate);
    };
  }, []);

  const handleBuscarCondoPorCodigo = async () => {
    if (!codigoCondoInput.trim()) return;
    setIsBuscandoCondo(true);
    setCodigoBuscaFeedback('');
    try {
      const found = await buscarCondominioPorCodigo(codigoCondoInput.trim());
      if (found) {
        await selecionarCondominioAtivo(found);
        setCodigoBuscaFeedback(`Condomínio "${found.nome}" selecionado.`);
      } else {
        setCodigoBuscaFeedback('Nenhum condomínio ativo encontrado com esse código.');
      }
    } finally {
      setIsBuscandoCondo(false);
    }
  };

  // Filtrar apartamentos pelo bloco selecionado
  const aptosDoBloco = apartamentos.filter((a) => !blocoId || a.blocoId === blocoId);

  // Submissão do Login
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setIsLoading(true);

    try {
      const user = await login(loginEmail, loginPassword);
      setSuccessMsg(`Bem-vindo(a) de volta, ${user.nome}! Redirecionando...`);
      setTimeout(() => {
        onLoginSuccess(user);
      }, 500);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao realizar login.';
      setErrorMsg(msg);
      setIsLoading(false);
    }
  };

  // Submissão do Cadastro
  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');

    // Validações básicas
    if (!nome.trim()) {
      setErrorMsg('Por favor, informe seu nome completo.');
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      setErrorMsg('Por favor, informe um endereço de e-mail válido.');
      return;
    }
    if (!telefone.trim()) {
      setErrorMsg('Por favor, informe seu telefone de contato.');
      return;
    }
    if (!senha || senha.length < 6) {
      setErrorMsg('A senha deve ter pelo menos 6 caracteres para acesso seguro.');
      return;
    }
    if (senha !== confirmarSenha) {
      setErrorMsg('As senhas digitadas não coincidem.');
      return;
    }

    // Validações de Morador e Porteiro: exigir condomínio selecionado
    if (selectedRole !== 'ADMIN' && !condominio?.id) {
      setErrorMsg('Informe o código do condomínio ou selecione seu condomínio antes de cadastrar.');
      return;
    }

    // Validações de Morador
    if (selectedRole === 'MORADOR') {
      const aptoFinal = modoUnidade === 'MANUAL'
        ? aptoManual.trim()
        : (isNovoApto ? novoAptoNumero.trim() : (apartamentos.find((a) => a.id === apartamentoId)?.numero || aptoManual.trim()));

      if (!aptoFinal) {
        setErrorMsg('Por favor, informe ou digite o número do seu apartamento/unidade.');
        return;
      }
    }

    // Validações de Portaria
    if (selectedRole === 'PORTEIRO' && !codigoCracha.trim()) {
      setErrorMsg('Informe seu código de identificação ou matrícula da portaria.');
      return;
    }

    // Validações de Síndico
    if (selectedRole === 'ADMIN' && !platformSettings.permitirAutoCadastroSindico) {
      setErrorMsg('O cadastro de novos condomínios está restrito ao Super Admin no momento.');
      return;
    }
    if (selectedRole === 'ADMIN' && !condominioNome.trim()) {
      setErrorMsg('Informe o nome do novo condomínio que deseja cadastrar.');
      return;
    }

    setIsLoading(true);

    try {
      const user = await registerUser({
        nome: nome.trim(),
        email: email.trim(),
        telefone: telefone.trim(),
        senha,
        role: selectedRole,
        condominiumId: selectedRole !== 'ADMIN' ? condominio?.id : undefined,
        blocoId: modoUnidade === 'LISTA' && !isNovoBloco && blocoId ? blocoId : undefined,
        apartamentoId: modoUnidade === 'LISTA' && !isNovoApto && apartamentoId ? apartamentoId : undefined,
        blocoNome: modoUnidade === 'MANUAL' 
          ? (blocoManual.trim() || undefined) 
          : (isNovoBloco ? novoBlocoNome.trim() : undefined),
        apartamentoNumero: modoUnidade === 'MANUAL' 
          ? aptoManual.trim() 
          : (isNovoApto ? novoAptoNumero.trim() : (apartamentos.find((a) => a.id === apartamentoId)?.numero || aptoManual.trim() || undefined)),
        novoBlocoNome: isNovoBloco ? novoBlocoNome.trim() : undefined,
        novoAptoNumero: isNovoApto ? novoAptoNumero.trim() : undefined,
        isPrincipal,
        turno: selectedRole === 'PORTEIRO' ? turno : undefined,
        cargo: selectedRole === 'ADMIN' ? cargo : selectedRole === 'PORTEIRO' ? `Portaria (${codigoCracha})` : undefined,
        condominioNome: selectedRole === 'ADMIN' ? condominioNome.trim() : undefined,
        codigoAcesso: selectedRole === 'ADMIN' ? (novoCodigoAcesso.trim() || undefined) : undefined,
      });

      if (user.requiresAdminApproval) {
        setSuccessMsg('Cadastro de porteiro enviado! Por segurança, aguarde o síndico liberar seu acesso na aba Porteiros do painel.');
        setLoginEmail(email.trim());
        setMode('LOGIN');
        setIsLoading(false);
        return;
      }

      if (user.requiresEmailConfirmation) {
        setSuccessMsg('Cadastro criado! Enviamos um link de confirmação para o seu e-mail. Confirme seu e-mail e faça login abaixo.');
        setLoginEmail(email.trim());
        setMode('LOGIN');
        setIsLoading(false);
        return;
      }

      const roleLabels: Record<UserRole, string> = {
        MORADOR: 'Área do Morador',
        PORTEIRO: 'Tela da Portaria',
        ADMIN: 'Painel do Síndico',
      };

      setSuccessMsg(`Conta criada com sucesso! Acessando a ${roleLabels[user.role]}...`);
      setTimeout(() => {
        onLoginSuccess(user);
      }, 700);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Erro ao cadastrar usuário.';
      setErrorMsg(msg);
      setIsLoading(false);
    }
  };

  // Recuperação de senha
  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!loginEmail) {
      setErrorMsg('Digite seu e-mail cadastrado no campo de e-mail.');
      return;
    }
    try {
      await resetPassword(loginEmail);
      setForgotSent(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Não foi possível enviar o link de redefinição.';
      setErrorMsg(msg);
    }
  };

  return (
    <div className="min-h-screen bg-linear-to-br from-neutral-900 via-neutral-950 to-neutral-900 text-neutral-100 flex flex-col justify-center items-center p-4 sm:p-6 selection:bg-blue-600 selection:text-white">
      {/* Decoração sutil de fundo */}
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(37,99,235,0.12),transparent_50%)] pointer-events-none" />

      {/* Caixa Principal */}
      <div className="w-full max-w-xl bg-white text-neutral-900 rounded-3xl p-6 sm:p-9 shadow-2xl border border-neutral-200 relative z-10 my-4 animate-in fade-in duration-300">
        
        {/* Cabeçalho do Condomínio com Nome e Logotipo personalizados */}
        <div className="text-center mb-6">
          {condominio?.logoUrl ? (
            <div className="inline-flex items-center justify-center mb-3">
              <img
                src={condominio.logoUrl}
                alt={condominio.nome || 'Logotipo do Condomínio'}
                className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl object-cover shadow-lg border border-neutral-200 bg-white"
              />
            </div>
          ) : (
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-blue-600 text-white shadow-xl shadow-blue-500/25 mb-3">
              <Building2 className="w-8 h-8" />
            </div>
          )}
          <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-neutral-950">
            {condominio?.nome || 'Condomínio Residencial'}
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-blue-600 tracking-wide mt-1 uppercase">
            {condominio?.endereco || 'Portaria Digital & Gestão de Encomendas'}
          </p>
          <div className="mt-3 max-w-xs mx-auto">
            <PWAInstallButton variant="card" />
          </div>
        </div>

        {/* Abas Alternadoras: ENTRAR / CADASTRAR-SE */}
        <div className="grid grid-cols-2 p-1.5 bg-neutral-100 rounded-2xl mb-6 border border-neutral-200">
          <button
            type="button"
            onClick={() => {
              setMode('LOGIN');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-all ${
              mode === 'LOGIN'
                ? 'bg-white text-blue-700 shadow-md border border-neutral-200/60'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Acessar Minha Conta
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('REGISTER');
              setErrorMsg('');
              setSuccessMsg('');
            }}
            className={`py-2.5 text-xs sm:text-sm font-bold rounded-xl transition-all ${
              mode === 'REGISTER'
                ? 'bg-white text-blue-700 shadow-md border border-neutral-200/60'
                : 'text-neutral-600 hover:text-neutral-900'
            }`}
          >
            Criar Novo Cadastro
          </button>
        </div>

        {/* Alertas de Erro ou Sucesso */}
        {errorMsg && (
          <div className="mb-5 p-3.5 bg-rose-50 border border-rose-200 rounded-2xl text-xs font-semibold text-rose-700 flex items-start gap-2.5 animate-in fade-in">
            <Info className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="mb-5 p-3.5 bg-emerald-50 border border-emerald-200 rounded-2xl text-xs font-semibold text-emerald-800 flex items-center gap-2.5 animate-in fade-in">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODO LOGIN */}
        {/* ========================================================================= */}
        {mode === 'LOGIN' && (
          <div>
            {isForgotPassword ? (
              /* Recuperação de Senha */
              <div className="space-y-4">
                <div className="text-center">
                  <h3 className="text-base font-bold text-neutral-900">Recuperar Acesso</h3>
                  <p className="text-xs text-neutral-500 mt-1">
                    Digite o e-mail cadastrado para receber as orientações de redefinição de senha.
                  </p>
                </div>

                {forgotSent ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-5 text-center space-y-3">
                    <CheckCircle2 className="w-8 h-8 text-emerald-600 mx-auto" />
                    <p className="text-xs font-semibold text-emerald-900">
                      Link de redefinição enviado com sucesso para <br />
                      <strong className="text-neutral-900">{loginEmail}</strong>
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIsForgotPassword(false);
                        setForgotSent(false);
                      }}
                      className="text-xs text-blue-600 font-bold hover:underline inline-block mt-2"
                    >
                      Voltar para o formulário de login
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleResetPassword} className="space-y-3.5">
                    <div>
                      <label className="block text-xs font-bold text-neutral-700 uppercase mb-1.5">
                        E-mail Cadastrado
                      </label>
                      <input
                        type="email"
                        required
                        value={loginEmail}
                        onChange={(e) => setLoginEmail(e.target.value)}
                        placeholder="seuemail@condominio.com"
                        className="w-full p-3.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                      />
                    </div>
                    <button
                      type="submit"
                      className="w-full py-3.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-sm shadow-md"
                    >
                      Enviar Link de Redefinição
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsForgotPassword(false)}
                      className="w-full text-center text-xs text-neutral-500 hover:text-neutral-800 font-semibold py-1.5"
                    >
                      Cancelar e voltar
                    </button>
                  </form>
                )}
              </div>
            ) : (
              /* Formulário Padrão de Login */
              <form onSubmit={handleLoginSubmit} className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-neutral-700 uppercase mb-1.5 flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 text-neutral-500" />
                    E-mail de Acesso
                  </label>
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="ex: morador@condominio.com"
                    className="w-full p-3.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm text-neutral-900 focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden transition-colors"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-bold text-neutral-700 uppercase flex items-center gap-1.5">
                      <Lock className="w-3.5 h-3.5 text-neutral-500" />
                      Senha
                    </label>
                    <button
                      type="button"
                      onClick={() => setIsForgotPassword(true)}
                      className="text-xs text-blue-600 hover:text-blue-800 font-semibold"
                    >
                      Esqueci a senha
                    </button>
                  </div>
                  <input
                    type="password"
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full p-3.5 bg-neutral-50 border border-neutral-300 rounded-xl text-sm text-neutral-900 focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white font-bold text-sm sm:text-base rounded-2xl shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition-transform active:scale-[0.98] cursor-pointer"
                >
                  {isLoading ? (
                    <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      ENTRAR NO SISTEMA
                      <ArrowRight className="w-5 h-5" />
                    </>
                  )}
                </button>
              </form>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* MODO CADASTRO (CRIAR CONTA POR PERFIL) */}
        {/* ========================================================================= */}
        {mode === 'REGISTER' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-5">
            
            {/* 1. SELETOR DE PERFIL DE ACESSO */}
            <div>
              <label className="block text-xs font-bold text-neutral-800 uppercase mb-2">
                1. Escolha o Serviço que deseja acessar:
              </label>
              
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Perfil Morador */}
                <button
                  type="button"
                  onClick={() => setSelectedRole('MORADOR')}
                  className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                    selectedRole === 'MORADOR'
                      ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/20 shadow-sm'
                      : 'border-neutral-200 bg-neutral-50 hover:bg-neutral-100'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      selectedRole === 'MORADOR' ? 'bg-emerald-600 text-white' : 'bg-neutral-200 text-neutral-700'
                    }`}>
                      <UserIcon className="w-4 h-4" />
                    </div>
                    {selectedRole === 'MORADOR' && (
                      <BadgeCheck className="w-4 h-4 text-emerald-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-neutral-900">Morador</h4>
                    <p className="text-[10px] text-neutral-500 mt-0.5 leading-tight">
                      Acompanhar entregas, fotos e retiradas
                    </p>
                  </div>
                </button>

                {/* Perfil Portaria */}
                <button
                  type="button"
                  onClick={() => setSelectedRole('PORTEIRO')}
                  className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                    selectedRole === 'PORTEIRO'
                      ? 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 shadow-sm'
                      : 'border-neutral-200 bg-neutral-50 hover:bg-neutral-100'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      selectedRole === 'PORTEIRO' ? 'bg-blue-600 text-white' : 'bg-neutral-200 text-neutral-700'
                    }`}>
                      <Shield className="w-4 h-4" />
                    </div>
                    {selectedRole === 'PORTEIRO' && (
                      <BadgeCheck className="w-4 h-4 text-blue-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-neutral-900">Portaria</h4>
                    <p className="text-[10px] text-neutral-500 mt-0.5 leading-tight">
                      Registrar pacotes com câmera e notificar
                    </p>
                  </div>
                </button>

                {/* Perfil Síndico */}
                <button
                  type="button"
                  onClick={() => setSelectedRole('ADMIN')}
                  className={`p-3 rounded-2xl border text-left transition-all flex flex-col justify-between cursor-pointer ${
                    selectedRole === 'ADMIN'
                      ? 'border-purple-500 bg-purple-50/70 ring-2 ring-purple-500/20 shadow-sm'
                      : 'border-neutral-200 bg-neutral-50 hover:bg-neutral-100'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${
                      selectedRole === 'ADMIN' ? 'bg-purple-600 text-white' : 'bg-neutral-200 text-neutral-700'
                    }`}>
                      <Building2 className="w-4 h-4" />
                    </div>
                    {selectedRole === 'ADMIN' && (
                      <BadgeCheck className="w-4 h-4 text-purple-600" />
                    )}
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-neutral-900">Síndico</h4>
                    <p className="text-[10px] text-neutral-500 mt-0.5 leading-tight">
                      Gestão geral, porteiros, moradores e dados
                    </p>
                  </div>
                </button>
              </div>
            </div>

            {/* 2. DADOS PESSOAIS E ACESSO */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-neutral-800 uppercase">
                2. Informações de Identificação:
              </label>

              <div>
                <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                  Nome Completo
                </label>
                <input
                  type="text"
                  required
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder={selectedRole === 'MORADOR' ? 'Ex: Ana Clara Ribeiro' : selectedRole === 'PORTEIRO' ? 'Ex: Marcos Porteiro' : 'Ex: Roberto Síndico'}
                  className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1 flex items-center gap-1">
                    <Mail className="w-3 h-3 text-neutral-400" />
                    E-mail
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="seuemail@exemplo.com"
                    className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1 flex items-center gap-1">
                    <Phone className="w-3 h-3 text-neutral-400" />
                    Telefone / Celular
                  </label>
                  <input
                    type="tel"
                    required
                    value={telefone}
                    onChange={(e) => setTelefone(e.target.value)}
                    placeholder="(11) 98888-7777"
                    className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>
              </div>
            </div>

            {/* 3. CAMPOS ESPECÍFICOS DO PERFIL + CONDOMÍNIO */}
            <div className="p-4 rounded-2xl bg-neutral-50 border border-neutral-200/80 space-y-3">
              <label className="block text-xs font-bold text-neutral-800 uppercase flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-blue-600" />
                3. Dados do Serviço ({selectedRole === 'MORADOR' ? 'Condomínio & Unidade' : selectedRole === 'PORTEIRO' ? 'Condomínio & Turno' : 'Novo Condomínio'})
              </label>

              {/* SELETOR DE CONDOMÍNIO POR CÓDIGO OU LISTA PARA MORADOR / PORTEIRO */}
              {selectedRole !== 'ADMIN' && (
                <div className="bg-white border border-neutral-200 rounded-xl p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[11px] font-bold text-neutral-700 uppercase">
                      Condomínio de Acesso
                    </label>
                    {condominio?.codigoAcesso && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                        Código: {condominio.codigoAcesso}
                      </span>
                    )}
                  </div>

                  {condominiosLista.length > 0 && (
                    <select
                      value={condominio?.id || ''}
                      onChange={(e) => {
                        const chosen = condominiosLista.find((c) => c.id === e.target.value);
                        if (chosen) {
                          selecionarCondominioAtivo(chosen);
                          setCodigoBuscaFeedback('');
                        }
                      }}
                      className="w-full p-2.5 bg-neutral-50 border border-neutral-300 rounded-xl text-xs font-semibold focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                    >
                      {condominiosLista.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}{c.codigoAcesso ? ` (Código: ${c.codigoAcesso})` : ''}
                        </option>
                      ))}
                    </select>
                  )}

                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={codigoCondoInput}
                      onChange={(e) => setCodigoCondoInput(e.target.value.toUpperCase())}
                      placeholder="Ou digite o código do condomínio (ex: JARDIM01)"
                      className="flex-1 p-2 bg-neutral-50 border border-neutral-300 rounded-xl text-xs uppercase font-bold focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                    />
                    <button
                      type="button"
                      onClick={handleBuscarCondoPorCodigo}
                      disabled={isBuscandoCondo || !codigoCondoInput.trim()}
                      className="px-3 py-2 bg-neutral-900 hover:bg-neutral-800 disabled:opacity-50 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <Search className="w-3.5 h-3.5" />
                      {isBuscandoCondo ? '...' : 'Aplicar'}
                    </button>
                  </div>

                  {codigoBuscaFeedback && (
                    <p className="text-[11px] font-medium text-blue-700">{codigoBuscaFeedback}</p>
                  )}
                </div>
              )}

              {/* MORADOR: BLOCO E APARTAMENTO COM OPÇÃO EM BRANCO E ENTRADA MANUAL */}
              {selectedRole === 'MORADOR' && (
                <div className="space-y-3">
                  {/* Seletor de Modo: Digitar Manualmente ou Selecionar da Lista */}
                  <div className="flex items-center justify-between gap-2 p-1 bg-neutral-200/60 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setModoUnidade('MANUAL')}
                      className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        modoUnidade === 'MANUAL'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <span>✏️ Digitar Manualmente</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setModoUnidade('LISTA')}
                      className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        modoUnidade === 'LISTA'
                          ? 'bg-white text-blue-700 shadow-xs'
                          : 'text-neutral-600 hover:text-neutral-900'
                      }`}
                    >
                      <span>🏢 Selecionar da Lista</span>
                    </button>
                  </div>

                  {/* Modo Manual: Campos iniciam 100% em branco para o morador digitar livremente */}
                  {modoUnidade === 'MANUAL' ? (
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Bloco / Torre Manual */}
                        <div>
                          <div className="flex justify-between items-center mb-1">
                            <label className="text-[11px] font-bold text-neutral-700 uppercase">
                              Bloco / Torre
                            </label>
                            <span className="text-[10px] text-neutral-400">
                              (opcional / em branco)
                            </span>
                          </div>
                          <input
                            type="text"
                            value={blocoManual}
                            onChange={(e) => setBlocoManual(e.target.value)}
                            placeholder="Ex: Bloco A, Torre Sul ou deixe em branco"
                            className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                          />
                          {blocos.length > 0 && (
                            <div className="flex flex-wrap items-center gap-1 mt-1.5">
                              <span className="text-[9px] text-neutral-400">Sugestão:</span>
                              {blocos.map((b) => (
                                <button
                                  key={b.id}
                                  type="button"
                                  onClick={() => setBlocoManual(b.nome)}
                                  className="text-[10px] px-1.5 py-0.5 rounded bg-neutral-100 hover:bg-blue-100 text-neutral-700 font-medium cursor-pointer transition-colors"
                                >
                                  {b.nome}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Apartamento Manual */}
                        <div>
                          <div className="flex justify-between items-center mb-1">
                            <label className="text-[11px] font-bold text-neutral-700 uppercase">
                              Apartamento / Unidade
                            </label>
                            <span className="text-[10px] text-rose-500 font-bold">
                              *Obrigatório
                            </span>
                          </div>
                          <input
                            type="text"
                            required
                            value={aptoManual}
                            onChange={(e) => setAptoManual(e.target.value)}
                            placeholder="Ex: 102, 304B, Casa 15"
                            className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden font-medium"
                          />
                          <span className="text-[10px] text-neutral-400 block mt-1">
                            Digite manualmente o número da sua unidade residencial.
                          </span>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* Modo Lista: Com opções em branco para permitir digitação */
                    <div className="space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Bloco com opção em branco */}
                        <div>
                          <div className="flex justify-between items-center mb-1">
                            <label className="text-[11px] font-bold text-neutral-600 uppercase">
                              Bloco / Torre
                            </label>
                            <button
                              type="button"
                              onClick={() => setIsNovoBloco(!isNovoBloco)}
                              className="text-[10px] text-blue-600 font-bold hover:underline"
                            >
                              {isNovoBloco ? 'Ver lista' : '+ Digitar outro'}
                            </button>
                          </div>

                          {isNovoBloco ? (
                            <input
                              type="text"
                              value={novoBlocoNome}
                              onChange={(e) => setNovoBlocoNome(e.target.value)}
                              placeholder="Digite o bloco manualmente..."
                              className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                            />
                          ) : (
                            <select
                              value={blocoId}
                              onChange={(e) => {
                                setBlocoId(e.target.value);
                                setApartamentoId('');
                              }}
                              className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                            >
                              <option value="">-- Deixar em branco (Torre única ou manual) --</option>
                              {blocos.map((b) => (
                                <option key={b.id} value={b.id}>
                                  {b.nome}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>

                        {/* Apartamento com opção em branco */}
                        <div>
                          <div className="flex justify-between items-center mb-1">
                            <label className="text-[11px] font-bold text-neutral-600 uppercase">
                              Apartamento
                            </label>
                            <button
                              type="button"
                              onClick={() => setIsNovoApto(!isNovoApto)}
                              className="text-[10px] text-blue-600 font-bold hover:underline"
                            >
                              {isNovoApto ? 'Ver lista' : '+ Digitar outro'}
                            </button>
                          </div>

                          {isNovoApto ? (
                            <input
                              type="text"
                              value={novoAptoNumero}
                              onChange={(e) => setNovoAptoNumero(e.target.value)}
                              placeholder="Digite o apartamento manualmente..."
                              className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                            />
                          ) : (
                            <select
                              value={apartamentoId}
                              onChange={(e) => setApartamentoId(e.target.value)}
                              className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                            >
                              <option value="">-- Deixar em branco / Digitar manualmente --</option>
                              {aptosDoBloco.map((a) => (
                                <option key={a.id} value={a.id}>
                                  Apto {a.numero} ({a.blocoNome || 'Geral'})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>

                      {/* Campo caso a opção em branco tenha sido selecionada */}
                      {!isNovoApto && !apartamentoId && (
                        <div className="bg-blue-50 border border-blue-200 rounded-xl p-2.5 text-xs text-blue-950 space-y-1.5">
                          <div className="flex items-center gap-1.5 font-bold text-blue-800">
                            <span>✏️ Opção em branco selecionada:</span>
                          </div>
                          <p className="text-[11px] text-neutral-600">
                            Digite abaixo o número do seu apartamento para registrá-lo manualmente:
                          </p>
                          <input
                            type="text"
                            value={aptoManual}
                            onChange={(e) => setAptoManual(e.target.value)}
                            placeholder="Ex: 102, 304B, Casa 15..."
                            className="w-full p-2 bg-white border border-blue-300 rounded-lg text-xs focus:ring-2 focus:ring-blue-500 focus:outline-hidden font-medium"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  <label className="flex items-center gap-2 text-xs text-neutral-700 font-medium cursor-pointer pt-1">
                    <input
                      type="checkbox"
                      checked={isPrincipal}
                      onChange={(e) => setIsPrincipal(e.target.checked)}
                      className="rounded text-blue-600 focus:ring-blue-500 w-4 h-4"
                    />
                    <span>Sou o morador principal responsável por receber os avisos push desta unidade</span>
                  </label>
                </div>
              )}

              {/* PORTARIA: TURNO E CRACHÁ */}
              {selectedRole === 'PORTEIRO' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                      Turno de Trabalho
                    </label>
                    <select
                      value={turno}
                      onChange={(e) => setTurno(e.target.value)}
                      className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                    >
                      <option value="06:00 às 14:00 (Manhã)">06:00 às 14:00 (Manhã)</option>
                      <option value="14:00 às 22:00 (Tarde)">14:00 às 22:00 (Tarde)</option>
                      <option value="22:00 às 06:00 (Noite)">22:00 às 06:00 (Noite)</option>
                      <option value="Escala 12x36 Diurno">Escala 12x36 Diurno</option>
                      <option value="Escala 12x36 Noturno">Escala 12x36 Noturno</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                      Identificação / Crachá
                    </label>
                    <input
                      type="text"
                      required
                      value={codigoCracha}
                      onChange={(e) => setCodigoCracha(e.target.value)}
                      placeholder="Ex: PRT-08 ou Matrícula"
                      className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                    />
                  </div>
                  <div className="sm:col-span-2 bg-amber-50 border border-amber-200 rounded-xl p-2.5 text-[11px] text-amber-900 font-medium">
                    Por segurança, novos cadastros de portaria ficam aguardando liberação do síndico antes do primeiro acesso.
                  </div>
                </div>
              )}

              {/* SÍNDICO: CRIAR NOVO CONDOMÍNIO (MULTI-TENANT) */}
              {selectedRole === 'ADMIN' && (
                <div className="space-y-3">
                  {!platformSettings.permitirAutoCadastroSindico && (
                    <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900 font-medium">
                      O cadastro público de novos condomínios foi restrito pelo Super Admin. Entre em contato com o suporte
                      {platformSettings.suporteWhatsapp ? ` (${platformSettings.suporteWhatsapp})` : ''} para liberar seu condomínio.
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                        Nome do Novo Condomínio
                      </label>
                      <input
                        type="text"
                        required
                        value={condominioNome}
                        onChange={(e) => setCondominioNome(e.target.value)}
                        placeholder="Ex: Condomínio Jardim das Flores"
                        className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                        Função / Cargo
                      </label>
                      <select
                        value={cargo}
                        onChange={(e) => setCargo(e.target.value)}
                        className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                      >
                        <option value="Síndico(a) Geral">Síndico(a) Geral</option>
                        <option value="Subsíndico(a)">Subsíndico(a)</option>
                        <option value="Gestor(a) Predial">Gestor(a) Predial</option>
                        <option value="Administradora de Condomínio">Administradora de Condomínio</option>
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1">
                      Código do Condomínio (opcional — para moradores e porteiros)
                    </label>
                    <input
                      type="text"
                      value={novoCodigoAcesso}
                      onChange={(e) => setNovoCodigoAcesso(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder="Ex: SOLAR24 (se vazio, geramos automaticamente)"
                      maxLength={12}
                      className="w-full p-2.5 bg-white border border-neutral-300 rounded-xl text-xs uppercase font-bold focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 4. SENHA E CONFIRMAÇÃO */}
            <div className="space-y-3">
              <label className="block text-xs font-bold text-neutral-800 uppercase">
                4. Crie sua Senha de Acesso:
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-neutral-400" />
                    Senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={senha}
                    onChange={(e) => setSenha(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-neutral-600 uppercase mb-1 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-neutral-400" />
                    Confirmar Senha
                  </label>
                  <input
                    type="password"
                    required
                    value={confirmarSenha}
                    onChange={(e) => setConfirmarSenha(e.target.value)}
                    placeholder="Repita a senha"
                    className="w-full p-3 bg-neutral-50 border border-neutral-300 rounded-xl text-sm focus:bg-white focus:ring-2 focus:ring-blue-600 focus:outline-hidden"
                  />
                </div>
              </div>
            </div>

            {/* BOTÃO DE CONFIRMAÇÃO DO CADASTRO */}
            <button
              type="submit"
              disabled={isLoading}
              className={`w-full py-4 text-white font-bold text-sm sm:text-base rounded-2xl shadow-xl flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer ${
                selectedRole === 'MORADOR'
                  ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-500/25'
                  : selectedRole === 'PORTEIRO'
                  ? 'bg-blue-600 hover:bg-blue-700 shadow-blue-500/25'
                  : 'bg-purple-600 hover:bg-purple-700 shadow-purple-500/25'
              }`}
            >
              {isLoading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  CONCLUIR CADASTRO & ACESSAR {selectedRole === 'MORADOR' ? 'ÁREA DO MORADOR' : selectedRole === 'PORTEIRO' ? 'TELA DA PORTARIA' : 'PAINEL DO SÍNDICO'}
                  <ArrowRight className="w-5 h-5" />
                </>
              )}
            </button>
          </form>
        )}

        {/* Rodapé explicativo */}
        <div className="mt-6 pt-4 border-t border-neutral-100 text-center">
          <p className="text-[11px] text-neutral-600">
            {mode === 'LOGIN' ? (
              <>
                Ainda não tem acesso cadastrado?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('REGISTER');
                    setErrorMsg('');
                  }}
                  className="font-bold text-blue-600 hover:underline inline-block"
                >
                  Cadastre-se gratuitamente aqui
                </button>
              </>
            ) : (
              <>
                Já possui conta cadastrada?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('LOGIN');
                    setErrorMsg('');
                  }}
                  className="font-bold text-blue-600 hover:underline inline-block"
                >
                  Acesse pelo formulário de Login
                </button>
              </>
            )}
          </p>

          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={handleOpenSuperAdminModal}
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-neutral-400 hover:text-indigo-600 transition-colors cursor-pointer px-2.5 py-1 rounded-lg hover:bg-indigo-50/70"
            >
              <Crown className="w-3 h-3" />
              Acesso Super Admin
            </button>
          </div>
        </div>
      </div>

      {/* Modal de Login Exclusivo do Super Admin */}
      {showSuperAdminModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5 border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-900 text-indigo-400 flex items-center justify-center">
                  <Crown className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-sm text-slate-900">
                    Painel Super Admin
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Administração global e auditoria dos síndicos
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSuperAdminModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {saSetupStatus?.mode === 'SUPABASE' && !saSetupStatus.configured && (
              <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-900 space-y-1">
                <p className="font-bold flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  Ativação inicial pendente no Supabase
                </p>
                <p className="leading-relaxed">
                  Execute o script SQL atualizado e rode <code className="font-mono bg-amber-100 px-1 rounded">SELECT public.configurar_super_admin(...)</code> no SQL Editor do Supabase para definir seu usuário e senha mestre.
                </p>
              </div>
            )}

            {saSetupStatus?.mode === 'LOCAL' && !saSetupStatus.configured && (
              <div className="p-3 bg-indigo-50 border border-indigo-200 rounded-2xl text-[11px] text-indigo-900">
                <strong>Primeiro acesso local:</strong> Defina abaixo seu usuário e senha de Super Admin neste navegador.
              </div>
            )}

            {saError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-xs font-semibold text-rose-800">
                {saError}
              </div>
            )}

            <form onSubmit={handleSuperAdminSubmit} className="space-y-3.5">
              {saSetupStatus?.mode === 'LOCAL' && !saSetupStatus.configured && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Seu Nome
                  </label>
                  <input
                    type="text"
                    required
                    value={saNome}
                    onChange={(e) => setSaNome(e.target.value)}
                    placeholder="Ex: Administrador Geral"
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                  Usuário Super Admin
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  autoComplete="username"
                  value={saUsuario}
                  onChange={(e) => setSaUsuario(e.target.value)}
                  placeholder="Digite seu usuário"
                  className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                  Senha
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="current-password"
                  value={saSenha}
                  onChange={(e) => setSaSenha(e.target.value)}
                  placeholder="Digite sua senha"
                  className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                />
              </div>

              {saSetupStatus?.mode === 'LOCAL' && !saSetupStatus.configured && (
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-600 mb-1">
                    Confirmar Senha
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={saConfirmarSenha}
                    onChange={(e) => setSaConfirmarSenha(e.target.value)}
                    placeholder="Repita a senha"
                    className="w-full p-3 bg-slate-50 border border-slate-300 rounded-xl text-sm"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={saLoading}
                className="w-full py-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs sm:text-sm font-bold shadow-lg cursor-pointer disabled:opacity-60"
              >
                {saLoading
                  ? 'Validando acesso...'
                  : saSetupStatus?.mode === 'LOCAL' && !saSetupStatus.configured
                  ? 'Criar Conta & Entrar no Super Admin'
                  : 'Entrar no Painel Super Admin'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
