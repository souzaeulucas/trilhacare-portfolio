import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { 
    Search, Menu, Layers, Monitor, Sun, Moon
} from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import NotificationBell from '../NotificationBell';
import { LumenIcon, LumenLogoText } from '../LumenLogo';

interface HeaderV2Props {
    onOpenSearch: () => void;
    onToggleMobileMenu: () => void;
    onSwitchToClassic: () => void;
    density: 'compact' | 'comfortable';
    onToggleDensity: () => void;
    theme: 'light' | 'dark';
    onToggleTheme: () => void;
}

export const HeaderV2: React.FC<HeaderV2Props> = ({ 
    onOpenSearch, 
    onToggleMobileMenu,
    onSwitchToClassic,
    density,
    onToggleDensity,
    theme,
    onToggleTheme
}) => {
    const [currentTime, setCurrentTime] = useState(new Date());

    useEffect(() => {
        const timer = setInterval(() => setCurrentTime(new Date()), 60000);
        return () => clearInterval(timer);
    }, []);

    const greeting = () => {
        const hour = currentTime.getHours();
        if (hour < 12) return 'Bom dia';
        if (hour < 18) return 'Boa tarde';
        return 'Boa noite';
    };

    const formattedDate = format(currentTime, "EEEE, d 'de' MMMM", { locale: ptBR });
    const capitalizedDate = formattedDate.charAt(0).toUpperCase() + formattedDate.slice(1);
    const { profile } = useAuth();
    const firstName = profile?.full_name ? profile.full_name.split(' ')[0] : 'Doutor(a)';

    return (
        <header className="sticky top-0 z-20 glass-header h-[58px] px-4 md:px-6 flex items-center justify-between shrink-0">
            {/* Esquerda: Mobile Menu ou Saudação & Data */}
            <div className="flex items-center gap-3">
                <button
                    onClick={onToggleMobileMenu}
                    className="md:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100 active:scale-95 transition-all"
                    aria-label="Abrir Menu"
                >
                    <Menu size={20} />
                </button>

                {/* Logo Mobile */}
                <div className="flex items-center gap-2 md:hidden">
                    <LumenIcon size={24} animated={false} />
                    <span className="font-bold text-[15px] text-slate-800"><LumenLogoText /></span>
                </div>

                {/* Saudação e Data no Desktop */}
                <div className="hidden md:block leading-tight min-w-0">
                    <div className="flex items-center gap-2 whitespace-nowrap">
                        <span className="text-[13px] xl:text-[13.5px] font-semibold text-slate-700 truncate">
                            {greeting()}, <strong className="text-teal-700 font-bold">{firstName}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/60 shrink-0">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                            Online
                        </span>
                    </div>
                    <p className="text-[11px] text-slate-400 font-medium mt-0.5 truncate">
                        {capitalizedDate}
                    </p>
                </div>
            </div>

            {/* Centro: Barra de Busca / Command Palette Shortcut */}
            <div className="hidden lg:flex items-center flex-1 max-w-xs xl:max-w-md mx-2 xl:mx-4 min-w-0">
                <button
                    onClick={onOpenSearch}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-white/65 hover:bg-white/90 border border-slate-200/75 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_2px_10px_-4px_rgba(15,23,42,0.06)] text-slate-400 hover:text-slate-600 transition-all text-[12.5px] group cursor-pointer gap-2"
                >
                    <div className="flex items-center gap-2 min-w-0">
                        <Search size={15} className="group-hover:text-teal-600 transition-colors shrink-0" />
                        <span className="font-normal text-slate-400 group-hover:text-slate-600 truncate">Buscar paciente ou atalho...</span>
                    </div>
                    <kbd className="px-2 py-0.5 bg-white/90 border border-slate-200/80 rounded-md text-[10px] font-mono text-slate-400 font-medium shadow-2xs shrink-0 whitespace-nowrap">
                        Ctrl + K
                    </kbd>
                </button>
            </div>

            {/* Direita: Busca Mobile, Tema, Densidade, Notificação e Visual Clássico */}
            <div className="flex items-center gap-1.5 xl:gap-2 shrink-0">
                <button
                    onClick={onOpenSearch}
                    className="lg:hidden flex items-center justify-center p-2 rounded-xl bg-white/65 hover:bg-white/95 border border-slate-200/75 text-slate-500 hover:text-teal-600 shadow-2xs transition-all cursor-pointer"
                    title="Buscar paciente ou atalho (Ctrl + K)"
                    aria-label="Buscar paciente ou atalho"
                >
                    <Search size={15} />
                </button>

                {/* Alternar Tema Claro / Escuro */}
                <button
                    onClick={onToggleTheme}
                    className="flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/65 hover:bg-white/95 border border-slate-200/75 text-slate-600 hover:text-slate-900 shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                    title={theme === 'dark' ? 'Mudar para Tema Claro' : 'Mudar para Tema Escuro'}
                >
                    {theme === 'dark' ? (
                        <Sun size={14} className="text-amber-400 shrink-0" />
                    ) : (
                        <Moon size={14} className="text-indigo-500 shrink-0" />
                    )}
                    <span className="hidden xl:inline">{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
                </button>

                {/* Seletor de Densidade */}
                <button
                    onClick={onToggleDensity}
                    className="hidden sm:flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/65 hover:bg-white/95 border border-slate-200/75 text-slate-600 hover:text-slate-900 shadow-2xs transition-all cursor-pointer whitespace-nowrap"
                    title="Alternar entre modo compacto e padrão"
                >
                    <Monitor size={14} className={`${density === 'compact' ? 'text-teal-600' : 'text-slate-400'} shrink-0`} />
                    <span className="hidden xl:inline">{density === 'compact' ? 'Modo Compacto' : 'Modo Padrão'}</span>
                    <span className="xl:hidden">{density === 'compact' ? 'Compacto' : 'Padrão'}</span>
                </button>

                {/* Notificações adaptadas ao tema */}
                <div className="flex items-center shrink-0">
                    <NotificationBell variant={theme === 'dark' ? 'dark' : 'light'} />
                </div>

                {/* Botão de Alternar para o Visual Clássico */}
                <button
                    onClick={onSwitchToClassic}
                    className="flex items-center gap-1.5 px-2.5 xl:px-3 py-1.5 rounded-xl bg-white/65 hover:bg-white/95 border border-slate-200/75 text-slate-500 hover:text-slate-800 shadow-2xs transition-all text-xs font-semibold cursor-pointer whitespace-nowrap"
                    title="Alternar de volta para o Layout Clássico para comparar"
                >
                    <Layers size={14} className="text-teal-600 shrink-0" />
                    <span className="hidden xl:inline">Visual Clássico</span>
                </button>
            </div>
        </header>
    );
};
