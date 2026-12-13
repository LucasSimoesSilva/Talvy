import { useEffect } from 'react';
import type { RouteKey } from '../types';

export const TALVY_SHORTCUT_EVENTS = {
  PREV_MONTH: 'talvy:prev-month',
  NEXT_MONTH: 'talvy:next-month',
  CURRENT_PERIOD: 'talvy:current-period',
  FOCUS_SEARCH: 'talvy:focus-search',
  CLEAR_FILTERS: 'talvy:clear-filters',
} as const;

export type TalvyShortcutEventName =
  (typeof TALVY_SHORTCUT_EVENTS)[keyof typeof TALVY_SHORTCUT_EVENTS];

export function dispatchShortcutEvent(eventName: TalvyShortcutEventName): void {
  window.dispatchEvent(new CustomEvent(eventName));
}

export function useShortcutListener(
  eventName: TalvyShortcutEventName,
  handler: () => void,
  enabled = true
): void {
  useEffect(() => {
    if (!enabled) return;

    const listener = () => handler();
    window.addEventListener(eventName, listener);
    return () => window.removeEventListener(eventName, listener);
  }, [eventName, handler, enabled]);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  return (
    tagName === 'INPUT' ||
    tagName === 'TEXTAREA' ||
    tagName === 'SELECT' ||
    target.isContentEditable
  );
}

interface UseGlobalShortcutsOptions {
  routes: RouteKey[];
  activeRoute: RouteKey;
  onNavigate: (route: RouteKey) => void;
  onOpenNewTransaction: () => void;
  onToggleTheme: () => void;
  isTransactionModalOpen: boolean;
  onCloseTransactionModal: () => void;
  isHelpModalOpen: boolean;
  onToggleHelpModal: () => void;
  onCloseHelpModal: () => void;
}

export function useGlobalShortcuts({
  routes,
  activeRoute,
  onNavigate,
  onOpenNewTransaction,
  onToggleTheme,
  isTransactionModalOpen,
  onCloseTransactionModal,
  isHelpModalOpen,
  onToggleHelpModal,
  onCloseHelpModal,
}: UseGlobalShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target ?? document.activeElement;
      const inEditable = isEditableTarget(target);
      // Avoid AltGr (Ctrl + Alt) false positives on Brazilian ABNT2 keyboards
      const isPureAlt = event.altKey && !event.ctrlKey && !event.metaKey;
      const hasAnyModifier = event.altKey || event.ctrlKey || event.metaKey;
      const isAnyModalOpen = isTransactionModalOpen || isHelpModalOpen;

      // Escape: close top-most modal first, or blur active input
      if (event.key === 'Escape') {
        if (isHelpModalOpen) {
          event.preventDefault();
          onCloseHelpModal();
          return;
        }
        if (isTransactionModalOpen) {
          event.preventDefault();
          onCloseTransactionModal();
          return;
        }
        if (inEditable && target instanceof HTMLElement) {
          target.blur();
        }
        return;
      }

      // Toggle shortcuts help modal with "?" outside text inputs
      if (!inEditable && !hasAnyModifier && event.key === '?') {
        event.preventDefault();
        onToggleHelpModal();
        return;
      }

      // Global theme toggle (Alt + T)
      if (isPureAlt && event.key.toLowerCase() === 't') {
        event.preventDefault();
        onToggleTheme();
        return;
      }

      // Block background navigation/page actions while a modal is active
      if (isAnyModalOpen) return;

      // Open new transaction modal (Alt + N)
      if (isPureAlt && event.key.toLowerCase() === 'n') {
        event.preventDefault();
        onOpenNewTransaction();
        return;
      }

      // Sidebar route navigation (Alt + 1..6)
      if (isPureAlt && /^[1-9]$/.test(event.key)) {
        const index = Number(event.key) - 1;
        const targetRoute = routes[index];
        if (targetRoute) {
          event.preventDefault();
          onNavigate(targetRoute);
        }
        return;
      }

      // Chronological period navigation (Alt + Left / Right / H)
      if (isPureAlt && event.key === 'ArrowLeft') {
        event.preventDefault();
        dispatchShortcutEvent(TALVY_SHORTCUT_EVENTS.PREV_MONTH);
        return;
      }

      if (isPureAlt && event.key === 'ArrowRight') {
        event.preventDefault();
        dispatchShortcutEvent(TALVY_SHORTCUT_EVENTS.NEXT_MONTH);
        return;
      }

      if (isPureAlt && event.key.toLowerCase() === 'h') {
        event.preventDefault();
        dispatchShortcutEvent(TALVY_SHORTCUT_EVENTS.CURRENT_PERIOD);
        return;
      }

      // Transactions page contextual shortcuts
      if (activeRoute === 'transactions') {
        if (!inEditable && !hasAnyModifier && event.key === '/') {
          event.preventDefault();
          dispatchShortcutEvent(TALVY_SHORTCUT_EVENTS.FOCUS_SEARCH);
          return;
        }

        if (isPureAlt && event.key.toLowerCase() === 'l') {
          event.preventDefault();
          dispatchShortcutEvent(TALVY_SHORTCUT_EVENTS.CLEAR_FILTERS);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    routes,
    activeRoute,
    onNavigate,
    onOpenNewTransaction,
    onToggleTheme,
    isTransactionModalOpen,
    onCloseTransactionModal,
    isHelpModalOpen,
    onToggleHelpModal,
    onCloseHelpModal,
  ]);
}