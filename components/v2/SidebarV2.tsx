import React, { useMemo, useCallback, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { 
    LayoutDashboard, Calendar, ClipboardList, Activity, 
    Users, Stethoscope, CalendarDays, Settings as SettingsIcon, 
    LogOut, ChevronLeft, ChevronRight 
} from 'lucide-react';
import { LumenIcon, LumenLogoText } from '../LumenLogo';
import ConfirmModal from '../ConfirmModal';

interface SidebarV2Props {
    isCollapsed: boolean;
    setIsCollapsed: (v: boolean) => void;
}

export const SidebarV2: React.FC<SidebarV2Props> = ({ isCollapsed, setIsCollapsed }) => {
    const { profile, isAdmin, signOut } = useAuth();
    const location = useLocation();
    const navigate = useNavigate();
    const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);

    const isActive = useCallback((path: string) => {
        if (path === '/') return location.pathname === '/';
        if (path === '/agendamentos') {
            return location.pathname === '/agendamentos' || location.pathname === '/agendamentos/novo';
        }
        return location.pathname === path || location.pathname.startsWith(`${path}/`);
    }, [location.pathname]);

    const navSections = useMemo(() => [
        {
            title: 'Operação',
            links: [
                { to: '/agendamentos', label: 'Agendamentos & Fila', icon: Calendar },
                { to: '/agendamentos/presenca', label: 'Controle de Faltas', icon: ClipboardList },
                { to: '/agendamentos/sessoes', label: 'Sessões por Paciente', icon: Activity },
            ]
        },
        {
            title: 'Cadastros',
            links: [
                { to: '/pacientes', label: 'Pacientes', icon: Users },
                { to: '/medicos', label: 'Médicos & Equipe', icon: Stethoscope },
            ]
        },
        {
            title: isAdmin ? 'Gestão' : 'Visão Geral',
            links: [
                ...(isAdmin ? [{ to: '/escala', label: 'Escala Médica', icon: CalendarDays }] : []),
                { to: '/', label: 'Dashboard', icon: LayoutDashboard },
                ...(isAdmin ? [{ to: '/configuracoes', label: 'Configurações', icon: SettingsIcon }] : []),
            ]
        }
    ], [isAdmin]);

    const initials = useMemo(() => {
        if (!profile?.full_name) return 'U';
        const parts = profile.full_name.trim().split(' ');
        if (parts.length === 1) return parts[0].charAt(0).toUpperCase();
        return (parts[0].charAt(0) + parts[parts.length - 1].charAt(0)).toUpperCase();
    }, [profile?.full_name]);

    return (
        <aside
            className={`hidden md:flex flex-col glass-sidebar text-slate-300 h-full border-r border-white/10 transition-[width] duration-300 ease-in-out z-30 relative shrink-0 ${
                isCollapsed ? 'w-[64px]' : 'w-[232px]'
            }`}
        >
            {/* Header da Logo */}
            <div className="h-[58px] border-b border-white/[0.07] flex items-center px-3.5 shrink-0">
                <div 
                    className="flex items-center gap-3 w-full cursor-pointer group"
                    onClick={() => navigate('/agendamentos')}
                >
                    <div className="relative shrink-0">
                        <LumenIcon size={28} tone="dark" animated={false} className="drop-shadow-[0_0_8px_rgba(45,212,191,0.45)] group-hover:scale-105 transition-transform" />
                        <span className="absolute -top-0.5 -right-0.5 flex h-2 w-2">
                            <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-400 shadow-[0_0_6px_rgba(45,212,191,0.85)]"></span>
                        </span>
                    </div>

                    <div className={`transition-all duration-300 overflow-hidden whitespace-nowrap ${
                        isCollapsed ? 'opacity-0 w-0' : 'opacity-100 w-auto'
                    }`}>
                        <h1 className="font-bold text-[17px] text-white tracking-tight flex items-center">
                            <LumenLogoText light={true} />
                        </h1>
                    </div>
                </div>
            </div>

            {/* Menu de Navegação em Grupos mais Compactos e Arejados */}
            <nav className="flex-1 flex flex-col px-2.5 py-3 overflow-y-auto custom-scrollbar overflow-x-hidden">
                <div className="space-y-4">
                    {navSections.map((section, idx) => (
                        <div key={idx} className="space-y-0.5">
                            {!isCollapsed && (
                                <div className="px-2.5 text-[10px] font-bold uppercase tracking-wider text-slate-300/75 mb-1">
                                    {section.title}
                                </div>
                            )}
                            {section.links.map((link) => {
                                const active = isActive(link.to);
                                return (
                                    <Link
                                        key={link.to}
                                        to={link.to}
                                        title={isCollapsed ? link.label : ''}
                                        className={`flex items-center h-[34px] rounded-lg text-[12px] font-medium transition-all duration-150 relative group shrink-0 ${
                                            isCollapsed ? 'justify-center px-0' : 'px-2.5'
                                        } ${
                                            active
                                                ? 'bg-gradient-to-r from-teal-500/20 via-teal-400/10 to-transparent text-white font-semibold border border-teal-400/25 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                                                : 'text-slate-400 hover:text-white hover:bg-white/[0.06] border border-transparent'
                                        }`}
                                    >
                                        <link.icon
                                            size={17}
                                            className={`shrink-0 transition-all ${
                                                active ? 'text-teal-400' : 'text-slate-400 group-hover:text-slate-200'
                                            }`}
                                        />
                                        <span className={`transition-all duration-200 whitespace-nowrap ml-2.5 flex-1 text-left ${
                                            isCollapsed ? 'opacity-0 w-0 hidden' : 'opacity-100 w-auto'
                                        }`}>
                                            {link.label}
                                        </span>
                                    </Link>
                                );
                            })}
                        </div>
                    ))}
                </div>
                <div data-sidebar-spacer="true" className="flex-1 min-h-[24px]" />
            </nav>

            {/* Perfil & Logout Compacto no Rodapé */}
            <div className="p-2 border-t border-slate-800/60 bg-slate-950/30 shrink-0">
                <div className={`flex items-center gap-2 p-1.5 rounded-lg transition-colors ${isCollapsed ? 'justify-center' : ''}`}>
                    <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-teal-500 to-indigo-600 text-white font-bold flex items-center justify-center text-[11px] shrink-0 shadow-sm">
                        {initials}
                    </div>

                    <div className={`flex-1 min-w-0 transition-all duration-200 ${
                        isCollapsed ? 'opacity-0 w-0 hidden' : 'opacity-100 w-auto'
                    }`}>
                        <p className="text-[12px] font-medium text-slate-200 truncate">
                            {profile?.full_name || 'Usuário'}
                        </p>
                        <p className="text-[10px] text-teal-400 font-normal truncate">
                            {profile?.role === 'admin' ? 'Administrador' : profile?.role === 'doctor' ? 'Médico' : 'Recepção'}
                        </p>
                    </div>

                    <button
                        onClick={() => setIsLogoutConfirmOpen(true)}
                        title="Sair do Sistema"
                        className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/30 transition-colors shrink-0 cursor-pointer"
                    >
                        <LogOut size={15} />
                    </button>
                </div>
            </div>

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

            {/* Botão de Colapso */}
            <button
                onClick={() => setIsCollapsed(!isCollapsed)}
                className="absolute -right-3 top-8 -translate-y-1/2 bg-slate-800 text-teal-400 hover:bg-teal-600 hover:text-white p-1 rounded-full shadow-md transition-all z-[60] border border-slate-700 flex items-center justify-center cursor-pointer"
                title={isCollapsed ? 'Expandir Menu' : 'Recolher Menu'}
            >
                {isCollapsed ? <ChevronRight size={12} /> : <ChevronLeft size={12} />}
            </button>
        </aside>
    );
};
