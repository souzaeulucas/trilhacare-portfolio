import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useAuth } from '../../contexts/AuthContext';
import { Link, useLocation, useNavigate, Outlet } from 'react-router-dom';
import { 
    LayoutDashboard, Calendar, Settings as SettingsIcon, 
    LogOut, X, Plus, Stethoscope, Activity, 
    Users, ClipboardList, CalendarDays, Layers, Sun, Moon
} from 'lucide-react';
import Portal from '../Portal';
import { LumenIcon, LumenLogoText } from '../LumenLogo';
import { SidebarV2 } from './SidebarV2';
import { HeaderV2 } from './HeaderV2';
import { CommandPaletteV2 } from './CommandPaletteV2';
import AppointmentModal from '../Modals/AppointmentModal';
import ConfirmModal from '../ConfirmModal';

interface AppLayoutV2Props {
    onSwitchToClassic: () => void;
    children?: React.ReactNode;
}

export const AppLayoutV2: React.FC<AppLayoutV2Props> = ({ onSwitchToClassic, children }) => {
    const { profile, isAdmin, signOut } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();

    const [isCollapsed, setIsCollapsed] = useState(() => {
        return localStorage.getItem('sidebar-collapsed-v2') === 'true';
    });
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
    const [isQuickAppointmentOpen, setIsQuickAppointmentOpen] = useState(false);
    const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

    // Density state ('compact' | 'comfortable')
    const [density, setDensity] = useState<'compact' | 'comfortable'>(() => {
        return (localStorage.getItem('lumen_density') as 'compact' | 'comfortable') || 'compact'; // Default compact for laptop/FHD
    });

    // Theme state ('light' | 'dark')
    const [theme, setTheme] = useState<'light' | 'dark'>(() => {
        return (localStorage.getItem('lumen_theme') as 'light' | 'dark') || 'light';
    });

    const toggleDensity = () => {
        const next = density === 'compact' ? 'comfortable' : 'compact';
        setDensity(next);
        localStorage.setItem('lumen_density', next);
    };

    const toggleTheme = () => {
        const next = theme === 'light' ? 'dark' : 'light';
        const applyTheme = () => {
            if (next === 'dark') {
                document.documentElement.classList.add('dark-theme');
            } else {
                document.documentElement.classList.remove('dark-theme');
            }
            flushSync(() => {
                setTheme(next);
            });
            localStorage.setItem('lumen_theme', next);
        };

        const startVT = (document as any).startViewTransition?.bind(document);
        if (startVT) {
            startVT(applyTheme);
        } else {
            applyTheme();
        }
    };

    useEffect(() => {
        if (theme === 'dark') {
            document.documentElement.classList.add('dark-theme');
        } else {
            document.documentElement.classList.remove('dark-theme');
        }
        return () => {
            document.documentElement.classList.remove('dark-theme');
        };
    }, [theme]);

    useEffect(() => {
        if (density === 'compact') {
            document.documentElement.classList.add('density-compact');
        } else {
            document.documentElement.classList.remove('density-compact');
        }
        return () => {
            document.documentElement.classList.remove('density-compact');
        };
    }, [density]);

    useEffect(() => {
        localStorage.setItem('sidebar-collapsed-v2', String(isCollapsed));
    }, [isCollapsed]);

    useEffect(() => {
        setIsMobileMenuOpen(false);
    }, [location.pathname]);

    // Keyboard Shortcuts:
    // 1) Ctrl+K or Cmd+K -> Search / Command Palette
    // 2) Alt+N or Option+N -> Novo Agendamento
    useEffect(() => {
        const handleKeyDown = (e: KeyboardEvent) => {
            // Search shortcut
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                setIsCommandPaletteOpen(prev => !prev);
            }

            // Novo Agendamento shortcut (Alt + N) — abre modal global sobre a página atual
            if (e.altKey && e.key.toLowerCase() === 'n') {
                e.preventDefault();
                if (document.querySelector('[data-appointment-modal="true"], [data-patient-modal="true"], [data-confirm-modal="true"]')) return;
                setIsQuickAppointmentOpen(true);
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, []);

    const handleGlobalAppointmentSuccess = useCallback((highlightId?: string, highlightDate?: string, returnedStatus?: string) => {
        setIsQuickAppointmentOpen(false);
        const targetTab = returnedStatus === 'official'
            ? 'official'
            : (returnedStatus === 'waiting_sus' || returnedStatus === 'sus_queue')
                ? 'sus'
                : 'pending';

        navigate('/agendamentos', {
            state: {
                highlightId,
                highlightDate,
                targetTab,
                refreshKey: Date.now()
            }
        });
    }, [navigate]);

    const isRouteActive = useCallback((path: string) => {
        if (path === '/') return location.pathname === '/';
        if (path === '/agendamentos') {
            return location.pathname === '/agendamentos' || location.pathname === '/agendamentos/novo';
        }
        return location.pathname === path || location.pathname.startsWith(`${path}/`);
    }, [location.pathname]);

    const navLinks = useMemo(() => [
        { to: '/agendamentos', label: 'Agendamentos & Fila', icon: Calendar },
        { to: '/agendamentos/presenca', label: 'Controle de Faltas', icon: ClipboardList },
        { to: '/agendamentos/sessoes', label: 'Sessões por Paciente', icon: Activity },
        { to: '/pacientes', label: 'Pacientes', icon: Users },
        { to: '/medicos', label: 'Médicos & Equipe', icon: Stethoscope },
        ...(isAdmin ? [{ to: '/escala', label: 'Escala Médica', icon: CalendarDays }] : []),
        { to: '/', label: 'Dashboard', icon: LayoutDashboard },
        ...(isAdmin ? [{ to: '/configuracoes', label: 'Configurações', icon: SettingsIcon }] : []),
    ], [isAdmin]);

    return (
        <div className={`fixed inset-0 overflow-hidden lumen-canvas flex w-screen h-screen font-inter ${
            density === 'compact' ? 'density-compact' : ''
        }`}>

            {/* Fundo com a textura do Login + orbes Aurora sutis (sem mix-blend pesado para 120 FPS nos cards) */}
            <div className="pointer-events-none fixed inset-0 overflow-hidden z-0">
                <img
                    src="/login-bg.png"
                    alt=""
                    decoding="async"
                    className={`absolute inset-0 w-full h-full object-cover ${
                        theme === 'dark' ? 'opacity-[0.11]' : 'opacity-[0.045]'
                    }`}
                />
                <div
                    className="absolute -top-28 left-[14%] w-[480px] h-[480px] rounded-full"
                    style={{
                        background: theme === 'dark'
                            ? 'radial-gradient(circle, rgba(139, 92, 246, 0.22) 0%, transparent 68%)'
                            : 'radial-gradient(circle, rgba(139, 92, 246, 0.14) 0%, transparent 68%)'
                    }}
                />
                <div
                    className="absolute top-[18%] -right-24 w-[440px] h-[440px] rounded-full"
                    style={{
                        background: theme === 'dark'
                            ? 'radial-gradient(circle, rgba(20, 184, 166, 0.20) 0%, transparent 68%)'
                            : 'radial-gradient(circle, rgba(20, 184, 166, 0.14) 0%, transparent 68%)'
                    }}
                />
                <div
                    className="absolute -bottom-32 left-[32%] w-[460px] h-[460px] rounded-full"
                    style={{
                        background: theme === 'dark'
                            ? 'radial-gradient(circle, rgba(236, 72, 153, 0.14) 0%, rgba(59, 130, 246, 0.10) 40%, transparent 72%)'
                            : 'radial-gradient(circle, rgba(59, 130, 246, 0.12) 0%, rgba(236, 72, 153, 0.06) 45%, transparent 72%)'
                    }}
                />
            </div>
            
            {/* Sidebar Desktop V2 */}
            <SidebarV2 
                isCollapsed={isCollapsed} 
                setIsCollapsed={setIsCollapsed} 
            />

            {/* Mobile Drawer */}
            <Portal>
                {isMobileMenuOpen && (
                    <div
                        className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-[90] transition-opacity animate-in fade-in duration-200"
                        onClick={() => setIsMobileMenuOpen(false)}
                    />
                )}

                <aside
                    className={`fixed top-0 left-0 bottom-0 w-[260px] glass-sidebar text-slate-300 z-[100] transform transition-transform duration-300 ease-in-out flex flex-col border-r border-white/15 ${
                        isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
                    }`}
                >
                    <div className="p-4 border-b border-slate-800 flex items-center justify-between">
                        <div className="flex items-center gap-2.5">
                            <LumenIcon size={24} tone="dark" animated={false} className="drop-shadow-[0_0_8px_rgba(45,212,191,0.5)]" />
                            <div>
                                <h1 className="font-bold text-sm text-white tracking-tight leading-tight">
                                    <LumenLogoText light={true} />
                                </h1>
                            </div>
                        </div>
                        <button
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="p-1 hover:bg-slate-800 rounded-lg text-slate-400"
                        >
                            <X size={18} />
                        </button>
                    </div>

                    <div className="p-3 border-b border-slate-800/60">
                        <button
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                setIsQuickAppointmentOpen(true);
                            }}
                            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-gradient-to-r from-teal-500 to-emerald-500 text-white font-semibold text-xs shadow-md shadow-teal-950/30"
                        >
                            <Plus size={16} />
                            Novo Agendamento
                        </button>
                    </div>

                    <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto no-scrollbar">
                        {navLinks.map((link) => {
                            const active = isRouteActive(link.to);
                            return (
                                <Link
                                    key={link.to}
                                    to={link.to}
                                    onClick={() => setIsMobileMenuOpen(false)}
                                    className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                                        active
                                            ? 'bg-teal-500/15 text-white border-l-3 border-teal-400 font-semibold'
                                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                                    }`}
                                >
                                    <link.icon size={18} className={active ? 'text-teal-400' : 'text-slate-400'} />
                                    {link.label}
                                </Link>
                            );
                        })}
                    </nav>

                    <div className="p-3 border-t border-slate-800 space-y-1.5">
                        <button
                            onClick={toggleTheme}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 hover:bg-slate-800 hover:text-white transition-colors"
                        >
                            {theme === 'dark' ? <Sun size={16} className="text-amber-400" /> : <Moon size={16} className="text-indigo-400" />}
                            {theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}
                        </button>
                        <button
                            onClick={() => {
                                setIsMobileMenuOpen(false);
                                onSwitchToClassic();
                            }}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-400 hover:bg-slate-800 hover:text-white transition-colors"
                        >
                            <Layers size={16} className="text-teal-400" />
                            Visual Clássico
                        </button>
                        <button
                            onClick={() => setIsLogoutConfirmOpen(true)}
                            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-red-400 hover:bg-red-950/30 transition-colors cursor-pointer"
                        >
                            <LogOut size={16} />
                            Sair do Sistema
                        </button>
                    </div>
                </aside>
            </Portal>

            <ConfirmModal
                isOpen={isLogoutConfirmOpen}
                onClose={() => setIsLogoutConfirmOpen(false)}
                onConfirm={signOut}
                title="Sair do TrilhaCare?"
                message="Tem certeza de que deseja encerrar sua sessão atual?"
                confirmText="Sim, sair"
                cancelText="Cancelar"
                type="danger"
            />

            {/* Área Principal de Conteúdo */}
            <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden">
                {/* Header Superior V2 */}
                <HeaderV2 
                    onOpenSearch={() => setIsCommandPaletteOpen(true)}
                    onToggleMobileMenu={() => setIsMobileMenuOpen(true)}
                    onSwitchToClassic={onSwitchToClassic}
                    density={density}
                    onToggleDensity={toggleDensity}
                    theme={theme}
                    onToggleTheme={toggleTheme}
                />

                {/* Banner de Demonstração (caso ativo) */}
                {import.meta.env.VITE_IS_DEMO === 'true' && (
                    <div className="bg-gradient-to-r from-amber-500 to-amber-600 text-white text-[10px] font-bold uppercase tracking-[0.2em] py-1 px-4 text-center shadow-2xs z-10">
                        ✨ Ambiente de Demonstração - Versão V2 ✨
                    </div>
                )}

                {/* Container de Conteúdo com Scroll Suave e Margens Compactas */}
                <main className="flex-1 overflow-y-auto custom-scrollbar relative">
                    <div className="absolute inset-0 bg-gradient-to-tr from-teal-500/[0.015] via-transparent to-indigo-500/[0.02] pointer-events-none" />

                    <div className="p-3 md:px-6 md:pt-4 pb-24 md:pb-16 w-full max-w-[1600px] mx-auto relative z-10">
                        {children || <Outlet />}
                    </div>
                </main>
            </div>

            {/* BOTÃO FLUTUANTE FIXO (FAB) EM LIQUID GLASS CRISTALINO: Novo Agendamento */}
            <Portal>
                <div className="fixed bottom-6 right-6 z-40 animate-in fade-in slide-in-from-bottom-4 duration-300">
                    <button
                        onClick={() => setIsQuickAppointmentOpen(true)}
                        onMouseMove={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            e.currentTarget.style.setProperty('--mx', `${e.clientX - rect.left}px`);
                            e.currentTarget.style.setProperty('--my', `${e.clientY - rect.top}px`);
                        }}
                        className="glass-fab glass-spotlight flex items-center gap-2 sm:gap-2.5 p-2 sm:pl-2.5 sm:pr-4 sm:py-2 rounded-full text-slate-900 font-bold text-[13px] hover:scale-[1.03] active:scale-95 transition-all duration-200 cursor-pointer group overflow-hidden"
                        title="Criar Novo Agendamento sem sair da tela atual (Atalho: Alt + N)"
                    >
                        <span className="w-9 h-9 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 text-white flex items-center justify-center shadow-md shadow-teal-600/30 group-hover:rotate-90 group-hover:scale-105 transition-all duration-300 shrink-0">
                            <Plus size={17} strokeWidth={2.5} />
                        </span>
                        <span className="hidden sm:inline tracking-tight text-slate-800 fab-label whitespace-nowrap">Novo Agendamento</span>
                        <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[10px] font-mono bg-white/60 text-slate-600 rounded-md border border-white/80 shadow-2xs fab-kbd shrink-0">
                            Alt + N
                        </kbd>
                    </button>
                </div>
            </Portal>

            {/* Modal Global de Novo Agendamento (mantém usuário na página atual se cancelar) */}
            <AppointmentModal
                isOpen={isQuickAppointmentOpen}
                onClose={() => setIsQuickAppointmentOpen(false)}
                mode="create"
                onSuccess={handleGlobalAppointmentSuccess}
            />

            {/* Command Palette Modal (Ctrl + K) */}
            <CommandPaletteV2 
                isOpen={isCommandPaletteOpen} 
                onClose={() => setIsCommandPaletteOpen(false)}
                onOpenNewAppointment={() => setIsQuickAppointmentOpen(true)}
            />
        </div>
    );
};
