import React, { useState } from 'react';
import { AppLayout } from './Layout';
import { AppLayoutV2 } from './v2/AppLayoutV2';
import { Sparkles } from 'lucide-react';
import Portal from './Portal';

export const LayoutSelector: React.FC = () => {
    const [version, setVersion] = useState<'v1' | 'v2'>(() => {
        return (localStorage.getItem('lumen_ui_version') as 'v1' | 'v2') || 'v2';
    });

    const switchVersion = (newVersion: 'v1' | 'v2') => {
        localStorage.setItem('lumen_ui_version', newVersion);
        setVersion(newVersion);
    };

    if (version === 'v2') {
        return <AppLayoutV2 onSwitchToClassic={() => switchVersion('v1')} />;
    }

    return (
        <>
            <AppLayout children={null} />

            {/* Botão Flutuante discreto no Layout Clássico para testar o V2 */}
            <Portal>
                <div className="fixed bottom-6 left-6 z-50 animate-in fade-in slide-in-from-bottom-3 duration-300">
                    <button
                        onClick={() => switchVersion('v2')}
                        className="flex items-center gap-2 px-3.5 py-2 rounded-full bg-slate-900 text-teal-400 font-semibold text-xs shadow-2xl border border-teal-500/40 hover:bg-slate-800 hover:scale-105 active:scale-95 transition-all cursor-pointer group"
                        title="Clique para testar o novo layout modernizado"
                    >
                        <Sparkles size={15} className="text-teal-400 group-hover:rotate-12 transition-transform" />
                        <span>Experimentar Design V2</span>
                    </button>
                </div>
            </Portal>
        </>
    );
};
