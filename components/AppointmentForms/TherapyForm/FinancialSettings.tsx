import React from 'react';
import { CreditCard, Check } from 'lucide-react';

interface FinancialSettingsProps {
    isPaying: boolean;
    setIsPaying: (val: boolean) => void;
    pricePerSession: number;
    setPricePerSession: (val: number) => void;
    isSus: boolean;
    setIsSus: (val: boolean) => void;
    loading: boolean;
    isBlocked: boolean;
    socialPrice: number;
    isEvaluation?: boolean;
}

const FinancialSettings: React.FC<FinancialSettingsProps> = ({
    isPaying, setIsPaying, pricePerSession, setPricePerSession,
    isSus, setIsSus, loading, isBlocked, socialPrice, isEvaluation
}) => {
    return (
        <div className="mt-4 pt-4 pb-4 border-t border-slate-100 px-2 md:px-4">
            <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-3">
                <div className="flex flex-col gap-2.5 w-full xl:w-auto">
                    <label className="flex items-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">
                        <CreditCard size={14} className="text-slate-400" />
                        Condição de Pagamento
                    </label>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2">
                        <button
                            type="button"
                            onClick={() => {
                                setIsPaying(false);
                                setPricePerSession(0);
                            }}
                            disabled={isEvaluation}
                            className={`flex-1 sm:flex-none px-4 py-2 rounded-xl border transition-all flex items-center justify-center gap-2 font-bold text-[11px] uppercase tracking-wider whitespace-nowrap cursor-pointer ${isPaying === false
                                ? 'bg-blue-50 border-blue-500 text-blue-700 shadow-xs'
                                : 'bg-white border-slate-200/70 text-slate-400 hover:border-blue-300 hover:text-blue-600'
                                } ${isEvaluation ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                            Isento
                        </button>

                        <button
                            type="button"
                            onClick={() => {
                                setIsPaying(true);
                                if (!pricePerSession || pricePerSession <= 0) {
                                    setPricePerSession(socialPrice || 15);
                                }
                            }}
                            disabled={isEvaluation}
                            className={`flex-1 sm:flex-none px-4 py-2 rounded-xl border transition-all flex items-center justify-center gap-2 font-bold text-[11px] uppercase tracking-wider whitespace-nowrap cursor-pointer ${isPaying === true
                                ? 'bg-emerald-50 border-emerald-500 text-emerald-700 shadow-xs'
                                : 'bg-white border-slate-200/70 text-slate-400 hover:border-emerald-300 hover:text-emerald-600'
                                } ${isEvaluation ? 'opacity-50 cursor-not-allowed' : ''}`}
                        >
                            Pagante (R$ {socialPrice || 15}/sessão)
                        </button>

                        <div className="h-7 w-px bg-slate-200/60 mx-1 hidden sm:block" />

                        <label className="flex items-center gap-2.5 px-3.5 py-2 bg-slate-50 border border-slate-200/70 rounded-xl transition-all select-none cursor-pointer hover:bg-slate-100 shrink-0">
                            <div className="relative flex items-center">
                                <input
                                    type="checkbox"
                                    className="peer sr-only"
                                    checked={isSus}
                                    onChange={(e) => setIsSus(e.target.checked)}
                                />
                                <div className="w-9 h-5 lumen-switch-track rounded-full peer peer-checked:bg-teal-500 peer-checked:border-teal-400 transition-colors after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:shadow-xs after:transition-all peer-checked:after:translate-x-4"></div>
                            </div>
                            <span className="text-[10.5px] font-black text-slate-600 uppercase tracking-widest whitespace-nowrap">SUS</span>
                        </label>
                    </div>
                </div>

                <div className="w-full xl:w-auto flex flex-col items-end shrink-0">
                    <button
                        type="submit"
                        disabled={loading || isBlocked}
                        className="w-full xl:w-auto bg-gradient-to-r from-blue-800 to-indigo-700 hover:from-blue-700 hover:to-indigo-600 text-white px-5 py-2.5 rounded-xl font-bold text-[11px] uppercase tracking-wider border border-blue-400/25 shadow-[0_0_16px_rgba(37,99,235,0.28)] hover:scale-[1.02] active:scale-95 transition-all flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed group cursor-pointer whitespace-nowrap"
                    >
                        <span className={loading ? 'animate-pulse' : ''}>
                            {loading ? 'Processando...' : (isBlocked ? 'Bloqueado' : 'Confirmar Tratamento')}
                        </span>
                        {!loading && !isBlocked && <Check size={15} className="text-emerald-400 shrink-0" />}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default FinancialSettings;
