import { Keyboard, X } from 'lucide-react';

interface ShortcutsHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
}

interface ShortcutGroup {
  title: string;
  items: Array<{
    keys: string[];
    description: string;
  }>;
}

const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    title: 'Geral',
    items: [
      { keys: ['Alt', 'N'], description: 'Novo lançamento' },
      { keys: ['Alt', 'T'], description: 'Alternar tema claro / escuro' },
      { keys: ['?'], description: 'Abrir ou fechar este guia' },
      { keys: ['Esc'], description: 'Fechar modal ou sair do campo' },
    ],
  },
  {
    title: 'Navegação',
    items: [
      { keys: ['Alt', '1'], description: 'Dashboard' },
      { keys: ['Alt', '2'], description: 'Lançamentos' },
      { keys: ['Alt', '3'], description: 'Parcelamentos' },
      { keys: ['Alt', '4'], description: 'Checagem Bancária' },
      { keys: ['Alt', '5'], description: 'Investimentos' },
      { keys: ['Alt', '6'], description: 'Configurações' },
    ],
  },
  {
    title: 'Período (Mês / Ano)',
    items: [
      { keys: ['Alt', '←'], description: 'Mês anterior' },
      { keys: ['Alt', '→'], description: 'Próximo mês' },
      { keys: ['Alt', 'H'], description: 'Voltar ao mês e ano atuais' },
    ],
  },
  {
    title: 'Modal de Lançamento',
    items: [
      { keys: ['Alt', 'Q'], description: 'Aba Despesa' },
      { keys: ['Alt', 'W'], description: 'Aba Receita' },
      { keys: ['Alt', 'E'], description: 'Aba Transferência' },
      { keys: ['Alt', 'R'], description: 'Aba Investimento' },
      { keys: ['Ctrl', 'Enter'], description: 'Salvar lançamento' },
    ],
  },
  {
    title: 'Contextuais',
    items: [
      { keys: ['/'], description: 'Focar busca em Lançamentos' },
      { keys: ['Alt', 'L'], description: 'Limpar filtros em Lançamentos' },
      { keys: ['Enter'], description: 'Salvar saldo e ir ao próximo mês pendente' },
    ],
  },
];

export function ShortcutsHelpModal({ isOpen, onClose }: ShortcutsHelpModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="shortcuts-modal-title"
    >
      <div
        className="w-full max-w-2xl rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Keyboard className="h-4 w-4" />
            </div>
            <h3 id="shortcuts-modal-title" className="text-base font-semibold tracking-tight">
              Atalhos de Teclado
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="rounded-lg p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid max-h-[75vh] grid-cols-1 gap-5 overflow-y-auto p-5 sm:grid-cols-2">
          {SHORTCUT_GROUPS.map((group) => (
            <div
              key={group.title}
              className="rounded-lg border border-slate-200/80 bg-slate-50/70 p-3.5 dark:border-slate-800 dark:bg-slate-950/50"
            >
              <h4 className="mb-2.5 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                {group.title}
              </h4>
              <ul className="space-y-2">
                {group.items.map((item) => (
                  <li
                    key={item.description}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-slate-700 dark:text-slate-300">{item.description}</span>
                    <span className="flex shrink-0 items-center gap-1">
                      {item.keys.map((keyLabel, idx) => (
                        <span key={keyLabel} className="flex items-center gap-1">
                          {idx > 0 && (
                            <span className="text-[10px] text-slate-400 dark:text-slate-500">+</span>
                          )}
                          <kbd className="rounded border border-slate-300 bg-white px-1.5 py-0.5 font-mono-num text-[11px] font-medium text-slate-700 shadow-2xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {keyLabel}
                          </kbd>
                        </span>
                      ))}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}