import React, { createContext, useContext, useState, useCallback, ReactNode } from 'react';
import { X, CheckCircle, AlertCircle, Info } from 'lucide-react';

type ToastType = 'success' | 'error' | 'info' | 'warning';

interface Toast {
    id: string;
    message: string;
    type: ToastType;
    isExiting?: boolean;
}

interface ToastContextData {
    addToast: (message: string, type: ToastType) => void;
    removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextData>({} as ToastContextData);

export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
    const [toasts, setToasts] = useState<Toast[]>([]);

    const removeToast = useCallback((id: string) => {
        setToasts((state) => state.map((t) => (t.id === id ? { ...t, isExiting: true } : t)));
        window.setTimeout(() => {
            setToasts((state) => state.filter((toast) => toast.id !== id));
        }, 260);
    }, []);

    const addToast = useCallback((message: string, type: ToastType) => {
        const id = Math.random().toString(36).substr(2, 9);
        setToasts((state) => [...state, { id, message, type, isExiting: false }]);

        window.setTimeout(() => {
            removeToast(id);
        }, 4800);
    }, [removeToast]);

    return (
        <ToastContext.Provider value={{ addToast, removeToast }}>
            {children}
            <div className="fixed bottom-[62px] left-2.5 right-2.5 sm:right-auto sm:w-[212px] z-[99999] flex flex-col-reverse gap-2 pointer-events-none overflow-hidden pt-2">
                {toasts.map((toast) => (
                    <ToastCard key={toast.id} toast={toast} onRemove={removeToast} />
                ))}
            </div>
        </ToastContext.Provider>
    );
};

const ToastCard: React.FC<{ toast: Toast; onRemove: (id: string) => void }> = ({ toast, onRemove }) => {
    const icons = {
        success: <CheckCircle className="w-4 h-4 text-emerald-400" />,
        error: <AlertCircle className="w-4 h-4 text-rose-400" />,
        info: <Info className="w-4 h-4 text-indigo-300" />,
        warning: <AlertCircle className="w-4 h-4 text-amber-300" />,
    };

    const accents = {
        success: 'before:bg-emerald-400',
        error: 'before:bg-rose-400',
        info: 'before:bg-indigo-400',
        warning: 'before:bg-amber-400',
    };

    const iconBg = {
        success: 'bg-emerald-500/20',
        error: 'bg-rose-500/20',
        info: 'bg-indigo-500/20',
        warning: 'bg-amber-500/20',
    };

    return (
        <div
            className={`
                pointer-events-auto relative overflow-hidden lumen-toast-card
                flex items-center gap-2.5 px-3 py-2.5 rounded-xl
                before:content-[''] before:absolute before:left-0 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full
                ${toast.isExiting ? 'lumen-toast-exit' : 'lumen-toast-enter'}
                ${accents[toast.type]}
            `}
        >
            <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${iconBg[toast.type]}`}>
                {icons[toast.type]}
            </div>
            <div className="flex-1 text-slate-50 font-semibold text-[11px] leading-snug">{toast.message}</div>
            <button
                onClick={() => onRemove(toast.id)}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
                title="Fechar"
            >
                <X className="w-3.5 h-3.5" />
            </button>
        </div>
    );
};

export const useToast = () => {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast must be used within a ToastProvider');
    }
    return context;
};
