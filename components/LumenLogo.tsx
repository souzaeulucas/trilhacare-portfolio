import React, { useId, useState, useEffect } from 'react';

interface TrilhaCareIconProps {
    size?: number;
    className?: string;
    animated?: boolean;
    tone?: 'auto' | 'dark' | 'light';
}

export const TrilhaCareIcon = ({
    size = 32,
    className = '',
    animated = true,
    tone = 'auto',
}: TrilhaCareIconProps) => {
    const uid = useId().replace(/:/g, '');
    const [isDocDark, setIsDocDark] = useState<boolean>(() =>
        typeof document !== 'undefined' ? document.documentElement.classList.contains('dark-theme') : false
    );

    useEffect(() => {
        if (tone !== 'auto' || typeof document === 'undefined') return;
        const root = document.documentElement;
        const sync = () => setIsDocDark(root.classList.contains('dark-theme'));
        sync();
        const obs = new MutationObserver(sync);
        obs.observe(root, { attributes: true, attributeFilter: ['class'] });
        return () => obs.disconnect();
    }, [tone]);

    const onDark = tone === 'dark' ? true : tone === 'light' ? false : isDocDark;

    // Paleta adaptativa: luminosa no fundo escuro; joia profunda e de alto contraste no modo claro
    const cPurple = onDark ? '#A855F7' : '#6D28D9';
    const cIndigo = onDark ? '#6366F1' : '#4338CA';
    const cSky = onDark ? '#38BDF8' : '#0284C7';
    const cTeal = onDark ? '#2DD4BF' : '#0D9488';
    const beamHighlight = onDark ? '#FFFFFF' : '#38BDF8';
    const nodeRing = onDark ? 'rgba(255,255,255,0.9)' : '#FFFFFF';

    const gTrail = `tc_trail_${uid}`;
    const gHalo = `tc_halo_${uid}`;
    const gGlass = `tc_glass_${uid}`;

    return (
        <svg
            width={size}
            height={size}
            viewBox="0 0 48 48"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            className={className}
        >
            {/* Disco sutil em vidro joia no modo claro para sofisticação e profundidade */}
            {!onDark && (
                <>
                    <circle cx="24" cy="24" r="21" fill={`url(#${gGlass})`} />
                    <circle cx="24" cy="24" r="20.25" stroke="rgba(67,56,202,0.16)" strokeWidth="1.2" />
                </>
            )}

            {/* Halo luminoso no destino (cuidado contínuo) */}
            <circle cx="36" cy="12" r="8" fill={`url(#${gHalo})`} className={animated ? 'tc-anim-halo' : ''} />

            {/* Arco tracejado semestral conectando o ciclo */}
            <path
                d="M15.5 39.5C24.5 39 34 32.5 37.5 22.5"
                stroke={cSky}
                strokeOpacity={onDark ? 0.38 : 0.45}
                strokeWidth="2.1"
                strokeLinecap="round"
                strokeDasharray="2.5 4.5"
            />

            {/* Trilha principal contínua */}
            <path
                d="M11 36.5C11 27.5 19.5 27.5 24 23.5C28.5 19.5 22 12 36 12"
                stroke={`url(#${gTrail})`}
                strokeWidth="4.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />

            {/* Feixe de luz animado percorrendo a trilha */}
            {animated && (
                <path
                    d="M11 36.5C11 27.5 19.5 27.5 24 23.5C28.5 19.5 22 12 36 12"
                    stroke={beamHighlight}
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    className="tc-anim-flow"
                />
            )}

            {/* Estação 1: Entrada / 1ª Consulta */}
            <circle
                cx="11"
                cy="36.5"
                r="4.1"
                fill={cPurple}
                stroke={nodeRing}
                strokeWidth="1.6"
                className={animated ? 'tc-anim-node' : ''}
            />

            {/* Estação 2: Especialidades / Sessões */}
            <circle
                cx="24"
                cy="23.5"
                r="3.8"
                fill={cSky}
                stroke={nodeRing}
                strokeWidth="1.6"
                className={animated ? 'tc-anim-node-2' : ''}
            />

            {/* Estação 3: Retorno / Cuidado Contínuo */}
            <circle
                cx="36"
                cy="12"
                r="4.4"
                fill={cTeal}
                stroke={nodeRing}
                strokeWidth="1.7"
                className={animated ? 'tc-anim-node-3' : ''}
            />

            <defs>
                <linearGradient id={gTrail} x1="10" y1="37" x2="37" y2="11" gradientUnits="userSpaceOnUse">
                    <stop stopColor={cPurple} />
                    <stop offset="0.52" stopColor={cIndigo} />
                    <stop offset="1" stopColor={cTeal} />
                </linearGradient>
                <radialGradient id={gHalo} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(36 12) scale(8)">
                    <stop stopColor={cTeal} stopOpacity={onDark ? 0.45 : 0.28} />
                    <stop offset="1" stopColor={cTeal} stopOpacity="0" />
                </radialGradient>
                <radialGradient id={gGlass} cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(24 24) scale(21)">
                    <stop offset="0" stopColor="#6366F1" stopOpacity="0.10" />
                    <stop offset="0.65" stopColor="#0EA5E9" stopOpacity="0.06" />
                    <stop offset="1" stopColor="#0D9488" stopOpacity="0.12" />
                </radialGradient>
            </defs>
        </svg>
    );
};

export const TrilhaCareLogoText = ({ className = '', light = false }: { className?: string; light?: boolean }) => (
    <span className={`inline-flex items-baseline tracking-tight select-none ${className}`}>
        <span
            className={`font-black ${
                light
                    ? 'text-white'
                    : 'bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent'
            }`}
            style={{ fontFamily: "'Inter', sans-serif" }}
        >
            Trilha
        </span>
        <span
            className={`font-extrabold ${
                light
                    ? 'bg-gradient-to-r from-teal-300 via-cyan-300 to-indigo-300 bg-clip-text text-transparent'
                    : 'bg-gradient-to-r from-teal-600 via-cyan-600 to-indigo-600 bg-clip-text text-transparent'
            }`}
            style={{ fontFamily: "'Inter', sans-serif" }}
        >
            Care
        </span>
    </span>
);

export const LumenIcon = TrilhaCareIcon;
export const LumenLogoText = TrilhaCareLogoText;
