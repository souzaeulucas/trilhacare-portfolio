import React, { useState, useEffect, useCallback } from 'react';
import { flushSync } from 'react-dom';
// Demonstrativo: Acesso seguro para recrutadores via VITE_IS_DEMO
import { supabase } from '../services/supabase';
import { useAuth } from '../contexts/AuthContext';
import { useNavigate, useLocation } from 'react-router-dom';
import { Mail, Lock, Eye, EyeOff, ArrowRight, ArrowLeft, Sun, Moon, CalendarCheck2, Activity, ShieldCheck, CheckCircle2, KeyRound } from 'lucide-react';
import { TrilhaCareIcon, TrilhaCareLogoText } from '../components/LumenLogo';
import TurnstileWidget from '../components/ui/TurnstileWidget';

type AuthMode = 'login' | 'forgot' | 'reset';

const Login: React.FC = () => {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    const [authMode, setAuthMode] = useState<AuthMode>(() => {
        if (typeof window !== 'undefined') {
            if (window.location.search.includes('mode=recovery') || window.location.hash.includes('type=recovery')) {
                return 'reset';
            }
        }
        return 'login';
    });
    const [recoveryEmail, setRecoveryEmail] = useState('');
    const [recoverySent, setRecoverySent] = useState(false);
    const [newPassword, setNewPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showNewPassword, setShowNewPassword] = useState(false);
    const [infoMessage, setInfoMessage] = useState<string | null>(null);

    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [successAnim, setSuccessAnim] = useState(false);
    const [captchaToken, setCaptchaToken] = useState<string | null>(null);
    const [captchaResetNonce, setCaptchaResetNonce] = useState(0);
    const [isDark, setIsDark] = useState<boolean>(() => {
        if (typeof window === 'undefined') return false;
        return localStorage.getItem('lumen_theme') === 'dark';
    });

    const turnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
    const isCaptchaEnabled = Boolean(turnstileSiteKey) && import.meta.env.VITE_IS_DEMO !== 'true';
    const handleCaptchaVerify = useCallback((token: string) => setCaptchaToken(token), []);
    const handleCaptchaExpire = useCallback(() => setCaptchaToken(null), []);

    const navigate = useNavigate();
    const location = useLocation();
    const { isPasswordRecovery, clearPasswordRecovery } = useAuth();

    useEffect(() => {
        if (
            isPasswordRecovery ||
            location.search.includes('mode=recovery') ||
            location.hash.includes('type=recovery')
        ) {
            setAuthMode('reset');
            setError(null);
        }
    }, [isPasswordRecovery, location.search, location.hash]);

    useEffect(() => {
        const root = document.documentElement;
        if (isDark) {
            root.classList.add('dark-theme');
        } else {
            root.classList.remove('dark-theme');
        }
        localStorage.setItem('lumen_theme', isDark ? 'dark' : 'light');
    }, [isDark]);

    const toggleTheme = () => {
        const doc = document as any;
        if (!doc.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setIsDark(prev => !prev);
            return;
        }
        doc.startViewTransition(() => {
            flushSync(() => {
                setIsDark(prev => !prev);
            });
        });
    };

    const triggerSuccessAndNavigate = () => {
        setSuccessAnim(true);
        setTimeout(() => {
            navigate('/agendamentos');
        }, 700);
    };

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        if (loading) return;
        if (isCaptchaEnabled && !captchaToken) {
            setError('Confirme a verificação de segurança (CAPTCHA) antes de entrar.');
            return;
        }
        setLoading(true);
        setError(null);
        setInfoMessage(null);

        try {
            const { error } = await supabase.auth.signInWithPassword({
                email,
                password,
                ...(isCaptchaEnabled && captchaToken ? { options: { captchaToken } } : {}),
            });

            if (error) throw error;
            triggerSuccessAndNavigate();
        } catch (err: any) {
            setError(err.message || 'Credenciais inválidas. Verifique seu e-mail e senha.');
            setLoading(false);
            if (isCaptchaEnabled) {
                setCaptchaToken(null);
                setCaptchaResetNonce(prev => prev + 1);
            }
        }
    };

    const handleForgotPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (loading) return;
        const targetEmail = recoveryEmail.trim();
        if (!targetEmail) {
            setError('Informe o seu e-mail cadastrado.');
            return;
        }
        if (isCaptchaEnabled && !captchaToken) {
            setError('Confirme a verificação de segurança (CAPTCHA) antes de enviar.');
            return;
        }

        setLoading(true);
        setError(null);
        setInfoMessage(null);

        try {
            const { error } = await supabase.auth.resetPasswordForEmail(targetEmail, {
                redirectTo: `${window.location.origin}/login?mode=recovery`,
                ...(isCaptchaEnabled && captchaToken ? { captchaToken } : {}),
            });
            if (error) throw error;
            setRecoverySent(true);
            setInfoMessage(`Se o e-mail ${targetEmail} estiver cadastrado no sistema, você receberá um link temporário de redefinição em instantes. Confira também a caixa de spam.`);
        } catch (err: any) {
            setError(err.message || 'Não foi possível enviar o e-mail de recuperação.');
        } finally {
            setLoading(false);
            if (isCaptchaEnabled) {
                setCaptchaToken(null);
                setCaptchaResetNonce(prev => prev + 1);
            }
        }
    };

    const handleResetPassword = async (e: React.FormEvent) => {
        e.preventDefault();
        if (loading) return;
        if (newPassword.length < 6) {
            setError('A nova senha deve ter pelo menos 6 caracteres.');
            return;
        }
        if (newPassword !== confirmPassword) {
            setError('As duas senhas não conferem.');
            return;
        }

        setLoading(true);
        setError(null);

        try {
            const { error } = await supabase.auth.updateUser({ password: newPassword });
            if (error) throw error;

            clearPasswordRecovery();
            setInfoMessage('Senha redefinida com sucesso! Redirecionando...');
            setTimeout(() => {
                triggerSuccessAndNavigate();
            }, 900);
        } catch (err: any) {
            setError(err.message || 'O link expirou ou é inválido. Solicite um novo link de recuperação.');
            setLoading(false);
        }
    };

    const openForgotMode = (e: React.MouseEvent) => {
        e.preventDefault();
        setRecoveryEmail(email);
        setRecoverySent(false);
        setError(null);
        setInfoMessage(null);
        setCaptchaToken(null);
        setCaptchaResetNonce(prev => prev + 1);
        setAuthMode('forgot');
    };

    const backToLogin = () => {
        clearPasswordRecovery();
        setAuthMode('login');
        setRecoverySent(false);
        setError(null);
        setInfoMessage(null);
        setCaptchaToken(null);
        setCaptchaResetNonce(prev => prev + 1);
        if (location.search || location.hash) {
            navigate('/login', { replace: true });
        }
    };

    const highlights = [
        { icon: CalendarCheck2, label: 'Filas & Retornos', color: 'text-indigo-500' },
        { icon: Activity, label: 'Sessões & Escala', color: 'text-teal-500' },
        { icon: ShieldCheck, label: 'Controle de Faltas', color: 'text-violet-500' },
    ];

    return (
        <div
            className={`lumen-canvas min-h-screen relative overflow-hidden grid grid-cols-1 lg:grid-cols-2 transition-opacity duration-700 ease-out ${
                successAnim ? 'opacity-0 scale-[0.99]' : 'opacity-100'
            }`}
        >
            {/* Aurora Ambient Orbs (GPU Layer) */}
            <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
                <div
                    className="lumen-orb w-[620px] h-[620px] -top-44 -left-40 rounded-full"
                    style={{
                        background: isDark
                            ? 'radial-gradient(circle, rgba(99, 102, 241, 0.25) 0%, rgba(168, 85, 247, 0.10) 46%, transparent 72%)'
                            : 'radial-gradient(circle, rgba(99, 102, 241, 0.20) 0%, rgba(168, 85, 247, 0.09) 50%, transparent 72%)',
                    }}
                />
                <div
                    className="lumen-orb w-[600px] h-[600px] -bottom-44 -right-32 rounded-full"
                    style={{
                        background: isDark
                            ? 'radial-gradient(circle, rgba(20, 184, 166, 0.22) 0%, rgba(56, 189, 248, 0.08) 48%, transparent 72%)'
                            : 'radial-gradient(circle, rgba(20, 184, 166, 0.18) 0%, rgba(56, 189, 248, 0.09) 50%, transparent 72%)',
                    }}
                />
                <div
                    className="lumen-orb w-[420px] h-[420px] top-1/2 left-1/4 -translate-x-1/2 -translate-y-1/2 rounded-full"
                    style={{
                        background: isDark
                            ? 'radial-gradient(circle, rgba(56, 189, 248, 0.12) 0%, transparent 70%)'
                            : 'radial-gradient(circle, rgba(244, 114, 182, 0.10) 0%, transparent 70%)',
                    }}
                />
            </div>

            {/* Theme Switch Pill */}
            <div className="fixed top-4 right-4 sm:top-6 sm:right-6 z-30">
                <button
                    type="button"
                    onClick={toggleTheme}
                    className="glass-panel px-3.5 py-2 rounded-2xl flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-indigo-600 transition-all cursor-pointer active:scale-95"
                    title={isDark ? 'Alternar para Modo Claro' : 'Alternar para Modo Escuro'}
                >
                    {isDark ? <Sun size={15} className="text-amber-400" /> : <Moon size={15} className="text-indigo-500" />}
                    <span>{isDark ? 'Modo Claro' : 'Modo Escuro'}</span>
                </button>
            </div>

            {/* Esquerda — Identidade Visual e Logo Hero Animada (Desktop) */}
            <div
                className={`hidden lg:flex relative flex-col items-center justify-center p-12 xl:p-16 overflow-hidden border-r ${
                    isDark ? 'border-white/[0.08] bg-slate-950/25' : 'border-slate-200/70 bg-white/25'
                }`}
            >
                <img
                    src="/login-bg.png"
                    alt=""
                    className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
                        isDark ? 'opacity-[0.14]' : 'opacity-[0.06]'
                    }`}
                />
                <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                        background: isDark
                            ? 'radial-gradient(circle at 50% 44%, rgba(99, 102, 241, 0.22) 0%, rgba(13, 148, 136, 0.12) 42%, transparent 74%)'
                            : 'radial-gradient(circle at 50% 44%, rgba(99, 102, 241, 0.13) 0%, rgba(20, 184, 166, 0.10) 45%, transparent 75%)',
                    }}
                />

                {/* Conteúdo Central da Marca */}
                <div className="relative z-10 flex flex-col items-center text-center max-w-md lumen-modal-enter">
                    {/* Medalhão Prismático Grande da Logo */}
                    <div className="relative mb-8">
                        <div
                            className={`absolute -inset-6 rounded-full blur-2xl pointer-events-none ${
                                isDark ? 'bg-teal-400/20' : 'bg-indigo-500/20'
                            }`}
                        />
                        <div className="trilhacare-hero-medallion relative w-44 h-44 rounded-[2.6rem] flex items-center justify-center">
                            <div
                                className={`absolute inset-2 rounded-[2.1rem] border pointer-events-none ${
                                    isDark ? 'border-white/10' : 'border-indigo-500/10'
                                }`}
                            />
                            <TrilhaCareIcon
                                size={126}
                                animated={true}
                                tone={isDark ? 'dark' : 'light'}
                                className={
                                    isDark
                                        ? 'drop-shadow-[0_0_24px_rgba(45,212,191,0.45)]'
                                        : 'drop-shadow-[0_10px_22px_rgba(67,56,202,0.18)]'
                                }
                            />
                        </div>
                    </div>

                    {/* Nome TRILHACARE logo abaixo da logo */}
                    <h1 className="text-5xl xl:text-[54px] leading-none tracking-tight mb-7">
                        <TrilhaCareLogoText light={isDark} />
                    </h1>

                    {/* Três tópicos referentes ao sistema */}
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                        {highlights.map((item) => {
                            const Icon = item.icon;
                            return (
                                <div
                                    key={item.label}
                                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full border backdrop-blur-md text-[11px] font-bold ${
                                        isDark
                                            ? 'bg-white/[0.05] border-white/10 text-slate-200'
                                            : 'bg-white/70 border-slate-200/80 text-slate-700'
                                    }`}
                                >
                                    <Icon size={13} className={item.color} />
                                    <span>{item.label}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            {/* Direita — Campos de Login / Recuperação na Identidade Aurora Glass */}
            <div className="relative z-10 flex items-center justify-center p-5 sm:p-8 md:p-12">
                <div className="w-full max-w-[440px] glass-modal lumen-modal-enter rounded-[2rem] overflow-hidden relative">
                    <div className="absolute inset-x-0 top-0 h-20 glass-modal-sheen pointer-events-none" />

                    <div className="p-7 sm:p-9 relative z-10 glass-modal-body">
                        {/* Cabeçalho Mobile com Logo Grande + Nome */}
                        <div className="flex flex-col items-center text-center mb-7 lg:items-start lg:text-left">
                            <div className="lg:hidden trilhacare-hero-medallion w-24 h-24 rounded-3xl flex items-center justify-center mb-4">
                                <TrilhaCareIcon
                                    size={64}
                                    animated={true}
                                    tone={isDark ? 'dark' : 'light'}
                                />
                            </div>
                            <div className="lg:hidden text-3xl mb-3">
                                <TrilhaCareLogoText light={isDark} />
                            </div>

                            {authMode === 'login' && (
                                <>
                                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                                        Acessar o sistema
                                    </h2>
                                    <p className="text-slate-500 text-xs sm:text-sm font-medium mt-1">
                                        Entre com seu e-mail e senha da clínica para continuar.
                                    </p>
                                </>
                            )}

                            {authMode === 'forgot' && (
                                <>
                                    <button
                                        type="button"
                                        onClick={backToLogin}
                                        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-500 mb-3 transition-colors cursor-pointer"
                                    >
                                        <ArrowLeft size={14} />
                                        <span>Voltar para o login</span>
                                    </button>
                                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
                                        Recuperar senha
                                    </h2>
                                    <p className="text-slate-500 text-xs sm:text-sm font-medium mt-1">
                                        Informe seu e-mail cadastrado para receber o link de redefinição.
                                    </p>
                                </>
                            )}

                            {authMode === 'reset' && (
                                <>
                                    <button
                                        type="button"
                                        onClick={backToLogin}
                                        className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-500 hover:text-indigo-500 mb-3 transition-colors cursor-pointer"
                                    >
                                        <ArrowLeft size={14} />
                                        <span>Voltar para o login</span>
                                    </button>
                                    <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight flex items-center gap-2">
                                        <KeyRound size={20} className="text-teal-500" />
                                        <span>Definir nova senha</span>
                                    </h2>
                                    <p className="text-slate-500 text-xs sm:text-sm font-medium mt-1">
                                        Escolha uma senha segura com pelo menos 6 caracteres.
                                    </p>
                                </>
                            )}
                        </div>

                        {error && (
                            <div className="mb-5 px-4 py-3 rounded-2xl bg-rose-500/12 border border-rose-500/30 text-rose-500 text-xs font-bold flex items-center gap-2.5">
                                <span className="w-2 h-2 rounded-full bg-rose-500 shrink-0" />
                                <span>{error}</span>
                            </div>
                        )}

                        {infoMessage && (
                            <div className="mb-5 px-4 py-3 rounded-2xl bg-emerald-500/12 border border-emerald-500/30 text-emerald-600 text-xs font-bold flex items-start gap-2.5">
                                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-500" />
                                <span>{infoMessage}</span>
                            </div>
                        )}

                        {authMode === 'login' && (
                            <form onSubmit={handleLogin} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 ml-1">
                                        E-mail de Acesso
                                    </label>
                                    <div className="relative group">
                                        <Mail
                                            size={16}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors pointer-events-none"
                                        />
                                        <input
                                            type="email"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="w-full pl-11 pr-4 py-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 focus:bg-white focus:border-indigo-500 outline-none transition-all font-bold text-slate-800 text-sm placeholder:text-slate-400 placeholder:font-medium"
                                            placeholder="usuario@clinica.com"
                                            autoComplete="email"
                                            required
                                        />
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <div className="flex items-center justify-between px-1">
                                        <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500">
                                            Senha
                                        </label>
                                        <a
                                            href="#esqueci-senha"
                                            onClick={openForgotMode}
                                            className="text-[11px] font-bold text-teal-600 hover:text-indigo-500 hover:underline transition-colors cursor-pointer"
                                        >
                                            Esqueceu a senha?
                                        </a>
                                    </div>
                                    <div className="relative group">
                                        <Lock
                                            size={16}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors pointer-events-none"
                                        />
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            className="w-full pl-11 pr-11 py-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 focus:bg-white focus:border-indigo-500 outline-none transition-all font-bold text-slate-800 text-sm placeholder:text-slate-400"
                                            placeholder="••••••••"
                                            autoComplete="current-password"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword(prev => !prev)}
                                            className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 transition-colors cursor-pointer"
                                            title={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                                        >
                                            {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                </div>

                                {isCaptchaEnabled && (
                                    <TurnstileWidget
                                        siteKey={turnstileSiteKey}
                                        theme={isDark ? 'dark' : 'light'}
                                        resetNonce={captchaResetNonce}
                                        onVerify={handleCaptchaVerify}
                                        onExpire={handleCaptchaExpire}
                                    />
                                )}

                                <button
                                    type="submit"
                                    disabled={loading || (isCaptchaEnabled && !captchaToken)}
                                    className="w-full mt-2 bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white py-3.5 px-6 rounded-2xl font-bold text-xs uppercase tracking-[0.18em] border border-blue-400/25 shadow-[0_0_20px_rgba(37,99,235,0.28)] active:scale-[0.99] transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2.5 cursor-pointer"
                                >
                                    <span>{loading ? 'Autenticando...' : 'Entrar no Sistema'}</span>
                                    {!loading && <ArrowRight size={15} />}
                                </button>
                            </form>
                        )}

                        {authMode === 'forgot' && (
                            <form onSubmit={handleForgotPassword} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 ml-1">
                                        E-mail Cadastrado
                                    </label>
                                    <div className="relative group">
                                        <Mail
                                            size={16}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors pointer-events-none"
                                        />
                                        <input
                                            type="email"
                                            value={recoveryEmail}
                                            onChange={(e) => setRecoveryEmail(e.target.value)}
                                            className="w-full pl-11 pr-4 py-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 focus:bg-white focus:border-indigo-500 outline-none transition-all font-bold text-slate-800 text-sm placeholder:text-slate-400 placeholder:font-medium"
                                            placeholder="usuario@clinica.com"
                                            autoComplete="email"
                                            required
                                        />
                                    </div>
                                </div>

                                {isCaptchaEnabled && (
                                    <TurnstileWidget
                                        siteKey={turnstileSiteKey}
                                        theme={isDark ? 'dark' : 'light'}
                                        resetNonce={captchaResetNonce}
                                        onVerify={handleCaptchaVerify}
                                        onExpire={handleCaptchaExpire}
                                    />
                                )}

                                <button
                                    type="submit"
                                    disabled={loading || (isCaptchaEnabled && !captchaToken)}
                                    className="w-full mt-2 bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white py-3.5 px-6 rounded-2xl font-bold text-xs uppercase tracking-[0.18em] border border-blue-400/25 shadow-[0_0_20px_rgba(37,99,235,0.28)] active:scale-[0.99] transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2.5 cursor-pointer"
                                >
                                    <span>{loading ? 'Enviando...' : recoverySent ? 'Reenviar Link' : 'Enviar Link de Recuperação'}</span>
                                    {!loading && <ArrowRight size={15} />}
                                </button>
                            </form>
                        )}

                        {authMode === 'reset' && (
                            <form onSubmit={handleResetPassword} className="space-y-4">
                                <div className="space-y-1.5">
                                    <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 ml-1">
                                        Nova Senha
                                    </label>
                                    <div className="relative group">
                                        <Lock
                                            size={16}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors pointer-events-none"
                                        />
                                        <input
                                            type={showNewPassword ? 'text' : 'password'}
                                            value={newPassword}
                                            onChange={(e) => setNewPassword(e.target.value)}
                                            className="w-full pl-11 pr-11 py-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 focus:bg-white focus:border-indigo-500 outline-none transition-all font-bold text-slate-800 text-sm placeholder:text-slate-400"
                                            placeholder="Mínimo 6 caracteres"
                                            autoComplete="new-password"
                                            required
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowNewPassword(prev => !prev)}
                                            className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-slate-400 hover:text-indigo-500 transition-colors cursor-pointer"
                                        >
                                            {showNewPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                                        </button>
                                    </div>
                                </div>

                                <div className="space-y-1.5">
                                    <label className="block text-[10px] font-bold uppercase tracking-[0.16em] text-slate-500 ml-1">
                                        Confirmar Nova Senha
                                    </label>
                                    <div className="relative group">
                                        <Lock
                                            size={16}
                                            className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-indigo-500 transition-colors pointer-events-none"
                                        />
                                        <input
                                            type={showNewPassword ? 'text' : 'password'}
                                            value={confirmPassword}
                                            onChange={(e) => setConfirmPassword(e.target.value)}
                                            className="w-full pl-11 pr-4 py-3.5 rounded-2xl border border-slate-200/80 bg-slate-50/80 focus:bg-white focus:border-indigo-500 outline-none transition-all font-bold text-slate-800 text-sm placeholder:text-slate-400"
                                            placeholder="Repita a nova senha"
                                            autoComplete="new-password"
                                            required
                                        />
                                    </div>
                                </div>

                                <button
                                    type="submit"
                                    disabled={loading}
                                    className="w-full mt-2 bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white py-3.5 px-6 rounded-2xl font-bold text-xs uppercase tracking-[0.18em] border border-blue-400/25 shadow-[0_0_20px_rgba(37,99,235,0.28)] active:scale-[0.99] transition-all duration-200 disabled:opacity-50 flex items-center justify-center gap-2.5 cursor-pointer"
                                >
                                    <span>{loading ? 'Salvando...' : 'Salvar Nova Senha'}</span>
                                    {!loading && <ArrowRight size={15} />}
                                </button>
                            </form>
                        )}

                        {authMode === 'login' && import.meta.env.VITE_IS_DEMO === 'true' && (
                            <div className="mt-7 pt-6 border-t border-slate-200/70">
                                <div className="flex items-center justify-between gap-2 mb-3">
                                    <span className="px-3 py-1 bg-amber-500/15 border border-amber-500/30 text-amber-600 rounded-full text-[10px] font-bold uppercase tracking-widest">
                                        Modo Demonstração
                                    </span>
                                    <span className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">
                                        Dados fictícios seguros
                                    </span>
                                </div>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        setLoading(true);
                                        setError(null);
                                        try {
                                            const { error } = await supabase.auth.signInWithPassword({
                                                email: 'recrutador@portfolio.com',
                                                password: 'demo_password123',
                                            });
                                            if (error) throw error;
                                            triggerSuccessAndNavigate();
                                        } catch (err: any) {
                                            setError('Erro ao acessar demonstração: ' + err.message);
                                            setLoading(false);
                                        }
                                    }}
                                    disabled={loading}
                                    className="w-full glass-panel hover:border-indigo-400/50 text-slate-700 py-3 rounded-2xl font-bold text-xs uppercase tracking-wider transition-all flex items-center justify-center gap-2.5 active:scale-[0.99] cursor-pointer"
                                >
                                    <span>Acesso para Recrutadores (Sem Senha)</span>
                                </button>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Login;
